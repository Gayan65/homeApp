import { getRandomBytes } from 'expo-crypto';
import { Platform } from 'react-native';
import {
  BleErrorCode as PlxErrorCode,
  BleManager,
  ScanCallbackType,
  ScanMode,
  State,
  type BleError,
  type ConnectionOptions,
  type Device as BleDevice,
  type ScanOptions,
  type Subscription,
} from 'react-native-ble-plx';

import { saveBoard } from '../cloud/savedBoard';
import {
  IDLE_SETUP,
  useDeviceStore,
  type BleErrorCode,
  type Reading,
  type SetupFailure,
  type SetupPhase,
  type WifiSetup,
} from '../store/deviceStore';
import { bytesToBase64, utf8Bytes } from './codec';
import {
  ADVERT_GAP_LOG_MS,
  ANDROID_SCAN_START_LIMIT,
  ANDROID_SCAN_WINDOW_MS,
  AUTO_CONNECT_TIMEOUT_MS,
  BLE_MTU,
  BLUETOOTH_READY_TIMEOUT_MS,
  BOARD_ID_READ_ATTEMPTS,
  BOARD_ID_RETRY_MS,
  CONNECT_RETRY_DELAYS_MS,
  DEVICE_NAME_PREFIX,
  DEVICE_STALE_CHECK_MS,
  DEVICE_STALE_MS,
  DIRECT_CONNECT_TIMEOUT_MS,
  FAST_FAIL_MS,
  FIRST_READING_TIMEOUT_MS,
  FRESH_ADVERT_MS,
  MAX_CONNECT_TIMEOUTS,
  MAX_DIRECT_ATTEMPTS,
  MAX_PASSWORD_LENGTH,
  MAX_SSID_BYTES,
  MIN_PASSWORD_LENGTH,
  PAIRING_CHARACTERISTIC_UUID,
  PRE_CONNECT_SCAN_MS,
  READINGS_CHARACTERISTIC_UUID,
  SCAN_SETTLE_MS,
  SCAN_SILENT_RESTART_MS,
  SCAN_TIMEOUT_MS,
  SERVICE_UUID,
  WIFI_CONFIG_CHARACTERISTIC_UUID,
  WIFI_JOIN_TIMEOUT_MS,
  WIFI_STATUS_CHARACTERISTIC_UUID,
} from './constants';
import { parsePairingInfo, sealMessage, type PairingInfo, type SealedMessage } from './pairing';
import { requestBluetoothPermissions } from './permissions';
import { parseReading } from './readings';
import { parseWifiStatus, type BoardWifiStatus } from './wifiStatus';

/**
 * The only module that talks to the BLE library. Screens call these
 * functions; results go into the device store.
 *
 * Module-level state is deliberate: there is one radio and one connection.
 *
 * Every async flow here (scan, connect, Wi-Fi setup) has a session counter.
 * Starting or stopping a flow bumps its counter, and the flow checks it after
 * each await, so work that was cancelled or replaced never touches the store.
 */

type ActiveConnection = {
  device: BleDevice;
  disconnectSub: Subscription;
  readingSub: Subscription;
  wifiStatusSub: Subscription;
};

/** Last value written to the store for each device, to skip redundant updates. */
type SeenDevice = { name: string; rssi: number | undefined; updatedAt: number };

/** Ignore RSSI jitter smaller than this, unless RSSI_REFRESH_MS has passed. */
const RSSI_CHANGE_DBM = 3;
const RSSI_REFRESH_MS = 1_000;

const IS_ANDROID = Platform.OS === 'android';

let manager: BleManager | null = null;
let active: ActiveConnection | null = null;

const store = () => useDeviceStore.getState();

const delay = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

const ignore = () => undefined;

// ---- Dev log ---------------------------------------------------------------

/** One plain string per line: DevTools collapses objects to "Object". */
function log(message: string): void {
  if (__DEV__) console.log(`[ble] ${message}`);
}

function describeError(error: unknown): string {
  const { errorCode, androidErrorCode, reason, message } = (error ?? {}) as Partial<BleError> & {
    message?: string;
  };
  return `errorCode=${errorCode ?? 'none'} androidErrorCode=${androidErrorCode ?? 'none'} reason=${reason ?? message ?? String(error)}`;
}

// ---- Radio state -----------------------------------------------------------

const isTransientState = (state: State) => state === State.Unknown || state === State.Resetting;

/** Created on first use, so importing this module has no native side effects. */
function getManager(): BleManager {
  if (!manager) {
    manager = new BleManager();
    manager.onStateChange((state) => {
      // Unknown and Resetting are normal at start-up; they are not "off".
      if (isTransientState(state)) return;

      if (state === State.PoweredOn) {
        if (store().error === 'bluetooth_off') store().setError(null);
        return;
      }

      // Radio off or permission revoked: nothing in flight can finish.
      stopScan();
      abortConnecting();
      if (active) handleDisconnected(active.device.id);
      store().setError(state === State.Unauthorized ? 'permission_denied' : 'bluetooth_off');
    }, true);
  }
  return manager;
}

