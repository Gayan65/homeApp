import { Ionicons } from '@expo/vector-icons';
import { KeyboardAvoidingView, Platform, StyleSheet, View } from 'react-native';

import { Button } from '../components/Button';
import { ScreenLayout } from '../components/ScreenLayout';
import { StatusPill } from '../components/StatusPill';
import { Text } from '../components/Text';
import { TextField } from '../components/TextField';
import { useTranslation } from '../i18n';
import { getColor } from '../theme/colors';
import { spacing } from '../theme/spacing';

/**
 * WifiCredentialsScreen: asks for the Wi-Fi network and password the ESP32
 * should join, after it is connected over Bluetooth.

 */

export type WifiCredentialsScreenProps = {
  /** Name of the connected ESP32, shown in the status pill. */
  deviceName: string;
  ssid: string;
  password: string;
  onSsidChange: (value: string) => void;
  onPasswordChange: (value: string) => void;
  onSend?: () => void;
  /** False shows a red "Bluetooth disconnected" pill and blocks Send. */
  connected: boolean;
  /** Whether the entered values are valid to send. */
  canSend: boolean;
  ssidError?: string;
  passwordError?: string;
  /** Shows a spinner on Send and blocks it while credentials are being sent. */
  sending?: boolean;
  onBack?: () => void;
  testID?: string;
};

export function WifiCredentialsScreen({
  deviceName,
  ssid,
  password,
  onSsidChange,
  onPasswordChange,
  onSend,
  connected,
  canSend,
  ssidError,
  passwordError,
  sending = false,
  onBack,
  testID,
}: WifiCredentialsScreenProps) {
  const { t } = useTranslation();

  const sendEnabled = connected && canSend && !sending;

  return (
    <KeyboardAvoidingView
      style={styles.flex}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScreenLayout
        testID={testID}
        title={t('wifi.title')}
        subtitle={t('wifi.subtitle')}
        onBack={onBack}
        scrollable
        footer={
          <>
            <Button
              label={t('wifi.send')}
              disabled={!sendEnabled}
              loading={sending}
              onPress={onSend}
            />
            <Text variant="caption" color="textMuted" align="center">
              {t('wifi.secure')}
            </Text>
          </>
        }
      >
        <View style={styles.content}>
          {connected ? (
            <StatusPill label={t('wifi.connected', { name: deviceName })} tone="success" />
          ) : (
            <StatusPill label={t('wifi.disconnected')} tone="danger" />
          )}

          <View style={styles.form}>
            <TextField
              label={t('wifi.ssid')}
              placeholder={t('wifi.ssidPlaceholder')}
              value={ssid}
              onChangeText={onSsidChange}
              error={ssidError}
              autoCapitalize="none"
              autoCorrect={false}
              returnKeyType="next"
              testID="wifi-ssid"
            />
            <TextField
              label={t('wifi.password')}
              placeholder={t('wifi.passwordPlaceholder')}
              value={password}
              onChangeText={onPasswordChange}
              error={passwordError}
              secureTextEntry
              autoCapitalize="none"
              autoCorrect={false}
              textContentType="password"
              returnKeyType="done"
              onSubmitEditing={sendEnabled ? onSend : undefined}
              testID="wifi-password"
            />
          </View>

          <View style={styles.note}>
            <Ionicons name="wifi-outline" size={18} color={getColor('accent')} />
            <Text variant="caption" color="textMuted" style={styles.noteText}>
              {t('wifi.note')}
            </Text>
          </View>
        </View>
      </ScreenLayout>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  content: {
    gap: spacing.lg,
  },
  form: {
    gap: spacing.lg,
  },
  note: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  noteText: {
    flex: 1,
  },
});
