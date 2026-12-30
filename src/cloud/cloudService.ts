import { useDeviceStore } from '../store/deviceStore';
import { EXPECT_BOARD_MS, boardState } from './presence';
import { loadDashboardData } from './readingsApi';
import { loadBoard } from './savedBoard';

/**
 * Keeps the readings in the store up to date while the start screen or the
 * dashboard is in front. Like the BLE service it holds module-level state and
 * writes results to the store.
 *
 * One load runs at a time. Every watch, stop and load bumps `session`; a load
 * checks it after every `await` and drops its result when something newer
 * has started since. That is what makes it safe to leave a screen, come back,
 * or refresh while a request is still on its way.
 */

/** The boards upload once a minute, so asking more often shows nothing new. */
const POLL_INTERVAL_MS = 60000;
/** While waiting for the first reading of a board that was just set up. */
const EXPECTING_POLL_INTERVAL_MS = 5000;

let session = 0;
/** Counts calls of `watchReadings`, so only the newest watcher can stop the watching. */
let watcher = 0;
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

  useDeviceStore.getState().setCloud({ loading: true, refreshing: byUser });
  await loadBoard();
  if (mine !== session) return;

  const store = useDeviceStore.getState();
  if (!store.board) {
    // Never set up on this phone: there is nothing to ask for.
    log('no board is set up on this phone');
    store.setCloud({ error: null, loading: false, refreshing: false, checkedAt: Date.now() });
    return;
  }

  // What the last good load returned, so only newer rows are asked for.
  const { latest, readings, loadedAt, clockOffsetMs } = store.cloud;
  const known = loadedAt === null ? null : { latest, readings };

  const result = await loadDashboardData(
    store.board.id,
    known,
    Date.now() + clockOffsetMs,
    request,
  );
  if (mine !== session) return;
  activeRequest = null;

  const now = Date.now();
  if (result.ok) {
    log(`loaded: ${result.readings.length} readings in the last 24 hours`);
    useDeviceStore.getState().setCloud({
      latest: result.latest,
      readings: result.readings,
      error: null,
      loading: false,
      refreshing: false,
      loadedAt: now,
      checkedAt: now,
      clockOffsetMs: result.clockOffsetMs ?? clockOffsetMs,
    });
  } else {
    log(`load failed: ${result.error}`);
    // The readings from the last good load stay, so one failed request does
    // not empty the screen.
    useDeviceStore
      .getState()
      .setCloud({ error: result.error, loading: false, refreshing: false, checkedAt: now });
  }

  if (!watching) return;
  const expecting = boardState(useDeviceStore.getState().cloud, now) === 'expected';
  pollTimer = setTimeout(
    () => void load(false),
    expecting ? EXPECTING_POLL_INTERVAL_MS : POLL_INTERVAL_MS,
  );
}

/**
 * Loads now, then again every minute, until the function it returns is
 * called. When a second screen starts watching before the first one has
 * stopped, the first one's stop does nothing, so the order in which two
 * screens swap does not matter.
 */
export function watchReadings(): () => void {
  const mine = ++watcher;
  watching = true;
  // What was known before says nothing about now, until the backend has answered.
  useDeviceStore.getState().setCloud({ checkedAt: null });
  void load(false);

  return () => {
    if (mine !== watcher) return;
    watching = false;
    session++;
    cancelPending();
    useDeviceStore.getState().setCloud({ loading: false, refreshing: false, checkedAt: null });
  };
}

/** Loads now, for the refresh button and pull to refresh. */
export function refreshReadings(): void {
  void load(true);
}

/** Loads now if a screen is watching, for when the phone gets its internet back. */
export function reloadIfWatching(): void {
  if (watching) void load(false);
}

/**
 * Call when a board has just been set up over Bluetooth. Until its first
 * reading reaches the backend, which takes a few seconds, the board counts as
 * connected and the dashboard waits for it.
 */
export function expectBoard(): void {
  useDeviceStore.getState().setCloud({ expectBoardUntil: Date.now() + EXPECT_BOARD_MS });
}
