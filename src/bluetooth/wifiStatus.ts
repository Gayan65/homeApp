import { decodeBase64Ascii } from './codec';

/**
 * Wi-Fi status messages from the firmware's status characteristic.
 * Must match publishWifiStatus() in firmware/esp32_climate_monitor.
 */

export type BoardWifiState = 'idle' | 'connecting' | 'connected' | 'reconnecting' | 'failed';

export type BoardWifiFailure =
  'wrong_password' | 'network_not_found' | 'timeout' | 'invalid_credentials' | 'pairing_closed';

export type BoardWifiStatus = {
  state: BoardWifiState;
  reason?: BoardWifiFailure;
  ip?: string;
};

const STATES: readonly BoardWifiState[] = [
  'idle',
  'connecting',
  'connected',
  'reconnecting',
  'failed',
];
const FAILURES: readonly BoardWifiFailure[] = [
  'wrong_password',
  'network_not_found',
  'timeout',
  'invalid_credentials',
  'pairing_closed',
];

/** Parses a status notification. Returns null for anything unexpected. */
export function parseWifiStatus(base64Value: string | null): BoardWifiStatus | null {
  if (!base64Value) return null;
  const text = decodeBase64Ascii(base64Value);
  if (text === null) return null;

  try {
    const json = JSON.parse(text) as { state?: unknown; reason?: unknown; ip?: unknown };
    if (!STATES.includes(json.state as BoardWifiState)) return null;

    const status: BoardWifiStatus = { state: json.state as BoardWifiState };
    if (FAILURES.includes(json.reason as BoardWifiFailure)) {
      status.reason = json.reason as BoardWifiFailure;
    } else if (status.state === 'failed') {
      status.reason = 'timeout';
    }
    if (typeof json.ip === 'string') status.ip = json.ip;
    return status;
  } catch {
    return null;
  }
}
