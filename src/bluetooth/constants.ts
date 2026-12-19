/**
 * BLE identifiers shared with the ESP32 firmware (firmware/esp32_climate_monitor/).
 * Change them in both places or the app will not find the device.
 */

/** Advertised by the ESP32; the scan filters on it so only our boards appear. */
export const SERVICE_UUID = 'b3f0a000-7c3e-4e5a-9d2b-1c6f8a4e0001';

/** Notifies a JSON string {"t":24.6,"h":48.0} every few seconds. */
export const READINGS_CHARACTERISTIC_UUID = 'b3f0a001-7c3e-4e5a-9d2b-1c6f8a4e0001';

/** Advertised name prefix; a fallback match when the service UUID is not in a packet. */
export const DEVICE_NAME_PREFIX = 'ESP32-Climate';

export const SCAN_TIMEOUT_MS = 15_000;

/** How long to wait for the radio to leave the Unknown/Resetting state at start-up. */
export const BLUETOOTH_READY_TIMEOUT_MS = 5_000;

/** Android allows at most 5 scan starts per 30 seconds and silently drops the rest. */
export const ANDROID_SCAN_START_LIMIT = 5;
export const ANDROID_SCAN_WINDOW_MS = 30_000;

/** Plausible sensor ranges (DHT22 spec). Readings outside these are discarded. */
export const TEMPERATURE_RANGE_C = { min: -40, max: 80 } as const;
export const HUMIDITY_RANGE_PCT = { min: 0, max: 100 } as const;
