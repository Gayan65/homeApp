import { create } from 'zustand';

/**
 * Device store: the state shared between the Bluetooth scan, Wi-Fi setup,
 * sending and dashboard screens.
 *
 * Not persisted, and never holds Wi-Fi passwords. A fresh launch starts
 * disconnected. Only `board` is also stored on the phone, by
 * src/cloud/savedBoard.ts.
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
  | 'firmware_outdated'
  /** The board is set up already, and its button was not pressed to allow it again. */
  | 'pairing_closed';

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
  | 'pairing_closed'
  /** The board joined Wi-Fi, but the app could not get or store its ID. */
  | 'no_board_id'
  | 'disconnected';

export type WifiSetup = {
  phase: SetupPhase;
  /** The phase that failed, so the screen can mark the right step. */
  failedAt: Exclude<SetupPhase, 'idle' | 'done' | 'failed'> | null;
  failure: SetupFailure | null;
  /** Network being joined. The password is never stored. */
  ssid: string | null;
};

/**
 * Why the dashboard could not load readings from Supabase. Codes, not
 * messages, like the Bluetooth errors.
 */
export type CloudErrorCode =
  /** No project address and key in .env.local. */
  | 'not_configured'
  | 'offline'
  | 'timeout'
  | 'bad_key'
  /** The key works, but the database does not let it read the table. */
  | 'read_not_allowed'
  | 'table_missing'
  | 'server_error'
  | 'bad_response';

/** The board this phone was set up with. */
export type SavedBoard = {
  /** Secret: whoever knows it can read the board's readings. */
  id: string;
  /** The name it advertises, such as "ESP32-Climate-DF7D". For showing. */
  name: string;
};

/** One row that a board uploaded. */
export type CloudReading = {
  /** The row's number in the database. Newer rows have higher numbers. */
  id: number;
  /** The board's secret ID, as the firmware sends it. Not for showing or logging. */
  deviceId: string;
  temperatureC: number;
  humidity: number;
  /** Epoch milliseconds when the database stored the row. */
  recordedAt: number;
};

export type CloudReadings = {
  /** The saved board's newest reading, however old, or null when there is none. */
  latest: CloudReading | null;
  /** That board's readings of the last 24 hours, newest first. */
  readings: CloudReading[];
  /** Why the last load failed. Cleared by the next load that works. */
  error: CloudErrorCode | null;
  loading: boolean;
  /** A load the user asked for by pulling down. */
  refreshing: boolean;
  /** Epoch milliseconds of the last load that worked, or null before the first one. */
  loadedAt: number | null;
  /**
   * Epoch milliseconds when the backend last answered, well or with an error,
   * since a screen started watching. Null while nothing is known yet.
   */
  checkedAt: number | null;
  /**
   * A board was just set up over Bluetooth: until this time it counts as
   * connected, also before its first reading has arrived.
   */
  expectBoardUntil: number | null;
  /** The backend's clock minus the phone's clock, in milliseconds. */
  clockOffsetMs: number;
};

type DeviceState = {
  devices: Device[];
  selectedDeviceId: string | null;
  connection: ConnectionStatus;
  latestReading: Reading | null;
  scanning: boolean;
  error: BleErrorCode | null;
  setup: WifiSetup;
  cloud: CloudReadings;
  /** Null until one is set up, and until the phone's storage has been read. */
  board: SavedBoard | null;
  offline: boolean;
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
  /** Changes the given fields of the dashboard's readings and keeps the rest. */
  setCloud: (change: Partial<CloudReadings>) => void;
  /** Another board than before also clears the readings. */
  setBoard: (board: SavedBoard) => void;
  setOffline: (offline: boolean) => void;
  /** Returns the store to its initial state. */
  reset: () => void;
};

export type DeviceStore = DeviceState & DeviceActions;

export const IDLE_SETUP: WifiSetup = { phase: 'idle', failedAt: null, failure: null, ssid: null };

const INITIAL_CLOUD: CloudReadings = {
  latest: null,
  readings: [],
  error: null,
  loading: false,
  refreshing: false,
  loadedAt: null,
  checkedAt: null,
  expectBoardUntil: null,
  clockOffsetMs: 0,
};

const initialState: DeviceState = {
  devices: [],
  selectedDeviceId: null,
  connection: 'disconnected',
  latestReading: null,
  scanning: false,
  error: null,
  setup: IDLE_SETUP,
  cloud: INITIAL_CLOUD,
  board: null,
  offline: false,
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

  setCloud: (change) => set((state) => ({ cloud: { ...state.cloud, ...change } })),

  setBoard: (board) =>
    set((state) => ({
      board,
      cloud: state.board?.id === board.id ? state.cloud : INITIAL_CLOUD,
    })),

  setOffline: (offline) => set({ offline }),

  reset: () => set({ ...initialState, devices: [] }),
}));

/** The selected device, or null if none is selected or it is no longer in the list. */
export const selectSelectedDevice = (state: DeviceStore): Device | null =>
  state.devices.find((d) => d.id === state.selectedDeviceId) ?? null;

export const selectIsConnected = (state: DeviceStore): boolean => state.connection === 'connected';
