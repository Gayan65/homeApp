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

type DeviceState = {
  devices: Device[];
  selectedDeviceId: string | null;
  connection: ConnectionStatus;
  latestReading: Reading | null;
};

type DeviceActions = {
  /** Replaces the scan results. */
  setDevices: (devices: Device[]) => void;
  /** Adds a device, or replaces the one with the same id. */
  upsertDevice: (device: Device) => void;
  selectDevice: (id: string | null) => void;
  setConnection: (status: ConnectionStatus) => void;
  setReading: (reading: Reading) => void;
  /** Returns the store to its initial state. */
  reset: () => void;
};

export type DeviceStore = DeviceState & DeviceActions;

const initialState: DeviceState = {
  devices: [],
  selectedDeviceId: null,
  connection: 'disconnected',
  latestReading: null,
};

export const useDeviceStore = create<DeviceStore>()((set) => ({
  ...initialState,

  setDevices: (devices) => set({ devices: [...devices] }),

  upsertDevice: (device) =>
    set((state) => ({
      devices: [...state.devices.filter((d) => d.id !== device.id), device],
    })),

  selectDevice: (selectedDeviceId) => set({ selectedDeviceId }),

  setConnection: (connection) => set({ connection }),

  setReading: (latestReading) => set({ latestReading }),

  reset: () => set({ ...initialState, devices: [] }),
}));

/** The selected device, or null if none is selected or it is no longer in the list. */
export const selectSelectedDevice = (state: DeviceStore): Device | null =>
  state.devices.find((d) => d.id === state.selectedDeviceId) ?? null;

export const selectIsConnected = (state: DeviceStore): boolean => state.connection === 'connected';
