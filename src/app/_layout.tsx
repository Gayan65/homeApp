import { useFonts } from 'expo-font';
import { DarkTheme, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';

import { NoticeContext } from '../components/NoticeContext';
import { useTranslation } from '../i18n';
import { useNetworkWatch } from '../network/useNetworkWatch';
import { useDeviceStore } from '../store/deviceStore';
import { colors } from '../theme/colors';
import { fontAssets } from '../theme/typography';

// The splash screen (app.json) stays up until there is something to show.
void SplashScreen.preventAutoHideAsync();

/** So that nothing white shows before a screen is drawn, or between two screens. */
const navigationTheme = {
  ...DarkTheme,
  colors: { ...DarkTheme.colors, background: colors.bg },
};

/**
 * Root layout: loads the Inter font, then mounts the stack. Every file in
 * src/app is a route, so only route files belong here.
 *
 * It also watches the phone's internet connection and warns on every screen
 * while there is none.
 */
export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts(fontAssets);
  // A font that fails to load must not leave the app behind the splash screen.
  const ready = fontsLoaded || fontError !== null;
  const { t } = useTranslation();
  useNetworkWatch();
  const offline = useDeviceStore((s) => s.offline);

  useEffect(() => {
    if (ready) SplashScreen.hide();
  }, [ready]);

  // Hold the first render until Inter is ready, so text never flashes in the system font.
  if (!ready) return null;

  return (
    <NoticeContext.Provider value={offline ? t('network.offline') : undefined}>
      <StatusBar style="light" />
      <ThemeProvider value={navigationTheme}>
        <Stack
          screenOptions={{
            headerShown: false,
            contentStyle: { backgroundColor: colors.bg },
          }}
        />
      </ThemeProvider>
    </NoticeContext.Provider>
  );
}
