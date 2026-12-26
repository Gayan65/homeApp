import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';

import { NoticeContext } from '../components/NoticeContext';
import { useTranslation } from '../i18n';
import { useNetworkWatch } from '../network/useNetworkWatch';
import { useDeviceStore } from '../store/deviceStore';
import { colors } from '../theme/colors';
import { fontAssets } from '../theme/typography';

/**
 * Root layout: loads the Inter font, then mounts the stack. Every file in
 * src/app is a route, so only route files belong here.
 *
 * It also watches the phone's internet connection and warns on every screen
 * while there is none.
 */
export default function RootLayout() {
  const [fontsLoaded] = useFonts(fontAssets);
  const { t } = useTranslation();
  useNetworkWatch();
  const offline = useDeviceStore((s) => s.offline);

  // Hold the first render until Inter is ready, so text never flashes in the system font.
  if (!fontsLoaded) return null;

  return (
    <NoticeContext.Provider value={offline ? t('network.offline') : undefined}>
      <StatusBar style="light" />
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: colors.bg },
        }}
      />
    </NoticeContext.Provider>
  );
}
