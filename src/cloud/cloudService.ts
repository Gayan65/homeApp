import { useDeviceStore } from '../store/deviceStore';
import { loadDashboardData } from './readingsApi';

/**
 * Keeps the dashboard's readings up to date while the dashboard is on screen.
 * Like the BLE service it holds module-level state and writes results to the
 * store.
 *
 * One load runs at a time. Every start, stop and load bumps `session`; a load
 * checks it after its only `await` and drops its result when something newer
 * has started since. That is what makes it safe to leave the screen, come
 * back, or refresh while a request is still on its way.
 */

/** The boards upload once a minute, so asking more often shows nothing new. */
const POLL_INTERVAL_MS = 60000;

let session = 0;
let watching = false;
let pollTimer: ReturnType<typeof setTimeout> | null = null;
let activeRequest: AbortController | null = null;

function log(message: string): void {
  if (__DEV__) console.log(`[cloud] ${message}`);
}

function cancelPending(): void {
  if (pollTimer) clearTimeout(pollTimer);
  pollTimer = null;
  activeRequest?.abort();
  activeRequest = null;
}

async function load(byUser: boolean): Promise<void> {
  const mine = ++session;
  cancelPending();

  const request = new AbortController();
  activeRequest = request;

  const store = useDeviceStore.getState();
  store.setCloud({ loading: true, refreshing: byUser });
  // What the last good load returned, so only newer rows are asked for.
  const { latest, readings, loadedAt } = store.cloud;
  const known = loadedAt === null ? null : { latest, readings };

  const now = Date.now();
  const result = await loadDashboardData(known, now, request);
  if (mine !== session) return;
  activeRequest = null;

  if (result.ok) {
    log(`loaded: ${result.readings.length} readings in the last 24 hours`);
    useDeviceStore.getState().setCloud({
      latest: result.latest,
      readings: result.readings,
      error: null,
      loading: false,
      refreshing: false,
      loadedAt: now,
    });
  } else {
    log(`load failed: ${result.error}`);
    // The readings from the last good load stay, so one failed request does
    // not empty the screen.
    useDeviceStore.getState().setCloud({ error: result.error, loading: false, refreshing: false });
  }

  if (watching) pollTimer = setTimeout(() => void load(false), POLL_INTERVAL_MS);
}

/** Loads now, then again every minute until `stopWatchingReadings`. Safe to call twice. */
export function startWatchingReadings(): void {
  watching = true;
  void load(false);
}

/** Stops loading and cancels a request that is on its way. */
export function stopWatchingReadings(): void {
  watching = false;
  session++;
  cancelPending();
  useDeviceStore.getState().setCloud({ loading: false, refreshing: false });
}

/** Loads now, for the refresh button and pull to refresh. */
export function refreshReadings(): void {
  void load(true);
}
