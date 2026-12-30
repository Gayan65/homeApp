import type { CloudErrorCode, CloudReading } from '../store/deviceStore';
import { getCloudConfig } from './config';
import { HISTORY_MS } from './history';
import { parseReadings } from './parseReadings';

/**
 * Reads one board's readings over Supabase's REST API. Plain fetch, no client
 * library: the app only ever calls one database function, board_readings()
 * (see backend/supabase/schema.sql), which answers only for a board's secret ID.
 * The ID goes in the body, not in the address, so it stays out of server logs.
 *
 * Never throws. Every way a request can go wrong comes back as a code that
 * the dashboard turns into text.
 */

const FUNCTION_PATH = '/rest/v1/rpc/board_readings';
/** Give up on one request after this long, so the screen never waits without end. */
const REQUEST_TIMEOUT_MS = 10000;
/**
 * A day of one board is 1440 rows. Supabase caps the rows of one answer (1000
 * by default), so the history is asked for in pages that stay under the cap.
 */
const PAGE_ROWS = 500;
const MAX_PAGES = 8;

/** The function's arguments. Those left out have defaults in the database. */
type Query = {
  board_id: string;
  since?: string;
  after_id?: number;
  before_id?: number;
  max_rows: number;
};

type Failure = { ok: false; error: CloudErrorCode };
type Rows =
  | {
      ok: true;
      readings: CloudReading[];
      rowCount: number;
      /** The backend's clock minus the phone's, or null when the answer carried no time. */
      clockOffsetMs: number | null;
    }
  | Failure;

/** A difference this small is the one second steps of the server's time, not a wrong clock. */
const CLOCK_NOISE_MS = 2000;

export type DashboardData = {
  /** The board's newest reading, or null when it has none. */
  latest: CloudReading | null;
  /** Its readings of the last 24 hours, newest first. */
  readings: CloudReading[];
};
export type DashboardResult =
  ({ ok: true; clockOffsetMs: number | null } & DashboardData) | Failure;

/** Supabase answers an error with JSON that carries a Postgres or API code. */
async function errorCodeOf(response: Response): Promise<string | null> {
  try {
    const body: unknown = await response.json();
    if (typeof body !== 'object' || body === null) return null;
    const code = (body as Record<string, unknown>).code;
    return typeof code === 'string' ? code : null;
  } catch {
    return null;
  }
}

async function failureOf(response: Response): Promise<CloudErrorCode> {
  const code = await errorCodeOf(response);
  // The table or the function was never created.
  if (response.status === 404) return 'table_missing';
  // The key is fine, but it may not call the function.
  if (code === '42501') return 'read_not_allowed';
  if (response.status === 401 || response.status === 403) return 'bad_key';
  // Everything else: Supabase is down, the project is paused, too many requests.
  return 'server_error';
}

/**
 * One call of the database function. `request` belongs to the caller, who aborts it to
 * cancel; a cancelled request comes back as a failure that the caller ignores.
 */
async function getRows(query: Query, request: AbortController): Promise<Rows> {
  const config = getCloudConfig();
  if (!config) return { ok: false, error: 'not_configured' };

  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    request.abort();
  }, REQUEST_TIMEOUT_MS);

  try {
    const response = await fetch(`${config.url}${FUNCTION_PATH}`, {
      method: 'POST',
      body: JSON.stringify(query),
      // The key goes in both headers, as in Supabase's own example for this API.
      headers: {
        apikey: config.key,
        Authorization: `Bearer ${config.key}`,
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
      signal: request.signal,
    });
    if (!response.ok) return { ok: false, error: await failureOf(response) };

    // Every answer carries the server's time. Ages of readings are measured
    // against it, so a phone with a wrong clock does not make a board look silent.
    const serverTime = Date.parse(response.headers?.get('date') ?? '');
    const difference = Number.isFinite(serverTime) ? serverTime - Date.now() : null;
    const clockOffsetMs =
      difference !== null && Math.abs(difference) < CLOCK_NOISE_MS ? 0 : difference;

    let body: unknown;
    try {
      body = await response.json();
    } catch {
      // Aborted while the answer was still arriving, or not JSON at all.
      return { ok: false, error: timedOut ? 'timeout' : 'bad_response' };
    }
    const readings = parseReadings(body);
    if (!readings) return { ok: false, error: 'bad_response' };
    return { ok: true, readings, rowCount: (body as unknown[]).length, clockOffsetMs };
  } catch {
    // fetch rejects when the request was aborted or the network is not there.
    return { ok: false, error: timedOut ? 'timeout' : 'offline' };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * One board's rows since `since`, newest first. With `afterId` only rows newer
 * than that one. `complete` is false when there were more rows than the app
 * is willing to load.
 */
async function getHistory(
  boardId: string,
  since: number,
  afterId: number | null,
  request: AbortController,
): Promise<{ ok: true; readings: CloudReading[]; complete: boolean } | Failure> {
  const query: Query = {
    board_id: boardId,
    since: new Date(since).toISOString(),
    ...(afterId !== null && { after_id: afterId }),
    max_rows: PAGE_ROWS,
  };

  const readings: CloudReading[] = [];
  // Each page continues below the oldest row of the page before. Row ids grow
  // with time, so no row is skipped or repeated when a board adds one in between.
  let beforeId: number | null = null;

  for (let page = 0; page < MAX_PAGES; page++) {
    const rows: Rows = await getRows(
      beforeId === null ? query : { ...query, before_id: beforeId },
      request,
    );
    if (!rows.ok) return rows;

    readings.push(...rows.readings);
    if (rows.rowCount < PAGE_ROWS || rows.readings.length === 0) {
      return { ok: true, readings, complete: true };
    }
    beforeId = Math.min(...rows.readings.map((reading) => reading.id));
  }
  return { ok: true, readings, complete: false };
}

/**
 * Loads what the dashboard shows. `known` is what the last load returned: when
 * it is about the same board, only the rows that came after it are asked for,
 * which is one small request a minute instead of a day of rows. `now` is the
 * backend's time as far as it is known.
 */
export async function loadDashboardData(
  boardId: string,
  known: DashboardData | null,
  now: number,
  request: AbortController,
): Promise<DashboardResult> {
  const newest = await getRows({ board_id: boardId, max_rows: 1 }, request);
  if (!newest.ok) return newest;

  const { clockOffsetMs } = newest;
  const latest = newest.readings[0] ?? null;
  if (!latest) return { ok: true, latest: null, readings: [], clockOffsetMs };

  const since = now - HISTORY_MS;
  const kept =
    known?.latest?.deviceId === boardId
      ? known.readings.filter((reading) => reading.recordedAt >= since)
      : [];
  // Nothing new since the last load.
  if (kept.length > 0 && kept[0].id === latest.id) {
    return { ok: true, latest, readings: kept, clockOffsetMs };
  }

  const added = await getHistory(boardId, since, kept[0]?.id ?? null, request);
  if (!added.ok) return added;

  // If there was more than could be loaded, older rows are missing between the
  // new ones and the kept ones. Then show the new ones alone, not a line with a hole.
  const readings = added.complete ? [...added.readings, ...kept] : added.readings;
  return { ok: true, latest, readings, clockOffsetMs };
}
