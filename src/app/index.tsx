import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';

import { boardState, type BoardState } from '../cloud/presence';
import { useBoardWatch } from '../cloud/useBoardWatch';
import { useTranslation } from '../i18n';
import { StartScreen, type StartScreenMode } from '../screens/StartScreen';
import { useDeviceStore } from '../store/deviceStore';

/**
 * How long the button may wait for the backend's first answer. Setting a
 * board up needs no internet, so a slow network must not hold Start back.
 */
const CHECK_PATIENCE_MS = 3000;

/** What the screen offers for each state of the board. */
function modeOf(state: BoardState, outOfPatience: boolean): StartScreenMode {
  switch (state) {
    case 'live':
    case 'expected':
      return 'readings';
    case 'checking':
      return outOfPatience ? 'start' : 'checking';
    default:
      return 'start';
  }
}

/**
 * Start route: "/". Offers "Start" until a board is sending readings and
 * "View readings" from then on. A board that has stopped sending, for example
 * after its reset button was held, is reported with the reason and gets
 * "Start" again.
 */
export default function StartRoute() {
  const router = useRouter();
  const { t } = useTranslation();

  const cloud = useDeviceStore((s) => s.cloud);
  const offline = useDeviceStore((s) => s.offline);
  const clock = useBoardWatch();
  // An answer that just arrived is newer than the last tick of the clock.
  const state = boardState(cloud, Math.max(clock, cloud.checkedAt ?? 0), offline);

  const checking = state === 'checking';
  const [outOfPatience, setOutOfPatience] = useState(false);
  useEffect(() => {
    if (!checking) return;
    const timer = setTimeout(() => setOutOfPatience(true), CHECK_PATIENCE_MS);
    return () => clearTimeout(timer);
  }, [checking]);

  const problem =
    state === 'silent'
      ? t('start.silent')
      : // Offline is already said at the top of the screen.
        state === 'unknown' && !offline && cloud.error
        ? t('start.unknown', { reason: t(`dashboard.error.${cloud.error}`) })
        : undefined;

  return (
    <StartScreen
      mode={modeOf(state, outOfPatience)}
      problem={problem}
      onStart={() => router.push('/scan')}
      onOpenDashboard={() => router.push('/dashboard')}
    />
  );
}