/** Waits for the radio to settle, since a new manager starts in Unknown. */
function waitForSettledState(ble: BleManager): Promise<State> {
  return new Promise((resolve) => {
    let settled = false;
    let sub: Subscription | null = null;

    const finish = (state: State) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      sub?.remove();
      resolve(state);
    };

    const timer = setTimeout(() => finish(State.Unknown), BLUETOOTH_READY_TIMEOUT_MS);
    sub = ble.onStateChange((state) => {
      if (!isTransientState(state)) finish(state);
    }, true);
    if (settled) sub.remove();
  });
}

// ---- Native scan -----------------------------------------------------------

/**
 * The library does not stop a running scan when another one starts: the old
 * scan and its listener leak and keep reporting. So every scan in this module
 * goes through beginNativeScan and endNativeScan.
 *
 * Each start gets a token. A listener only fires while its token is current,
 * and only the holder of the current token can stop the scan, so a stale
 * timer can never stop a newer scan.
 */
type ScanListener = (error: BleError | null, device: BleDevice | null) => void;

// No native UUID filter: phones without filter hardware (many budget Android
// phones) drop filtered results, and the name arrives in the scan response,
// which does not carry the UUID. Results are filtered in isOurDevice instead.
const SCAN_OPTIONS: ScanOptions = {
  allowDuplicates: true,
  scanMode: ScanMode.LowLatency,
  callbackType: ScanCallbackType.AllMatches,
};

let nativeScanToken = 0;
let nativeScanEndedAt = 0;

function beginNativeScan(ble: BleManager, listener: ScanListener): number {
  const token = ++nativeScanToken;
  // Stopping when nothing is scanning is a no-op, so always stop first.
  ble.stopDeviceScan().catch(ignore);
  ble
    .startDeviceScan(null, SCAN_OPTIONS, (error, device) => {
      if (token === nativeScanToken) listener(error, device);
    })
    .catch((error: BleError) => {
      if (token === nativeScanToken) listener(error, null);
    });
  return token;
}

function endNativeScan(token: number): void {
  if (token !== nativeScanToken) return;
  nativeScanToken++;
  nativeScanEndedAt = Date.now();
  manager?.stopDeviceScan().catch(ignore);
}

/** Waits until SCAN_SETTLE_MS has passed since the last scan stopped. Android only. */
async function settleAfterScan(): Promise<void> {
  if (!IS_ANDROID) return;
  const remaining = SCAN_SETTLE_MS - (Date.now() - nativeScanEndedAt);
  if (remaining > 0) await delay(remaining);
}

// ---- Android scan limit ----------------------------------------------------

/**
 * Android accepts 5 scan starts per 30 seconds for each app. A sixth start is
 * dropped without any error: the scan looks like it runs but hears nothing.
 * The native library also counts and fails the start instead. Both are kept
 * out of the way by counting here and waiting when the limit is reached.
 */
const androidScanStarts: number[] = [];

/** Drops scan starts older than Android's throttle window. */
function pruneAndroidScanStarts(): void {
  const now = Date.now();
  while (androidScanStarts.length && now - androidScanStarts[0] >= ANDROID_SCAN_WINDOW_MS) {
    androidScanStarts.shift();
  }
}

/** Claims a scan start if one is free right now, without waiting. */
function tryClaimAndroidScanSlot(): boolean {
  pruneAndroidScanStarts();
  if (androidScanStarts.length >= ANDROID_SCAN_START_LIMIT) return false;
  androidScanStarts.push(Date.now());
  return true;
}

/** Records that Android is throttling now, whatever the count here says. */
function markAndroidScanLimitHit(): void {
  const now = Date.now();
  androidScanStarts.length = 0;
  for (let i = 0; i < ANDROID_SCAN_START_LIMIT; i++) androidScanStarts.push(now);
}

/**
 * Waits until Android will accept another scan start, then claims it. Shows
 * the "scan_throttled" notice while waiting. Claims nothing if the caller is
 * no longer current when the wait ends.
 */
async function waitForAndroidScanSlot(isCurrent: () => boolean): Promise<void> {
  if (!IS_ANDROID) return;

  pruneAndroidScanStarts();
  if (androidScanStarts.length >= ANDROID_SCAN_START_LIMIT) {
    const waitMs = ANDROID_SCAN_WINDOW_MS - (Date.now() - androidScanStarts[0]) + 250;
    log(`scan limit reached; next scan in ${waitMs} ms`);
    // Do not hide a more useful message, such as a failed connection.
    if (store().error === null) store().setError('scan_throttled');
    await delay(waitMs);
    if (!isCurrent()) return;
    if (store().error === 'scan_throttled') store().setError(null);
    pruneAndroidScanStarts();
  }
  androidScanStarts.push(Date.now());
}

// ---- Scan ------------------------------------------------------------------

/**
 * Bumped by every startScan and stopScan. Async work in startScan checks it
 * after each await, so a scan that was stopped (or replaced) while waiting for
 * permissions or the radio never starts.
 */
let scanSession = 0;
let mainScanToken: number | null = null;
let scanTimer: ReturnType<typeof setTimeout> | null = null;
let silentTimer: ReturnType<typeof setTimeout> | null = null;
let staleTimer: ReturnType<typeof setInterval> | null = null;

