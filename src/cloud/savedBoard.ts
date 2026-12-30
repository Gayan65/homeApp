import * as SecureStore from 'expo-secure-store';

import { useDeviceStore, type SavedBoard } from '../store/deviceStore';

/**
 * Remembers the board this phone was set up with: one phone, one board. The ID
 * is what lets the app read the board's readings, so it is kept in the phone's
 * secure storage and is never shown or logged.
 */

const STORAGE_KEY = 'board.v1';

let loading: Promise<void> | null = null;

function parseBoard(text: string | null): SavedBoard | null {
  if (!text) return null;
  try {
    const { id, name } = JSON.parse(text) as { id?: unknown; name?: unknown };
    return typeof id === 'string' && id && typeof name === 'string' ? { id, name } : null;
  } catch {
    return null;
  }
}

async function readBoard(): Promise<void> {
  // Storage that cannot be read counts as no board: setting it up again repairs it.
  const text = await SecureStore.getItemAsync(STORAGE_KEY).catch(() => null);
  const board = parseBoard(text);
  if (board && !useDeviceStore.getState().board) useDeviceStore.getState().setBoard(board);
}

/** Puts the saved board in the store. Reads the storage once per launch. */
export function loadBoard(): Promise<void> {
  loading ??= readBoard();
  return loading;
}

/** Saves the board that was just set up, in place of the one before. Rejects if it cannot be stored. */
export async function saveBoard(board: SavedBoard): Promise<void> {
  await SecureStore.setItemAsync(STORAGE_KEY, JSON.stringify(board));
  useDeviceStore.getState().setBoard(board);
}
