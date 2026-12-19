import {
  BleManager,
  State,
  type Device as BleDevice,
  type Subscription,
} from 'react-native-ble-plx';

import { useDeviceStore } from '../store/deviceStore';
import { READINGS_CHARACTERISTIC_UUID, SCAN_TIMEOUT_MS, SERVICE_UUID } from './constants';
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

let manager: BleManager | null = null;
let scanTimer: ReturnType<typeof setTimeout> | null = null;
let active: ActiveConnection | null = null;

const store = () => useDeviceStore.getState();

/** Created on first use, so importing this module has no native side effects. */
function getManager(): BleManager {
  if (!manager) {
    manager = new BleManager();
    manager.onStateChange((state) => {
      if (state !== State.PoweredOn) {
        stopScan();
        if (active) handleDisconnected(active.device.id);
        store().setError('bluetooth_off');
      }
    }, true);
  }
  return manager;
}

/** Scans for ESP32 boards advertising our service for SCAN_TIMEOUT_MS. */
export async function startScan(): Promise<void> {
  if (store().scanning) return;

  store().setError(null);

  if (!(await requestBluetoothPermissions())) {
    store().setError('permission_denied');
    return;
  }

  const ble = getManager();
  const state = await ble.state();
  if (state !== State.PoweredOn) {
    store().setError('bluetooth_off');
    return;
  }

  store().setDevices([]);
  store().setScanning(true);
  scanTimer = setTimeout(stopScan, SCAN_TIMEOUT_MS);

  ble.startDeviceScan([SERVICE_UUID], { allowDuplicates: false }, (error, device) => {
    if (error) {
      stopScan();
      store().setError('scan_failed');
      return;
    }
    if (!device) return;

    store().upsertDevice({
      id: device.id,
      name: device.name ?? device.localName ?? 'ESP32',
      rssi: device.rssi ?? undefined,
    });
  });
}

/** Stops the scan. Safe to call when no scan is running. */
export function stopScan(): void {
  if (scanTimer) {
    clearTimeout(scanTimer);
    scanTimer = null;
  }
  if (manager && store().scanning) {
    manager.stopDeviceScan();
  }
  store().setScanning(false);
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
