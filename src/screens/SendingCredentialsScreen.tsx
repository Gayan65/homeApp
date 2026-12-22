import { StyleSheet, View } from 'react-native';

import { Button } from '../components/Button';
import {
  ProgressStepsCard,
  type ProgressStep,
  type StepStatus,
} from '../components/ProgressStepsCard';
import { ScreenLayout } from '../components/ScreenLayout';
import { Text } from '../components/Text';
import { WifiProgressHero, type WifiHeroTone } from '../components/WifiProgressHero';
import { useTranslation } from '../i18n';
import { spacing } from '../theme/spacing';

/**
 * SendingCredentialsScreen: shown while the app sends Wi-Fi credentials to
 * the ESP32 and the board joins the network.
 *
 * Presentational: the step, status and progress come in as props. Layout is
 * from the "4 Sending Credentials" frame in Figma: progress ring, title and
 * subtitle, steps card, and the action at the bottom.
 */

export const SENDING_STEPS = ['bluetooth', 'sending', 'joining', 'receiving'] as const;
export type SendingStep = (typeof SENDING_STEPS)[number];

export type SendingStatus = 'in_progress' | 'failed' | 'done';

export type SendingCredentialsScreenProps = {
  /** Name of the connected ESP32. */
  deviceName: string;
  /** Network the board is joining, shown in the "Joining" step. */
  ssid: string;
  /** Step in progress, or the step that failed. */
  currentStep: SendingStep;
  status: SendingStatus;
  /** Overall progress from 0 to 1, shown on the ring. */
  progress: number;
  /** Why it failed, shown under the title when `status` is failed. */
  errorMessage?: string;
  onCancel?: () => void;
  onRetry?: () => void;
  onDone?: () => void;
  testID?: string;
};

const HERO_TONE: Record<SendingStatus, WifiHeroTone> = {
  in_progress: 'accent',
  failed: 'danger',
  done: 'success',
};

function stepStatus(index: number, currentIndex: number, status: SendingStatus): StepStatus {
  if (status === 'done' || index < currentIndex) return 'done';
  if (index > currentIndex) return 'pending';
  return status === 'failed' ? 'failed' : 'active';
}

export function SendingCredentialsScreen({
  deviceName,
  ssid,
  currentStep,
  status,
  progress,
  errorMessage,
  onCancel,
  onRetry,
  onDone,
  testID,
}: SendingCredentialsScreenProps) {
  const { t } = useTranslation();

  const currentIndex = SENDING_STEPS.indexOf(currentStep);

  const labels: Record<SendingStep, string> = {
    bluetooth: t('sending.step.bluetooth'),
    sending: t('sending.step.sending'),
    joining: t('sending.step.joining', { ssid }),
    receiving: t('sending.step.receiving'),
  };

  const steps: ProgressStep[] = SENDING_STEPS.map((id, index) => ({
    id,
    label: labels[id],
    status: stepStatus(index, currentIndex, status),
  }));

  const title =
    status === 'done'
      ? t('sending.doneTitle')
      : status === 'failed'
        ? t('sending.failedTitle')
        : t('sending.title');

  const subtitle =
    status === 'done'
      ? t('sending.doneSubtitle', { name: deviceName, ssid })
      : status === 'failed'
        ? (errorMessage ?? '')
        : t('sending.subtitle', { name: deviceName });

  const footer =
    status === 'done' ? (
      <Button label={t('sending.done')} onPress={onDone} />
    ) : status === 'failed' ? (
      <>
        <Button label={t('sending.retry')} onPress={onRetry} />
        <Button label={t('sending.cancel')} variant="secondary" onPress={onCancel} />
      </>
    ) : (
      <Button label={t('sending.cancel')} variant="secondary" onPress={onCancel} />
    );

  return (
    <ScreenLayout testID={testID} scrollable footer={footer}>
      <View style={styles.content}>
        <WifiProgressHero progress={status === 'done' ? 1 : progress} tone={HERO_TONE[status]} />

        <View style={styles.titleBlock}>
          <Text variant="title" align="center" accessibilityRole="header">
            {title}
          </Text>
          <Text
            variant="body"
            color={status === 'failed' ? 'danger' : 'textMuted'}
            align="center"
            accessibilityLiveRegion="polite"
          >
            {subtitle}
          </Text>
        </View>

        <ProgressStepsCard
          steps={steps}
          statusLabels={{
            done: t('sending.status.done'),
            active: t('sending.status.inProgress'),
            failed: t('sending.status.failed'),
          }}
        />
      </View>
    </ScreenLayout>
  );
}

const styles = StyleSheet.create({
  content: {
    flexGrow: 1,
    justifyContent: 'center',
    gap: spacing.xxl,
    paddingVertical: spacing.lg,
  },
  titleBlock: {
    gap: spacing.sm,
    alignItems: 'center',
  },
});
