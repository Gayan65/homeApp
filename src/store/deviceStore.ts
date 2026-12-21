import { create } from 'zustand';

/**
 * Device store: the state shared between the Bluetooth scan, Wi-Fi setup,
 * sending and dashboard screens.
 *
 * Deliberately not persisted, and never holds Wi-Fi passwords. A fresh launch
 * starts disconnected.
 */

export type ConnectionStatus = 'disconnected' | 'connecting' | 'connected';

export type Device = {
  id: string;
  name: string;
  /** Signal strength in dBm, from the last scan. */
  rssi?: number;
};

export type Reading = {
  temperatureC: number;
  humidity: number;
  /** Epoch milliseconds when the reading was received. */
  receivedAt: number;
};

/**
 * Error codes, not messages. The UI maps each code to a translated string.
 */
export type BleErrorCode =
  | 'bluetooth_off'
  | 'location_off'
  | 'permission_denied'
  | 'scan_failed'
  /** Android is holding the scan back for a few seconds; it resumes by itself. */
  | 'scan_throttled'
  /** The board was heard, but the link did not hold. */
  | 'connect_failed'
  /** The board is not advertising: off, out of range, or linked to another phone. */
  | 'device_not_found'
  | 'firmware_outdated';

/**
 * Wi-Fi setup, as shown on the sending screen:
 * sending (app writes credentials) -> joining (board connects to Wi-Fi) ->
 * receiving (waiting for the first reading) -> done. Any step can fail.
 */
export type SetupPhase = 'idle' | 'sending' | 'joining' | 'receiving' | 'done' | 'failed';

export type SetupFailure =
  | 'write_failed'
  | 'wrong_password'
  | 'network_not_found'
  | 'invalid_credentials'
  | 'timeout'
  | 'no_reading'
  | 'disconnected';

export type WifiSetup = {
  phase: SetupPhase;
  /** The phase that failed, so the screen can mark the right step. */
  failedAt: Exclude<SetupPhase, 'idle' | 'done' | 'failed'> | null;
  failure: SetupFailure | null;
  /** Network being joined. The password is never stored. */
  ssid: string | null;
};

type DeviceState = {
  devices: Device[];
  selectedDeviceId: string | null;
  connection: ConnectionStatus;
  latestReading: Reading | null;
  scanning: boolean;
  error: BleErrorCode | null;
  setup: WifiSetup;
};

type DeviceActions = {
  /** Replaces the scan results. */
  setDevices: (devices: Device[]) => void;
  /** Adds a device, or replaces the one with the same id. */
  upsertDevice: (device: Device) => void;
  selectDevice: (id: string | null) => void;
  setConnection: (status: ConnectionStatus) => void;
  setReading: (reading: Reading) => void;
  setScanning: (scanning: boolean) => void;
  setError: (error: BleErrorCode | null) => void;
  setSetup: (setup: WifiSetup) => void;
  /** Returns the store to its initial state. */
  reset: () => void;
};

export type DeviceStore = DeviceState & DeviceActions;

export const IDLE_SETUP: WifiSetup = { phase: 'idle', failedAt: null, failure: null, ssid: null };

const initialState: DeviceState = {
  devices: [],
  selectedDeviceId: null,
  connection: 'disconnected',
  latestReading: null,
  scanning: false,
  error: null,
  setup: IDLE_SETUP,
};

export const useDeviceStore = create<DeviceStore>()((set) => ({
  ...initialState,

  setDevices: (devices) => set({ devices: [...devices] }),

  // Updates in place so cards keep their position as signal strength changes.
  upsertDevice: (device) =>
    set((state) => {
      const index = state.devices.findIndex((d) => d.id === device.id);
      if (index === -1) return { devices: [...state.devices, device] };
      const devices = [...state.devices];
      devices[index] = device;
      return { devices };
    }),

  selectDevice: (selectedDeviceId) => set({ selectedDeviceId }),

  setConnection: (connection) => set({ connection }),

  setReading: (latestReading) => set({ latestReading }),

  setScanning: (scanning) => set({ scanning }),

  setError: (error) => set({ error }),

  setSetup: (setup) => set({ setup }),

  reset: () => set({ ...initialState, devices: [] }),
}));

/** The selected device, or null if none is selected or it is no longer in the list. */
export const selectSelectedDevice = (state: DeviceStore): Device | null =>
  state.devices.find((d) => d.id === state.selectedDeviceId) ?? null;

export const selectIsConnected = (state: DeviceStore): boolean => state.connection === 'connected';
