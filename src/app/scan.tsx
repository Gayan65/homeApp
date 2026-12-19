import { useRouter } from 'expo-router';

import { ScanBluetoothScreen } from '../screens/ScanBluetoothScreen';

/** Scan route: "/scan". Devices and actions are wired up once the backend exists. */
export default function ScanRoute() {
  const router = useRouter();

  return <ScanBluetoothScreen onBack={() => router.back()} />;
}
