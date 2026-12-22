import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback } from 'react';

import { connect, disconnect, startScan, stopScan } from '../bluetooth/bleService';
import { ScanBluetoothScreen } from '../screens/ScanBluetoothScreen';
import { useDeviceStore } from '../store/deviceStore';

/**
 * Scan route: "/scan". Scans while it is on screen. Connecting moves on to the
 * Wi-Fi screen.
 *
 * Being on this screen means choosing a device. So every time it comes into
 * view, also when the user returns from the Wi-Fi screen with the system back
 * button or a swipe, any open link is dropped and a fresh scan starts. A board
 * that is still linked does not advertise and would be missing from the list.
 */
export default function ScanRoute() {
  const router = useRouter();

  const devices = useDeviceStore((s) => s.devices);
  const scanning = useDeviceStore((s) => s.scanning);
  const selectedDeviceId = useDeviceStore((s) => s.selectedDeviceId);
  const error = useDeviceStore((s) => s.error);
  const connecting = useDeviceStore((s) => s.connection === 'connecting');
  const selectDevice = useDeviceStore((s) => s.selectDevice);

  useFocusEffect(
    useCallback(() => {
      let focused = true;
      void disconnect().then(() => {
        if (focused) void startScan();
      });

      return () => {
        focused = false;
        stopScan();
        // Leaving in the middle of a connect cancels it. After a successful
        // connect the status is "connected", and the link stays for the Wi-Fi screen.
        if (useDeviceStore.getState().connection === 'connecting') void disconnect();
      };
    }, []),
  );

  const handleConnect = async () => {
    if (!selectedDeviceId || connecting) return;
    // Resolves false if it failed or if leaving this screen cancelled it.
    const connected = await connect(selectedDeviceId);
    if (connected) router.push('/wifi');
  };

  return (
    <ScanBluetoothScreen
      devices={devices}
      scanning={scanning}
      selectedDeviceId={selectedDeviceId}
      connecting={connecting}
      error={error}
      onBack={() => router.back()}
      onSelectDevice={selectDevice}
      onConnect={() => void handleConnect()}
      onScanAgain={() => void startScan()}
    />
  );
}
