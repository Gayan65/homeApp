import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { AppState } from 'react-native';

import { watchReadings } from './cloudService';

/** How often "live" and "3 minutes ago" are worked out again between loads. */
const CLOCK_TICK_MS = 15000;

/**
 * Keeps the readings in the store up to date while the screen that calls this
 * is in front and the app is open. Returns the phone's clock, which ticks so
 * the screen notices when a board falls silent.
 */
export function useBoardWatch(): number {
  const [clock, setClock] = useState(() => Date.now());

  useFocusEffect(
    useCallback(() => {
      let stop = watchReadings();
      // Stop while the app is in the background, and load again on return. The
      // system also reports "active" when nothing changed, which must not
      // start a second load.
      let paused = false;
      const appState = AppState.addEventListener('change', (state) => {
        if (state !== 'active') {
          paused = true;
          stop();
        } else if (paused) {
          paused = false;
          stop = watchReadings();
        }
      });
      const tick = setInterval(() => setClock(Date.now()), CLOCK_TICK_MS);

      return () => {
        appState.remove();
        clearInterval(tick);
        stop();
      };
    }, []),
  );

  return clock;
}
