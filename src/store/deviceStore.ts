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
  'bluetooth_off' | 'location_off' | 'permission_denied' | 'scan_failed' | 'connect_failed';

type DeviceState = {
  devices: Device[];
  selectedDeviceId: string | null;
  connection: ConnectionStatus;
  latestReading: Reading | null;
  scanning: boolean;
  error: BleErrorCode | null;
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
  /** Returns the store to its initial state. */
  reset: () => void;
};

export type DeviceStore = DeviceState & DeviceActions;

const initialState: DeviceState = {
  devices: [],
  selectedDeviceId: null,
  connection: 'disconnected',
  latestReading: null,
  scanning: false,
  error: null,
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

  reset: () => set({ ...initialState, devices: [] }),
}));

/** The selected device, or null if none is selected or it is no longer in the list. */
export const selectSelectedDevice = (state: DeviceStore): Device | null =>
  state.devices.find((d) => d.id === state.selectedDeviceId) ?? null;

export const selectIsConnected = (state: DeviceStore): boolean => state.connection === 'connected';
