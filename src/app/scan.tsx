import { useEffect } from 'react';
import { useRouter } from 'expo-router';

import { connect, startScan, stopScan } from '../bluetooth/bleService';
import { ScanBluetoothScreen } from '../screens/ScanBluetoothScreen';
import { useDeviceStore } from '../store/deviceStore';

/** Scan route: "/scan". Starts a scan when it opens and stops it when it closes. */
export default function ScanRoute() {
  const router = useRouter();

  const devices = useDeviceStore((s) => s.devices);
  const scanning = useDeviceStore((s) => s.scanning);
  const selectedDeviceId = useDeviceStore((s) => s.selectedDeviceId);
  const error = useDeviceStore((s) => s.error);
  const selectDevice = useDeviceStore((s) => s.selectDevice);

  useEffect(() => {
    void startScan();
    return () => stopScan();
  }, []);

  const handleBack = () => {
    stopScan();
    router.back();
  };

  return (
    <ScanBluetoothScreen
      devices={devices}
      scanning={scanning}
      selectedDeviceId={selectedDeviceId}
      error={error}
      onBack={handleBack}
      onSelectDevice={selectDevice}
      onConnect={() => {
        if (selectedDeviceId) void connect(selectedDeviceId);
      }}
      onScanAgain={() => void startScan()}
    />
  );
}
