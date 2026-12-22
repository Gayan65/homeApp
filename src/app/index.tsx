import { useRouter } from 'expo-router';

import { StartScreen } from '../screens/StartScreen';

/** Start route: "/" */
export default function StartRoute() {
  const router = useRouter();

  return (
    <StartScreen
      onStart={() => router.push('/scan')}
      onOpenDashboard={() => router.push('/dashboard')}
    />
  );
}
