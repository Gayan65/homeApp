import * as Network from 'expo-network';
import { useEffect } from 'react';
import { AppState } from 'react-native';

import { reloadIfWatching } from '../cloud/cloudService';
import { useDeviceStore } from '../store/deviceStore';
import { isOffline, type ConnectivityState } from './connectivity';

/**
 * A network that was just joined, or a change from Wi-Fi to mobile data, is
 * reported as unreachable for a moment. Only a loss that lasts this long counts.
 */
const OFFLINE_DELAY_MS = 2500;
/** While offline the state is also asked for, in case the change back is not reported. */
const OFFLINE_RECHECK_MS = 5000;

/**
 * Keeps `offline` in the store up to date: Wi-Fi and mobile data both count,
 * whichever the phone is using. Call once, in the root layout.
 */
export function useNetworkWatch(): void {
  useEffect(() => {
    let stopped = false;
    // Counts the events, so a slow answer to a question does not undo a newer event.
    let events = 0;
    let offlineTimer: ReturnType<typeof setTimeout> | null = null;
    let recheckTimer: ReturnType<typeof setInterval> | null = null;

    const clearTimers = () => {
      if (offlineTimer) clearTimeout(offlineTimer);
      if (recheckTimer) clearInterval(recheckTimer);
      offlineTimer = null;
      recheckTimer = null;
    };

    const setOffline = (offline: boolean) => {
      const store = useDeviceStore.getState();
      if (store.offline === offline) return;
      store.setOffline(offline);
      // Back online: load now, not at the next poll.
      if (!offline) reloadIfWatching();
    };

    const apply = (state: ConnectivityState) => {
      if (stopped) return;
      if (!isOffline(state)) {
        clearTimers();
        setOffline(false);
      } else if (!offlineTimer && !useDeviceStore.getState().offline) {
        offlineTimer = setTimeout(() => {
          offlineTimer = null;
          setOffline(true);
          recheckTimer = setInterval(() => void check(), OFFLINE_RECHECK_MS);
        }, OFFLINE_DELAY_MS);
      }
    };

    const check = async () => {
      const before = events;
      try {
        const state = await Network.getNetworkStateAsync();
        if (before === events) apply(state);
      } catch {
        // Not known. The warning stays as it is.
      }
    };

    const network = Network.addNetworkStateListener((state) => {
      events++;
      apply(state);
    });
    // Changes made while the app was in the background may not have been reported.
    const appState = AppState.addEventListener('change', (state) => {
      if (state === 'active') void check();
    });
    void check();

    return () => {
      stopped = true;
      network.remove();
      appState.remove();
      clearTimers();
    };
  }, []);
}
