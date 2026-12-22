import type { CloudReading } from '../store/deviceStore';

/**
 * Turns the answer of the Supabase REST API into readings. The answer is not
 * trusted: a row with a missing or wrong field is skipped.
 *
 * A row looks like
 *   {"id":812,"device_id":"E0:72:A1:CE:DF:7D","temperature":23.2,"humidity":41.6,
 *    "created_at":"2026-12-22T10:05:12.123456+00:00"}
 * and the names must match backend/supabase/schema.sql.
 */

/**
 * Parses a database timestamp to epoch milliseconds, or null. The database
 * sends six digits after the seconds; three are kept, which every JavaScript
 * engine can parse.
 */
export function parseTimestamp(value: unknown): number | null {
  if (typeof value !== 'string') return null;
  const time = Date.parse(value.replace(/(\.\d{3})\d+/, '$1'));
  return Number.isFinite(time) ? time : null;
}

function parseRow(row: unknown): CloudReading | null {
  if (typeof row !== 'object' || row === null) return null;
  const { id, device_id, temperature, humidity, created_at } = row as Record<string, unknown>;

  const recordedAt = parseTimestamp(created_at);
  if (typeof id !== 'number' || !Number.isSafeInteger(id)) return null;
  if (typeof device_id !== 'string' || device_id.length === 0) return null;
  if (typeof temperature !== 'number' || !Number.isFinite(temperature)) return null;
  if (typeof humidity !== 'number' || !Number.isFinite(humidity)) return null;
  if (recordedAt === null) return null;

  return { id, deviceId: device_id, temperatureC: temperature, humidity, recordedAt };
}

/** Returns null when the answer is not a list at all. */
export function parseReadings(body: unknown): CloudReading[] | null {
  if (!Array.isArray(body)) return null;
  const readings: CloudReading[] = [];
  for (const row of body) {
    const reading = parseRow(row);
    if (reading) readings.push(reading);
  }
  return readings;
}
