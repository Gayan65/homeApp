import { StyleSheet, View } from 'react-native';

import { Button } from '../components/Button';
import { DeviceHero } from '../components/DeviceHero';
import { ScreenLayout } from '../components/ScreenLayout';
import { Text } from '../components/Text';
import { useTranslation } from '../i18n';
import { spacing } from '../theme/spacing';

/**
 * StartScreen: the first screen. It offers one thing at a time.
 *
 * - 'start': no board is sending readings, so the way forward is to set one up.
 * - 'readings': a board is sending, so the way forward is the dashboard.
 * - 'checking': not known yet which of the two it is. The button waits.
 */

export type StartScreenMode = 'checking' | 'start' | 'readings';

export type StartScreenProps = {
  mode: StartScreenMode;
  /**
   * Something the user has to know before starting, such as that the board
   * has stopped sending readings. Shown above the button.
   */
  problem?: string;
  onStart: () => void;
  /** Opens the readings stored in the backend. */
  onOpenDashboard: () => void;
  testID?: string;
};

export function StartScreen({ mode, problem, onStart, onOpenDashboard, testID }: StartScreenProps) {
  const { t } = useTranslation();

  return (
    <ScreenLayout
      testID={testID}
      footer={
        <>
          {problem && (
            <Text variant="body" color="danger" align="center" accessibilityLiveRegion="polite">
              {problem}
            </Text>
          )}
          {mode === 'readings' ? (
            <Button label={t('start.dashboard')} onPress={onOpenDashboard} />
          ) : (
            <Button label={t('start.action')} onPress={onStart} loading={mode === 'checking'} />
          )}
          {mode === 'start' && (
            <Text variant="caption" color="textMuted" align="center">
              {t('start.hint')}
            </Text>
          )}
        </>
      }
    >
      <View style={styles.center}>
        <DeviceHero />
        <View style={styles.titleBlock}>
          <Text variant="title" align="center">
            {t('start.title')}
          </Text>
          <Text variant="body" color="textMuted" align="center">
            {t('start.subtitle')}
          </Text>
        </View>
      </View>
    </ScreenLayout>
  );
}

const styles = StyleSheet.create({
  center: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  titleBlock: {
    marginTop: spacing.xxl,
    gap: spacing.sm,
    alignItems: 'center',
  },
});
