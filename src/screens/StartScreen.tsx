import { StyleSheet, View } from 'react-native';

import { Button } from '../components/Button';
import { DeviceHero } from '../components/DeviceHero';
import { ScreenLayout } from '../components/ScreenLayout';
import { Text } from '../components/Text';
import { useTranslation } from '../i18n';
import { spacing } from '../theme/spacing';

/**
 * StartScreen
 */

export type StartScreenProps = {
  onStart: () => void;
  /** Opens the readings stored in the backend. */
  onOpenDashboard: () => void;
  testID?: string;
};

export function StartScreen({ onStart, onOpenDashboard, testID }: StartScreenProps) {
  const { t } = useTranslation();

  return (
    <ScreenLayout
      testID={testID}
      footer={
        <>
          <Button label={t('start.action')} onPress={onStart} />
          <Button label={t('start.dashboard')} variant="secondary" onPress={onOpenDashboard} />
          <Text variant="caption" color="textMuted" align="center">
            {t('start.hint')}
          </Text>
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