/** Ids matched in this scan, so later packets without the UUID still count. */
const matchedIds = new Set<string>();
const seen = new Map<string, SeenDevice>();
/** When each device last advertised, updated on every packet. */
const lastSeenAt = new Map<string, number>();
/** Listed because they are connected, not because they advertise; never go stale. */
const pinnedIds = new Set<string>();
/** Devices whose scan response has arrived in this scan. Only used by the dev log. */
const answeredIds = new Set<string>();
/** Packets heard in this scan, from anyone and from our boards. Only used by the dev log. */
const scanPackets = { all: 0, ours: 0 };

function clearScanTimers(): void {
  if (scanTimer) clearTimeout(scanTimer);
  if (silentTimer) clearTimeout(silentTimer);
  if (staleTimer) clearInterval(staleTimer);
  scanTimer = null;
  silentTimer = null;
  staleTimer = null;
}

function mapScanError(error: BleError): BleErrorCode {
  switch (error.errorCode) {
    case PlxErrorCode.BluetoothPoweredOff:
      return 'bluetooth_off';
    case PlxErrorCode.BluetoothUnauthorized:
      return 'permission_denied';
    case PlxErrorCode.LocationServicesDisabled:
      return 'location_off';
    default:
      return 'scan_failed';
  }
}

/** Ours if it advertises our service, has our name, or matched earlier in this scan. */
function isOurDevice(device: BleDevice): boolean {
  if (matchedIds.has(device.id)) return true;

  const advertisesService = device.serviceUUIDs?.some(
    (uuid) => uuid.toLowerCase() === SERVICE_UUID,
  );
  const name = device.name ?? device.localName ?? '';
  return Boolean(advertisesService) || name.startsWith(DEVICE_NAME_PREFIX);
}

/**
 * Dev log for a matched packet. The board's name travels in its scan response,
 * which it only sends when it hears this phone's scan request. Adverts without
 * any response mean the board cannot hear the phone, and a connect would fail
 * for the same reason.
 */
function logSighting(device: BleDevice): void {
  if (!__DEV__) return;
  if (!matchedIds.has(device.id)) log(`found ${device.id} rssi=${device.rssi ?? 'unknown'}`);

  // Android reports a board only when its scan response arrives. A board that
  // is close by but reported seconds apart is not hearing this phone's scan
  // requests, and it will not hear a connect request either.
  const silentFor = Date.now() - (lastSeenAt.get(device.id) ?? Date.now());
  if (silentFor > ADVERT_GAP_LOG_MS) log(`${device.id} was silent for ${silentFor} ms`);

  if (device.localName && !answeredIds.has(device.id)) {
    answeredIds.add(device.id);
    log(`${device.id} answered a scan request as "${device.localName}"`);
  }
}

/** Writes a device to the store, skipping packets that change nothing visible. */
function reportDevice(id: string, name: string | null, rssi: number | undefined): void {
  const previous = seen.get(id);
  const resolvedName = name ?? previous?.name ?? 'ESP32';
  const now = Date.now();

  if (previous) {
    const sameName = previous.name === resolvedName;
    const smallRssiChange =
      previous.rssi !== undefined &&
      rssi !== undefined &&
      Math.abs(previous.rssi - rssi) < RSSI_CHANGE_DBM;
    const recent = now - previous.updatedAt < RSSI_REFRESH_MS;
    if (sameName && (smallRssiChange || recent)) return;
  }

  seen.set(id, { name: resolvedName, rssi, updatedAt: now });
  store().upsertDevice({ id, name: resolvedName, rssi });
}

/**
 * Removes boards that stopped advertising, so the list only offers devices
 * that can be connected to right now.
 */
function pruneStaleDevices(): void {
  const now = Date.now();
  const staleIds = new Set(
    store()
      .devices.filter((d) => !pinnedIds.has(d.id))
      .filter((d) => now - (lastSeenAt.get(d.id) ?? 0) > DEVICE_STALE_MS)
      .map((d) => d.id),
  );
  if (staleIds.size === 0) return;

  for (const id of staleIds) seen.delete(id);
  store().setDevices(store().devices.filter((d) => !staleIds.has(d.id)));
}

/**
 * A board still linked to this phone does not advertise, so a scan cannot see
 * it. On Android a link nobody is using (left over from a JS reload) is closed,
 * and the board advertises again. Anything else linked is listed as it is.
 */
async function handleLinkedDevices(ble: BleManager, isCurrent: () => boolean): Promise<void> {
  try {
    const linked = await ble.connectedDevices([SERVICE_UUID]);
    for (const device of linked) {
      if (!isCurrent()) return;
      if (IS_ANDROID && active?.device.id !== device.id) {
        await ble.cancelDeviceConnection(device.id).catch(ignore);
        continue;
      }
      matchedIds.add(device.id);
      pinnedIds.add(device.id);
      reportDevice(device.id, device.name ?? device.localName, undefined);
    }
  } catch {
    // Not fatal; the scan still runs.
  }
}

