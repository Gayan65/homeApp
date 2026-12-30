import { Platform } from 'react-native';

/**
 * BLE identifiers shared with the ESP32 firmware (firmware/esp32_climate_monitor/).
 * Change them in both places or the app will not find the device.
 */

/** Advertised by the ESP32; the scan filters on it so only our boards appear. */
export const SERVICE_UUID = 'b3f0a000-7c3e-4e5a-9d2b-1c6f8a4e0001';

/** Notifies a JSON string {"t":24.6,"h":48.0} every few seconds. */
export const READINGS_CHARACTERISTIC_UUID = 'b3f0a001-7c3e-4e5a-9d2b-1c6f8a4e0001';

/** The app writes {"ssid":"...","password":"..."} here, encrypted (see pairing.ts). */
export const WIFI_CONFIG_CHARACTERISTIC_UUID = 'b3f0a002-7c3e-4e5a-9d2b-1c6f8a4e0001';

/** The board notifies {"state":"connecting"} and so on while it joins the network. */
export const WIFI_STATUS_CHARACTERISTIC_UUID = 'b3f0a003-7c3e-4e5a-9d2b-1c6f8a4e0001';

/** Read by the app: whether setup is allowed, the board's one-time key, and later its ID. */
export const PAIRING_CHARACTERISTIC_UUID = 'b3f0a004-7c3e-4e5a-9d2b-1c6f8a4e0001';

/** Requested on Android so the credentials fit in one write. iOS negotiates on its own. */
export const BLE_MTU = 185;

/** Limits the firmware enforces (WPA2). Checked in the app too, for a clear message. */
export const MAX_SSID_BYTES = 32;
export const MIN_PASSWORD_LENGTH = 8;
export const MAX_PASSWORD_LENGTH = 63;

/** App-side safety nets in case a status notification is lost. */
export const WIFI_JOIN_TIMEOUT_MS = 35_000;
export const FIRST_READING_TIMEOUT_MS = 20_000;

/** Reading the board's ID after it joined Wi-Fi, when the radio is busiest. */
export const BOARD_ID_READ_ATTEMPTS = 4;
export const BOARD_ID_RETRY_MS = 700;

/** Advertised name prefix; a fallback match when the service UUID is not in a packet. */
export const DEVICE_NAME_PREFIX = 'ESP32-Climate';

export const SCAN_TIMEOUT_MS = 60_000;

/** How long to wait for the radio to leave the Unknown/Resetting state at start-up. */
export const BLUETOOTH_READY_TIMEOUT_MS = 5_000;

/** Android allows at most 5 scan starts per 30 seconds and silently drops the rest. */
export const ANDROID_SCAN_START_LIMIT = 5;
export const ANDROID_SCAN_WINDOW_MS = 30_000;

/**
 * An Android scan that hears nothing at all for this long was most likely
 * dropped by the system, so it is started again. The scan has no filter, so in
 * practice some nearby device is always heard within a second or two.
 */
export const SCAN_SILENT_RESTART_MS = 6_000;

/**
 * A listed device that has not been reported for this long is removed from
 * the list. Generous on purpose: Android reports a board only when its scan
 * response arrives, so a board at the edge of range is reported irregularly.
 */
export const DEVICE_STALE_MS = 15_000;
export const DEVICE_STALE_CHECK_MS = 2_000;

// ---- Connecting ------------------------------------------------------------

/** A device heard this recently is advertising now; no need to look for it first. */
export const FRESH_ADVERT_MS = 5_000;

/** Dev log only: a gap between two packets from the board that is worth a line. */
export const ADVERT_GAP_LOG_MS = 2_000;

/**
 * How long to look for the board before connecting, when it was not heard
 * recently. A board in range answers within a second; the rest is margin for
 * a weak link. The look ends the moment the board is heard, so a longer value
 * only delays the "not answering" message.
 */
export const PRE_CONNECT_SCAN_MS = 8_000;

/** Some Android radios fail a connect issued while the scan is still winding down. */
export const SCAN_SETTLE_MS = 500;

/** A direct connect that has not linked by now will not: the board is not advertising. */
export const DIRECT_CONNECT_TIMEOUT_MS = 8_000;

/** How long Android's background connect may take. It is the last resort. */
export const AUTO_CONNECT_TIMEOUT_MS = 20_000;

/**
 * An attempt that fails faster than this did reach the board, but the link
 * did not hold (Android reports GATT error 133). These are cheap, so there are
 * several of them. iOS retries inside the system and needs fewer.
 */
export const FAST_FAIL_MS = 3_000;
export const MAX_DIRECT_ATTEMPTS = Platform.OS === 'android' ? 6 : 3;

/** Attempts that end in a timeout mean the board is silent; stop after this many. */
export const MAX_CONNECT_TIMEOUTS = 2;

/**
 * Wait between attempts. The board advertises again about half a second after
 * a failed link, so the first wait covers that.
 */
export const CONNECT_RETRY_DELAYS_MS = [800, 1_000, 1_200, 1_500] as const;

/** Plausible sensor ranges (DHT22 spec). Readings outside these are discarded. */
export const TEMPERATURE_RANGE_C = { min: -40, max: 80 } as const;
export const HUMIDITY_RANGE_PCT = { min: 0, max: 100 } as const;
