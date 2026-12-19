import type { Reading } from '../store/deviceStore';
import { HUMIDITY_RANGE_PCT, TEMPERATURE_RANGE_C } from './constants';

const BASE64_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

/**
 * Decodes base64 to text. The firmware sends ASCII JSON, so bytes map straight
 * to characters. Returns null on invalid input instead of throwing.
 */
export function decodeBase64Ascii(input: string): string | null {
  const clean = input.replace(/=+$/, '');
  let buffer = 0;
  let bits = 0;
  let out = '';

  for (const char of clean) {
    const value = BASE64_ALPHABET.indexOf(char);
    if (value < 0) return null;
    buffer = ((buffer << 6) | value) & 0xffffff;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      out += String.fromCharCode((buffer >> bits) & 0xff);
    }
  }
  return out;
}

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
