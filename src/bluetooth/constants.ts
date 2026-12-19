/**
 * BLE identifiers shared with the ESP32 firmware (firmware/esp32_climate_monitor/).
 * Change them in both places or the app will not find the device.
 */

/** Advertised by the ESP32; the scan filters on it so only our boards appear. */
export const SERVICE_UUID = 'b3f0a000-7c3e-4e5a-9d2b-1c6f8a4e0001';

/** Notifies a JSON string {"t":24.6,"h":48.0} every few seconds. */
export const READINGS_CHARACTERISTIC_UUID = 'b3f0a001-7c3e-4e5a-9d2b-1c6f8a4e0001';

export const SCAN_TIMEOUT_MS = 10_000;

/** Plausible sensor ranges (DHT22 spec). Readings outside these are discarded. */
export const TEMPERATURE_RANGE_C = { min: -40, max: 80 } as const;
export const HUMIDITY_RANGE_PCT = { min: 0, max: 100 } as const;