/** Starts the native scan for a scan session, with a guard against a silent scan. */
function runMainScan(ble: BleManager, session: number, restartsLeft: number): void {
  const isCurrent = () => session === scanSession;
  let packets = 0;

  const restart = () => {
    if (mainScanToken !== null) endNativeScan(mainScanToken);
    mainScanToken = null;
    if (silentTimer) clearTimeout(silentTimer);
    silentTimer = null;
    markAndroidScanLimitHit();
    void waitForAndroidScanSlot(isCurrent).then(() => {
      if (isCurrent()) runMainScan(ble, session, restartsLeft - 1);
    });
  };

  mainScanToken = beginNativeScan(ble, (error, device) => {
    if (!isCurrent()) return;
    if (error) {
      log(`scan failed: ${describeError(error)}`);
      // On Android a failed start is nearly always the scan limit, counted by
      // the native library across JS reloads. Wait it out once.
      if (IS_ANDROID && error.errorCode === PlxErrorCode.ScanStartFailed && restartsLeft > 0) {
        restart();
        return;
      }
      stopScan();
      store().setError(mapScanError(error));
      return;
    }

    packets++;
    scanPackets.all++;
    if (!device || !isOurDevice(device)) return;

    scanPackets.ours++;
    logSighting(device);
    matchedIds.add(device.id);
    lastSeenAt.set(device.id, Date.now());
    reportDevice(device.id, device.name ?? device.localName, device.rssi ?? undefined);
  });

  // Android can drop a scan without telling anyone (see the scan limit above;
  // its own count survives an app restart, ours does not).
  if (IS_ANDROID && restartsLeft > 0) {
    silentTimer = setTimeout(() => {
      if (!isCurrent() || packets > 0) return;
      log('scan heard nothing at all; Android probably dropped it, starting again');
      restart();
    }, SCAN_SILENT_RESTART_MS);
  }
}

export type StartScanOptions = {
  /** Keep the current list and error. Used to keep scanning after a failed connect. */
  keepResults?: boolean;
};

/** Scans for ESP32 boards for SCAN_TIMEOUT_MS. Calling it again restarts the scan. */
export async function startScan({ keepResults = false }: StartScanOptions = {}): Promise<void> {
  stopScan();
  const session = ++scanSession;
  const isCurrent = () => session === scanSession;

  if (keepResults) {
    // Give listed devices a full grace period before they can go stale.
    const now = Date.now();
    for (const device of store().devices) lastSeenAt.set(device.id, now);
  } else {
    store().setError(null);
    store().setDevices([]);
    matchedIds.clear();
    seen.clear();
    lastSeenAt.clear();
    answeredIds.clear();
  }
  pinnedIds.clear();
  scanPackets.all = 0;
  scanPackets.ours = 0;
  // Show progress while waiting for permissions and the radio.
  store().setScanning(true);

  const fail = (code: BleErrorCode) => {
    if (!isCurrent()) return;
    store().setScanning(false);
    store().setError(code);
  };

  if (!(await requestBluetoothPermissions())) return fail('permission_denied');
  if (!isCurrent()) return;

  const ble = getManager();
  const state = await waitForSettledState(ble);
  if (!isCurrent()) return;
  if (state !== State.PoweredOn) {
    return fail(state === State.Unauthorized ? 'permission_denied' : 'bluetooth_off');
  }

  await handleLinkedDevices(ble, isCurrent);
  if (!isCurrent()) return;

  await waitForAndroidScanSlot(isCurrent);
  if (!isCurrent()) return;

  scanTimer = setTimeout(() => {
    if (isCurrent()) stopScan();
  }, SCAN_TIMEOUT_MS);
  staleTimer = setInterval(pruneStaleDevices, DEVICE_STALE_CHECK_MS);
  runMainScan(ble, session, 1);
}

/** Stops the scan. Safe to call at any time. */
export function stopScan(): void {
  scanSession++;
  clearScanTimers();
  if (mainScanToken !== null) {
    endNativeScan(mainScanToken);
    log(`scan stopped: ${scanPackets.all} packets, ${scanPackets.ours} from our boards`);
  }
  mainScanToken = null;
  if (store().scanning) store().setScanning(false);
  if (store().error === 'scan_throttled') store().setError(null);
}

// ---- Connection ------------------------------------------------------------

/** Characteristics this app needs. Missing ones mean the board runs old firmware. */
const REQUIRED_CHARACTERISTICS = [
  READINGS_CHARACTERISTIC_UUID,
  WIFI_CONFIG_CHARACTERISTIC_UUID,
  WIFI_STATUS_CHARACTERISTIC_UUID,
  PAIRING_CHARACTERISTIC_UUID,
];

class FirmwareOutdatedError extends Error {}
/** The board does not accept a setup until its button is pressed. */
class PairingClosedError extends Error {}

/** Names the step a connection attempt failed at, for the dev log. */
class ConnectStepError extends Error {
  constructor(
    readonly step: string,
    readonly cause: unknown,
  ) {
    super(step);
  }
}

async function step<T>(name: string, run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (error) {
    throw new ConnectStepError(name, error);
  }
}

/** Bumped by every connect and disconnect, so a stale attempt stops retrying. */
let connectSession = 0;
/** The device a connect() is working on, so disconnect() can cancel it. */
let connectingId: string | null = null;
/** Ends the pre-connect scan early when the connect is cancelled. */
let cancelPreScan: (() => void) | null = null;
/** Devices that this phone could reach only with a background connect, this app session. */
const needsAutoConnect = new Set<string>();

