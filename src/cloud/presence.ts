import type { CloudReadings } from '../store/deviceStore';

/**
 * Whether a board is set up and sending, which decides what the start screen
 * offers and what the dashboard says. The phone only remembers which board is
 * its own, so the answer comes from the backend: a board that stores a reading every
 * minute is connected, and one that has stopped is not.
 *
 * A board that was reset with its button looks the same from here as one that
 * lost power or Wi-Fi: its readings stop. The app notices once the newest
 * reading is older than LIVE_WINDOW_MS.
 */

/**
 * A board uploads once a minute, and a failed upload is not repeated, so one
 * miss is a gap of two minutes. After this long without a reading the board
 * counts as silent.
 */
export const LIVE_WINDOW_MS = 3 * 60 * 1000;

/**
 * How long a board that was just set up over Bluetooth counts as connected
 * before its first reading has reached the backend.
 */
export const EXPECT_BOARD_MS = 3 * 60 * 1000;

export type BoardState =
  /** Nothing is known yet: the first answer of the backend is on its way. */
  | 'checking'
  /** No board is set up on this phone, or the backend holds no reading of it. */
  | 'none'
  /** Set up a moment ago in this app; its first reading has not arrived yet. */
  | 'expected'
  /** Sending readings. */
  | 'live'
  /** Has sent readings before, but none lately: off, out of Wi-Fi, or reset. */
  | 'silent'
  /** The backend cannot be asked, so the app cannot tell: the phone is offline, or `cloud.error` says why. */
  | 'unknown';

/**
 * The backend's time. Readings carry the database's clock, so their age is
 * measured against it and a phone with a wrong clock changes nothing.
 */
export function backendTime(cloud: CloudReadings, phoneNow: number): number {
  return phoneNow + cloud.clockOffsetMs;
}

export function boardState(cloud: CloudReadings, phoneNow: number, offline = false): BoardState {
  const { latest } = cloud;
  if (latest && backendTime(cloud, phoneNow) - latest.recordedAt <= LIVE_WINDOW_MS) return 'live';
  if (cloud.expectBoardUntil !== null && phoneNow < cloud.expectBoardUntil) return 'expected';
  // Without internet a board that seems silent may well be sending.
  if (offline) return 'unknown';
  // Old readings say nothing until the backend has been asked again.
  if (cloud.checkedAt === null) return 'checking';
  if (cloud.error) return 'unknown';
  return latest ? 'silent' : 'none';
}
