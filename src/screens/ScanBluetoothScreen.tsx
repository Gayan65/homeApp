import { StyleSheet, View } from 'react-native';

import { Button } from '../components/Button';
import { DeviceCard } from '../components/DeviceCard';
import { ScreenLayout } from '../components/ScreenLayout';
import { StatusPill } from '../components/StatusPill';
import { Text } from '../components/Text';
import { useTranslation } from '../i18n';
import type { BleErrorCode, Device } from '../store/deviceStore';
import { spacing } from '../theme/spacing';

/**
 * ScanBluetoothScreen
 */

export type ScanBluetoothScreenProps = {
  devices?: Device[];
  /** True while a scan is running. */
  scanning?: boolean;
  /** Id of the device the user has picked. */
  selectedDeviceId?: string | null;
  /** True while connecting to the selected device. */
  connecting?: boolean;
  /** Shown as a pill when a Bluetooth step fails or has to wait. */
  error?: BleErrorCode | null;
  onBack?: () => void;
  onSelectDevice?: (id: string) => void;
  onConnect?: () => void;
  onScanAgain?: () => void;
  testID?: string;
};

export function ScanBluetoothScreen({
  devices = [],
  scanning = false,
  selectedDeviceId = null,
  error = null,
  connecting = false,
  onBack,
  onSelectDevice,
  onConnect,
  onScanAgain,
  testID,
}: ScanBluetoothScreenProps) {
  const { t } = useTranslation();
  const count = devices.length;

  // A selected board can drop out of the list when it stops advertising.
  const selectedDevice = devices.find((d) => d.id === selectedDeviceId) ?? null;

  const statusLabel = connecting
    ? t('scan.status.connecting', { name: selectedDevice?.name ?? 'ESP32' })
    : scanning
      ? t('scan.status.scanning', { count })
      : count === 1
        ? t('scan.status.foundOne')
        : t('scan.status.found', { count });

  // Connecting is allowed while the scan runs: connect() stops the scan, and a
  // board that was heard a moment ago is the easiest one to connect to.
  const canConnect = selectedDevice !== null && !connecting;

  return (
    <ScreenLayout
      testID={testID}
      title={t('scan.title')}
      subtitle={t('scan.subtitle')}
      onBack={onBack}
      scrollable
      footer={
        <>
          <Button
            label={t('scan.connect')}
            disabled={!canConnect}
            loading={connecting}
            onPress={onConnect}
          />
          <Button
            label={t('scan.again')}
            variant="secondary"
            disabled={scanning || connecting}
            onPress={onScanAgain}
          />
        </>
      }
    >
      <View style={styles.section}>
        {error ? (
          <StatusPill
            label={t(`scan.error.${error}`)}
            // A throttled scan resumes by itself; it is a notice, not a failure.
            tone={error === 'scan_throttled' ? 'muted' : 'danger'}
            testID="scan-error"
          />
        ) : (
          <StatusPill label={statusLabel} tone={scanning || connecting ? 'accent' : 'muted'} />
        )}

        <View style={styles.list}>
          <Text variant="caption" color="textMuted" style={styles.sectionLabel}>
            {t('scan.nearby')}
          </Text>

          {devices.map((device) => (
            <DeviceCard
              key={device.id}
              name={device.name}
              detail={
                device.rssi === undefined ? undefined : t('scan.signal', { rssi: device.rssi })
              }
              selected={device.id === selectedDeviceId}
              onPress={onSelectDevice && !connecting ? () => onSelectDevice(device.id) : undefined}
            />
          ))}
        </View>
      </View>
    </ScreenLayout>
  );
}

const styles = StyleSheet.create({
  section: {
    gap: spacing.lg,
  },
  list: {
    gap: spacing.sm,
  },
  sectionLabel: {
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
});