const isFresh = (deviceId: string) =>
  Date.now() - (lastSeenAt.get(deviceId) ?? 0) < FRESH_ADVERT_MS;

type PreScanResult = 'heard' | 'absent' | 'unknown';

/**
 * Scans briefly until one device advertises. Android connects most reliably
 * right after it has heard the board, and this tells "board is silent" apart
 * from "board is there but the link failed".
 *
 * "absent" means other devices were heard but not this one. "unknown" means
 * the scan could not tell: the scan limit is used up, or nothing at all was
 * heard (which is what a scan dropped by Android looks like).
 */
function waitForAdvertisement(
  ble: BleManager,
  deviceId: string,
  timeoutMs: number,
): Promise<PreScanResult> {
  if (IS_ANDROID && !tryClaimAndroidScanSlot()) {
    log('could not look for the board before connecting: no scan start left');
    return Promise.resolve('unknown');
  }

  return new Promise((resolve) => {
    const startedAt = Date.now();
    let done = false;
    let packets = 0;
    let token = 0;

    const finish = (result: PreScanResult) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      cancelPreScan = null;
      endNativeScan(token);
      log(
        `looked for the board before connecting: ${result} after ${Date.now() - startedAt} ms, ${packets} packets`,
      );
      resolve(result);
    };

    const timer = setTimeout(() => finish(packets > 0 ? 'absent' : 'unknown'), timeoutMs);
    cancelPreScan = () => finish('unknown');

    token = beginNativeScan(ble, (error, device) => {
      if (error) return finish('unknown');
      packets++;
      if (device?.id !== deviceId) return;
      lastSeenAt.set(deviceId, Date.now());
      finish('heard');
    });
  });
}

/**
 * Connect, raise the MTU, discover. One step at a time: bundling the MTU
 * request into the connect call makes every failure surface as "Operation was
 * cancelled", which hides the real cause.
 *
 * No connection priority request. Android already uses a fast interval while
 * it discovers services, and a permanently fast link leaves the board's
 * single radio too little time to join Wi-Fi.
 */
async function openLink(
  ble: BleManager,
  deviceId: string,
  options: ConnectionOptions,
): Promise<BleDevice> {
  const device = await step('connect', () => ble.connectToDevice(deviceId, options));

  // A larger MTU lets the credentials go in one write. Optional: without it
  // Android splits the write, which the ESP32 also accepts. iOS negotiates on its own.
  if (IS_ANDROID) {
    await device
      .requestMTU(BLE_MTU)
      .catch((error: unknown) => log(`MTU request failed: ${describeError(error)}`));
  }

  await step('discover', () => device.discoverAllServicesAndCharacteristics());
  return device;
}

async function hasRequiredCharacteristics(device: BleDevice): Promise<boolean> {
  try {
    const characteristics = await device.characteristicsForService(SERVICE_UUID);
    const available = new Set(characteristics.map((c) => c.uuid.toLowerCase()));
    return REQUIRED_CHARACTERISTICS.every((uuid) => available.has(uuid));
  } catch (error) {
    // No such service at all counts as missing; anything else is a link problem.
    if ((error as Partial<BleError>).errorCode === PlxErrorCode.ServiceNotFound) return false;
    throw new ConnectStepError('characteristics', error);
  }
}

/** Null when the board sent something unexpected. Rejects when the link fails. */
async function readPairingInfo(device: BleDevice): Promise<PairingInfo | null> {
  const { value } = await device.readCharacteristicForService(
    SERVICE_UUID,
    PAIRING_CHARACTERISTIC_UUID,
  );
  return parsePairingInfo(value);
}

/**
 * One connection attempt, up to the point where the board's services are
 * known to be the ones this app needs.
 *
 * Android can serve an old copy of a board's services after a firmware upload
 * (it caches them per device). So before blaming the firmware, the link is
 * opened once more with the cache cleared.
 */
async function connectOnce(
  ble: BleManager,
  deviceId: string,
  autoConnect: boolean,
): Promise<BleDevice> {
  const options: ConnectionOptions = {
    autoConnect,
    timeout: autoConnect ? AUTO_CONNECT_TIMEOUT_MS : DIRECT_CONNECT_TIMEOUT_MS,
  };

  const device = await openLink(ble, deviceId, options);
  if (await hasRequiredCharacteristics(device)) return device;
  if (!IS_ANDROID) throw new FirmwareOutdatedError('Board is missing required characteristics');

  log('required characteristics are missing; connecting again with a fresh service list');
  await ble.cancelDeviceConnection(deviceId).catch(ignore);
  await delay(CONNECT_RETRY_DELAYS_MS[0]);
  const refreshed = await openLink(ble, deviceId, { ...options, refreshGatt: 'OnConnected' });
  if (await hasRequiredCharacteristics(refreshed)) return refreshed;
  throw new FirmwareOutdatedError('Board is missing required characteristics');
}

/**
 * Subscribes to a characteristic that notifies JSON.
 *
 * A notification carries at most MTU - 3 bytes, and the rest is cut off. If
 * the larger MTU was not granted, a status message arrives as broken JSON. A
 * read has no such limit, so a notification that does not parse is read again.
 */
