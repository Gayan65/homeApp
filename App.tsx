import { useFonts } from 'expo-font';
import { StatusBar } from 'expo-status-bar';

import { StartScreen } from './src/screens/StartScreen';
import { fontAssets } from './src/theme/typography';

export default function App() {
  const [fontsLoaded] = useFonts(fontAssets);

  // Hold the first render until Inter is ready, so text never flashes in the system font.
  if (!fontsLoaded) return null;

  return (
    <>
      <StatusBar style="light" />
      <StartScreen onStart={() => {}} />
    </>
  );
}
