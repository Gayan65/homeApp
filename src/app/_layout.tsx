import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';

import { colors } from '../theme/colors';
import { fontAssets } from '../theme/typography';

/**
 * Root layout: loads the Inter font, then mounts the stack. Every file in
 * src/app is a route, so only route files belong here.
 */
export default function RootLayout() {
  const [fontsLoaded] = useFonts(fontAssets);

  // Hold the first render until Inter is ready, so text never flashes in the system font.
  if (!fontsLoaded) return null;

  return (
    <>
      <StatusBar style="light" />
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: colors.bg },
        }}
      />
    </>
  );
}
