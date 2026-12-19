import { Platform } from 'react-native';
import {
  BleErrorCode as PlxErrorCode,
  BleManager,
  ScanCallbackType,
  ScanMode,
  State,
  type BleError,
  type Device as BleDevice,
  type Subscription,
} from 'react-native-ble-plx';

import { useDeviceStore, type BleErrorCode } from '../store/deviceStore';
import {
  ANDROID_SCAN_START_LIMIT,
  ANDROID_SCAN_WINDOW_MS,
  BLUETOOTH_READY_TIMEOUT_MS,
  DEVICE_NAME_PREFIX,
  READINGS_CHARACTERISTIC_UUID,
  SCAN_TIMEOUT_MS,
  SERVICE_UUID,
} from './constants';
import { requestBluetoothPermissions } from './permissions';
import { parseReading } from './readings';

/**
 * The only module that talks to the BLE library. Screens call these
 * functions; results go into the device store.
 *
 * Module-level state is deliberate: there is one radio and one connection.
 */

type ActiveConnection = {
  device: BleDevice;
  disconnectSub: Subscription;
  readingSub: Subscription | null;
};

/** Last value written to the store for each device, to skip redundant updates. */
type SeenDevice = { name: string; rssi: number | undefined; updatedAt: number };

/** Ignore RSSI jitter smaller than this, unless RSSI_REFRESH_MS has passed. */
const RSSI_CHANGE_DBM = 3;
const RSSI_REFRESH_MS = 1_000;

let manager: BleManager | null = null;
let scanTimer: ReturnType<typeof setTimeout> | null = null;
let active: ActiveConnection | null = null;

/**
 * Bumped by every startScan and stopScan. Async work in startScan checks it
 * after each await, so a scan that was stopped (or replaced) while waiting for
 * permissions or the radio never starts.
 */
let scanSession = 0;

/** Ids matched in this scan, so later packets without the UUID still count. */
const matchedIds = new Set<string>();
const seen = new Map<string, SeenDevice>();
const androidScanStarts: number[] = [];

const store = () => useDeviceStore.getState();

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

      stopScan();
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

const delay = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Waits until Android will accept another scan start without silently ignoring it. */
async function waitForAndroidScanSlot(): Promise<void> {
  if (Platform.OS !== 'android') return;

  const prune = () => {
    const now = Date.now();
    while (androidScanStarts.length && now - androidScanStarts[0] >= ANDROID_SCAN_WINDOW_MS) {
      androidScanStarts.shift();
    }
  };

  prune();
  if (androidScanStarts.length >= ANDROID_SCAN_START_LIMIT) {
    await delay(ANDROID_SCAN_WINDOW_MS - (Date.now() - androidScanStarts[0]) + 250);
    prune();
  }
  androidScanStarts.push(Date.now());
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

/** Scans for ESP32 boards for SCAN_TIMEOUT_MS. Calling it again restarts the scan. */
export async function startScan(): Promise<void> {
  stopScan();
  const session = ++scanSession;
  const isCurrent = () => session === scanSession;

  store().setError(null);
  store().setDevices([]);
  matchedIds.clear();
  seen.clear();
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

  // A board already connected to this phone stops advertising, so a scan
  // cannot see it (common after a JS reload). List those directly.
  try {
    const connected = await ble.connectedDevices([SERVICE_UUID]);
    if (!isCurrent()) return;
    for (const device of connected) {
      matchedIds.add(device.id);
      reportDevice(device.id, device.name ?? device.localName, undefined);
    }
  } catch {
    // Not fatal; the scan below still runs.
  }

  await waitForAndroidScanSlot();
  if (!isCurrent()) return;

  scanTimer = setTimeout(() => {
    if (isCurrent()) stopScan();
  }, SCAN_TIMEOUT_MS);

  // No native UUID filter: some Android phones drop filtered results, and the
  // name arrives in the scan response, which may not carry the UUID. Filter here.
  ble.startDeviceScan(
    null,
    {
      allowDuplicates: true,
      scanMode: ScanMode.LowLatency,
      callbackType: ScanCallbackType.AllMatches,
    },
    (error, device) => {
      if (!isCurrent()) return;
      if (error) {
        stopScan();
        store().setError(mapScanError(error));
        return;
      }
      if (!device || !isOurDevice(device)) return;

      matchedIds.add(device.id);
      reportDevice(device.id, device.name ?? device.localName, device.rssi ?? undefined);
    },
  );
}

/** Stops the scan. Safe to call at any time. */
export function stopScan(): void {
  scanSession++;
  if (scanTimer) {
    clearTimeout(scanTimer);
    scanTimer = null;
  }
  // stopDeviceScan is a no-op when nothing is scanning, so always call it.
  manager?.stopDeviceScan();
  if (store().scanning) store().setScanning(false);
}

/** Connects to a scanned device and starts receiving readings. */
export async function connect(deviceId: string): Promise<void> {
  stopScan();
  await disconnect();

  store().setError(null);
  store().setConnection('connecting');

  const ble = getManager();
  try {
    const device = await ble.connectToDevice(deviceId);
    const disconnectSub = device.onDisconnected(() => handleDisconnected(device.id));

    await device.discoverAllServicesAndCharacteristics();

    const readingSub = device.monitorCharacteristicForService(
      SERVICE_UUID,
      READINGS_CHARACTERISTIC_UUID,
      (error, characteristic) => {
        if (error) return; // A disconnect is handled by onDisconnected.
        const reading = parseReading(characteristic?.value ?? null);
        if (reading) store().setReading(reading);
      },
    );

    active = { device, disconnectSub, readingSub };
    store().setConnection('connected');
  } catch {
    await ble.cancelDeviceConnection(deviceId).catch(() => undefined);
    store().setConnection('disconnected');
    store().setError('connect_failed');
  }
}

/** Disconnects the current device, if any. */
export async function disconnect(): Promise<void> {
  if (!active) {
    store().setConnection('disconnected');
    return;
  }
  const id = active.device.id;
  await getManager()
    .cancelDeviceConnection(id)
    .catch(() => undefined);
  handleDisconnected(id);
}

function handleDisconnected(id: string): void {
  if (!active || active.device.id !== id) return;
  active.readingSub?.remove();
  active.disconnectSub.remove();
  active = null;
  store().setConnection('disconnected');
}