function monitorJson<T>(
  device: BleDevice,
  characteristicUuid: string,
  parse: (base64Value: string | null) => T | null,
  onValue: (value: T) => void,
): Subscription {
  return device.monitorCharacteristicForService(
    SERVICE_UUID,
    characteristicUuid,
    (error, characteristic) => {
      if (error) return; // A dropped link is reported by onDisconnected.

      const value = parse(characteristic?.value ?? null);
      if (value) return onValue(value);

      device
        .readCharacteristicForService(SERVICE_UUID, characteristicUuid)
        .then((full) => {
          const fullValue = parse(full.value);
          if (fullValue && active?.device.id === device.id) onValue(fullValue);
        })
        .catch(ignore);
    },
  );
}

/**
 * Subscribes to the board and makes it the active connection. Resolves false
 * if the link dropped in the meantime; then no disconnect event would arrive.
 */
async function attach(device: BleDevice): Promise<boolean> {
  const disconnectSub = device.onDisconnected(() => handleDisconnected(device.id));

  const readingSub = monitorJson(
    device,
    READINGS_CHARACTERISTIC_UUID,
    (value) => parseReading(value),
    handleReading,
  );
  const wifiStatusSub = monitorJson(
    device,
    WIFI_STATUS_CHARACTERISTIC_UUID,
    parseWifiStatus,
    handleWifiStatus,
  );

  active = { device, disconnectSub, readingSub, wifiStatusSub };

  if (await device.isConnected().catch(() => false)) return true;
  releaseActive();
  return false;
}

/**
 * Runs the attempts for one connect(). Resolves "connected", "cancelled" (the
 * session ended; the canceller has already updated the store), or the error
 * to show.
 *
 * Why it retries: on Android most failures are a link that starts and dies
 * within a second (GATT error 133, radio reason 0x3E "connection failed to be
 * established"). Each of those is cheap and the next one often works, so there
 * are several direct attempts. iOS does the same retrying inside the system,
 * which is why it looks more reliable there.
 *
 * Order: direct attempts, then on Android one background connect, where the
 * system itself keeps trying until a link holds.
 */
async function establish(
  ble: BleManager,
  deviceId: string,
  isCurrent: () => boolean,
): Promise<'connected' | 'cancelled' | BleErrorCode> {
  // A link to this board that nobody is using would stop it from advertising.
  if (IS_ANDROID && (await ble.isDeviceConnected(deviceId).catch(() => false))) {
    await ble.cancelDeviceConnection(deviceId).catch(ignore);
  }
  if (!isCurrent()) return 'cancelled';

  /** Closes whatever the attempt left open, and reports a cancelled session. */
  const cleanUp = async (): Promise<boolean> => {
    await ble.cancelDeviceConnection(deviceId).catch(ignore);
    return isCurrent();
  };

  const directAttempts = IS_ANDROID && needsAutoConnect.has(deviceId) ? 2 : MAX_DIRECT_ATTEMPTS;
  let heard = isFresh(deviceId);
  let linkFailed = false;
  let timeouts = 0;

  for (let attempt = 1; attempt <= directAttempts; attempt++) {
    if (IS_ANDROID && !isFresh(deviceId)) {
      const result = await waitForAdvertisement(ble, deviceId, PRE_CONNECT_SCAN_MS);
      if (!isCurrent()) return 'cancelled';
      if (result === 'heard') heard = true;
      // Silent right now. A direct attempt would only time out; the background
      // connect below waits for the board to come back, if it was ever there.
      if (result === 'absent') break;
    }
    await settleAfterScan();
    if (!isCurrent()) return 'cancelled';

    const startedAt = Date.now();
    try {
      const device = await connectOnce(ble, deviceId, false);
      if (!isCurrent()) {
        await cleanUp();
        return 'cancelled';
      }
      const pairing = await step('pairing', () => readPairingInfo(device));
      if (pairing && !pairing.open) throw new PairingClosedError();
      if (!isCurrent()) {
        await cleanUp();
        return 'cancelled';
      }
      if (await attach(device)) {
        needsAutoConnect.delete(deviceId);
        log(`connected on attempt ${attempt} after ${Date.now() - startedAt} ms`);
        return 'connected';
      }
      throw new ConnectStepError('subscribe', new Error('link dropped right after connecting'));
    } catch (error) {
      const elapsed = Date.now() - startedAt;
      if (!(await cleanUp())) return 'cancelled';
      if (error instanceof FirmwareOutdatedError) return 'firmware_outdated';
      if (error instanceof PairingClosedError) return 'pairing_closed';

      const failedStep = error instanceof ConnectStepError ? error.step : 'connect';
      const cause = error instanceof ConnectStepError ? error.cause : error;
      log(
        `connect attempt ${attempt}/${directAttempts} failed at ${failedStep} after ${elapsed} ms: ${describeError(cause)}`,
      );

      if (failedStep === 'connect' && elapsed >= FAST_FAIL_MS) {
        // No link at all: the board is not answering. Look for it before the next try.
        timeouts++;
        lastSeenAt.delete(deviceId);
        if (timeouts >= MAX_CONNECT_TIMEOUTS) break;
      } else {
        // The board answered but the link did not hold.
        linkFailed = true;
        heard = true;
      }

      if (attempt < directAttempts) {
        await delay(CONNECT_RETRY_DELAYS_MS[Math.min(attempt, CONNECT_RETRY_DELAYS_MS.length) - 1]);
        if (!isCurrent()) return 'cancelled';
      }
    }
  }

  if (IS_ANDROID && (heard || linkFailed)) {
    log('direct connects failed; trying a background connect');
    const startedAt = Date.now();
    let refusal: BleErrorCode | null = null;
    try {
      const device = await connectOnce(ble, deviceId, true);
      const pairing = await step('pairing', () => readPairingInfo(device));
      if (pairing && !pairing.open) throw new PairingClosedError();
      if (isCurrent() && (await attach(device))) {
        needsAutoConnect.add(deviceId);
        log(`connected in the background after ${Date.now() - startedAt} ms`);
        return 'connected';
      }
    } catch (error) {
      if (error instanceof FirmwareOutdatedError) refusal = 'firmware_outdated';
      if (error instanceof PairingClosedError) refusal = 'pairing_closed';
      const cause = error instanceof ConnectStepError ? error.cause : error;
      log(`background connect failed after ${Date.now() - startedAt} ms: ${describeError(cause)}`);
    }
    if (!(await cleanUp())) return 'cancelled';
    if (refusal) return refusal;
  }

  return heard || linkFailed ? 'connect_failed' : 'device_not_found';
}

