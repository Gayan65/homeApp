import type { Reading } from '../store/deviceStore';
import { decodeBase64Ascii } from './codec';
import { HUMIDITY_RANGE_PCT, TEMPERATURE_RANGE_C } from './constants';

/**
 * Parses a notification value into a Reading. Returns null for anything
 * malformed or out of range, so one bad packet never corrupts the store.
 */
export function parseReading(base64Value: string | null, receivedAt = Date.now()): Reading | null {
  if (!base64Value) return null;

  const text = decodeBase64Ascii(base64Value);
  if (text === null) return null;

  try {
    const json = JSON.parse(text) as { t?: unknown; h?: unknown };
    const { t, h } = json;
    if (typeof t !== 'number' || typeof h !== 'number') return null;
    if (!Number.isFinite(t) || !Number.isFinite(h)) return null;
    if (t < TEMPERATURE_RANGE_C.min || t > TEMPERATURE_RANGE_C.max) return null;
    if (h < HUMIDITY_RANGE_PCT.min || h > HUMIDITY_RANGE_PCT.max) return null;
    return { temperatureC: t, humidity: h, receivedAt };
  } catch {
    return null;
  }
}