/**
 * Connects to a scanned device and subscribes to readings and Wi-Fi status.
 * Resolves true when connected. On failure it sets the error, starts scanning
 * again so the list stays current, and resolves false. Resolves false without
 * an error when disconnect() cancelled it.
 */
export async function connect(deviceId: string): Promise<boolean> {
  stopScan();
  await disconnect();

  const session = ++connectSession;
  const isCurrent = () => session === connectSession;
  store().setError(null);
  store().setConnection('connecting');
  connectingId = deviceId;

  const result = await establish(getManager(), deviceId, isCurrent);
  if (result === 'cancelled' || !isCurrent()) return false;

  connectingId = null;
  if (result === 'connected') {
    store().setConnection('connected');
    return true;
  }

  if (__DEV__) console.warn(`[ble] could not connect to ${deviceId}: ${result}`);
  store().setConnection('disconnected');
  store().setError(result);
  void startScan({ keepResults: true });
  return false;
}

/** Drops the current connection, and cancels a connect() that is still running. */
export async function disconnect(): Promise<void> {
  connectSession++;
  cancelPreScan?.();

  const ids = new Set<string>();
  if (connectingId) ids.add(connectingId);
  if (active) ids.add(active.device.id);
  connectingId = null;

  if (ids.size > 0) {
    const ble = getManager();
    await Promise.all([...ids].map((id) => ble.cancelDeviceConnection(id).catch(ignore)));
  }

  releaseActive();
  if (store().connection !== 'disconnected') store().setConnection('disconnected');
  failSetup('disconnected');
}

/** Cancels a running connect() without waiting. Used when the radio goes away. */
function abortConnecting(): void {
  if (store().connection !== 'connecting') return;
  connectSession++;
  cancelPreScan?.();
  if (connectingId) manager?.cancelDeviceConnection(connectingId).catch(ignore);
  connectingId = null;
  store().setConnection('disconnected');
}

function releaseActive(): void {
  if (!active) return;
  active.readingSub.remove();
  active.wifiStatusSub.remove();
  active.disconnectSub.remove();
  active = null;
}

function handleDisconnected(id: string): void {
  if (!active || active.device.id !== id) return;
  releaseActive();
  // While connect() is still running it decides what the store shows.
  if (store().connection === 'connecting') return;
  store().setConnection('disconnected');
  failSetup('disconnected');
}

function handleReading(reading: Reading): void {
  store().setReading(reading);

  // The first reading after the board joined Wi-Fi completes the setup.
  if (store().setup.phase === 'receiving' && reading.receivedAt >= wifiConnectedAt) {
    firstReadingReceived = true;
    finishSetupWhenReady();
  }
}

// ---- Wi-Fi setup ----------------------------------------------------------

/**
 * Bumped by every startWifiSetup and cancelWifiSetup, so a write that
 * resolves after the user cancelled or retried is ignored.
 */
let setupSession = 0;
let setupTimer: ReturnType<typeof setTimeout> | null = null;
let wifiConnectedAt = 0;
/** The message of the running setup. It decrypts the board's answer. */
let sentMessage: SealedMessage | null = null;
/** A setup is done when both are true: a reading arrived, and the board's ID is stored. */
let firstReadingReceived = false;
let boardSaved = false;

const isSetupInProgress = (phase: SetupPhase) =>
  phase === 'sending' || phase === 'joining' || phase === 'receiving';

function updateSetup(patch: Partial<WifiSetup>): void {
  store().setSetup({ ...store().setup, ...patch });
}

function clearSetupTimer(): void {
  if (setupTimer) {
    clearTimeout(setupTimer);
    setupTimer = null;
  }
}

/** Fails the current step. Does nothing when no setup is running. */
function failSetup(failure: SetupFailure): void {
  const { phase } = store().setup;
  if (phase !== 'sending' && phase !== 'joining' && phase !== 'receiving') return;
  clearSetupTimer();
  updateSetup({ phase: 'failed', failedAt: phase, failure });
}

/** Fails with `failure` if nothing moves the setup on within `ms`. */
function armSetupTimer(ms: number, failure: SetupFailure): void {
  clearSetupTimer();
  setupTimer = setTimeout(() => failSetup(failure), ms);
}

/** Same rules as the firmware: SSID 1-32 bytes; password empty or 8-63 characters. */
export function validateWifiCredentials(ssid: string, password: string): boolean {
  // The firmware counts the SSID in UTF-8 bytes.
  const ssidBytes = utf8Bytes(ssid).length;
  const validSsid = ssid.trim().length > 0 && ssidBytes <= MAX_SSID_BYTES;
  const validPassword =
    password.length === 0 ||
    (password.length >= MIN_PASSWORD_LENGTH && password.length <= MAX_PASSWORD_LENGTH);
  return validSsid && validPassword;
}

/**
 * Sends credentials to the connected board and tracks it joining Wi-Fi.
 * Progress goes into `setup` in the store. The password is not kept.
 */
export async function startWifiSetup(ssid: string, password: string): Promise<void> {
  const session = ++setupSession;
  clearSetupTimer();
  sentMessage = null;
  firstReadingReceived = false;
  boardSaved = false;
  store().setSetup({ phase: 'sending', failedAt: null, failure: null, ssid });

  if (!validateWifiCredentials(ssid, password)) {
    failSetup('invalid_credentials');
    return;
  }

  const device = active?.device;
  if (!device) {
    failSetup('disconnected');
    return;
  }

  try {
    const pairing = await readPairingInfo(device);
    if (session !== setupSession) return;
    if (!pairing?.open) return failSetup(pairing ? 'pairing_closed' : 'write_failed');

    const message = sealMessage(
      pairing.boardKey,
      JSON.stringify({ ssid, password }),
      getRandomBytes(32),
    );
    sentMessage = message;
    await device.writeCharacteristicWithResponseForService(
      SERVICE_UUID,
      WIFI_CONFIG_CHARACTERISTIC_UUID,
      bytesToBase64(message.bytes),
    );
  } catch {
    if (session === setupSession) failSetup('write_failed');
    return;
  }
  if (session !== setupSession) return;

  // The board may already have reported "connecting"; only ever move forward.
  if (store().setup.phase === 'sending') updateSetup({ phase: 'joining' });
  if (store().setup.phase === 'joining') armSetupTimer(WIFI_JOIN_TIMEOUT_MS, 'timeout');
}

/** Stops tracking the setup. The board may still finish joining the network. */
export function cancelWifiSetup(): void {
  setupSession++;
  clearSetupTimer();
  store().setSetup(IDLE_SETUP);
}

function finishSetupWhenReady(): void {
  if (store().setup.phase !== 'receiving' || !firstReadingReceived || !boardSaved) return;
  clearSetupTimer();
  updateSetup({ phase: 'done' });
}

/**
 * Gets the board's secret ID and stores it on the phone. Without it the app
 * could not show the readings, so the setup fails when this does.
 */
async function fetchBoardId(): Promise<void> {
  const session = setupSession;
  const device = active?.device;
  const message = sentMessage;
  const isCurrent = () => session === setupSession && store().setup.phase === 'receiving';

  for (let attempt = 1; device && message && attempt <= BOARD_ID_READ_ATTEMPTS; attempt++) {
    const pairing = await readPairingInfo(device).catch(() => null);
    if (!isCurrent()) return;
    const id = pairing?.open && pairing.sealedId ? message.openId(pairing.sealedId) : null;
    if (id) {
      const name = store().devices.find((d) => d.id === device.id)?.name ?? device.name ?? 'ESP32';
      const saved = await saveBoard({ id, name }).then(
        () => true,
        () => false,
      );
      if (!isCurrent()) return;
      if (!saved) break;
      boardSaved = true;
      return finishSetupWhenReady();
    }
    log(`could not read the board's ID, attempt ${attempt}`);
    await delay(BOARD_ID_RETRY_MS);
    if (!isCurrent()) return;
  }
  failSetup('no_board_id');
}

function handleWifiStatus(status: BoardWifiStatus): void {
  const { phase } = store().setup;
  // Status only matters while sending or joining; later changes are ignored here.
  if (!isSetupInProgress(phase) || phase === 'receiving') return;

  switch (status.state) {
    case 'connecting':
      if (phase === 'sending') updateSetup({ phase: 'joining' });
      armSetupTimer(WIFI_JOIN_TIMEOUT_MS, 'timeout');
      break;
    case 'connected':
      wifiConnectedAt = Date.now();
      updateSetup({ phase: 'receiving' });
      armSetupTimer(FIRST_READING_TIMEOUT_MS, 'no_reading');
      void fetchBoardId();
      break;
    case 'failed':
      failSetup(status.reason ?? 'timeout');
      break;
    case 'idle':
    case 'reconnecting':
      break;
  }
}
