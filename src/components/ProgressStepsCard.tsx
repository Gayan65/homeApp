import { Ionicons } from '@expo/vector-icons';
import { StyleSheet, View } from 'react-native';

import { colors, getColor, type ColorToken } from '../theme/colors';
import { spacing } from '../theme/spacing';
import { Text } from './Text';

/**
 * ProgressStepsCard: a card listing steps in order, each marked done, in
 * progress, or pending. Used on the "Sending Credentials" screen (frame 3:84).
 *
 * Each row has a 28px status circle, a label, and a status word on the right.
 * Colours are inferred from the theme tokens.
 */

export type StepStatus = 'done' | 'active' | 'failed' | 'pending';

export type ProgressStep = {
  id: string;
  label: string;
  status: StepStatus;
};

export type ProgressStepsCardProps = {
  steps: ProgressStep[];
  /** Words for the status column, passed in so the card stays translatable. */
  statusLabels?: Partial<Record<StepStatus, string>>;
  testID?: string;
};

const STATUS_CIRCLE = 28;
const DOT_SIZE = 10;
const CHECK_SIZE = 16;

export function ProgressStepsCard({ steps, statusLabels = {}, testID }: ProgressStepsCardProps) {
  return (
    <View style={styles.card} testID={testID} accessibilityRole="list">
      {steps.map((step) => (
        <StepRow
          key={step.id}
          label={step.label}
          status={step.status}
          statusLabel={statusLabels[step.status]}
        />
      ))}
    </View>
  );
}

type StepRowProps = {
  label: string;
  status: StepStatus;
  statusLabel?: string;
};

/** Colour of the status word for each status. */
const STATUS_COLOR: Record<StepStatus, ColorToken> = {
  done: 'success',
  active: 'accent',
  failed: 'danger',
  pending: 'textMuted',
};

function StepRow({ label, status, statusLabel }: StepRowProps) {
  return (
    <View
      style={styles.row}
      accessible
      accessibilityRole="text"
      accessibilityLabel={statusLabel ? `${label}, ${statusLabel}` : label}
    >
      <View
        style={[
          styles.circle,
          status === 'done' && styles.circleDone,
          status === 'active' && styles.circleActive,
          status === 'failed' && styles.circleFailed,
          status === 'pending' && styles.circlePending,
        ]}
      >
        {status === 'done' && (
          <Ionicons name="checkmark" size={CHECK_SIZE} color={getColor('success')} />
        )}
        {status === 'active' && <View style={styles.dot} />}
        {status === 'failed' && (
          <Ionicons name="close" size={CHECK_SIZE} color={getColor('danger')} />
        )}
      </View>

      <Text
        variant="body"
        color={status === 'pending' ? 'textMuted' : 'text'}
        style={styles.label}
        numberOfLines={1}
      >
        {label}
      </Text>

      {statusLabel && (
        <Text variant="caption" color={STATUS_COLOR[status]}>
          {statusLabel}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    width: '100%',
    gap: spacing.md,
    padding: spacing.lg,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  circle: {
    width: STATUS_CIRCLE,
    height: STATUS_CIRCLE,
    borderRadius: STATUS_CIRCLE / 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  circleDone: {
    backgroundColor: colors.successSoft,
  },
  circleActive: {
    backgroundColor: colors.accentSoft,
  },
  circleFailed: {
    borderWidth: 1,
    borderColor: colors.danger,
  },
  circlePending: {
    borderWidth: 1,
    borderColor: colors.border,
  },
  dot: {
    width: DOT_SIZE,
    height: DOT_SIZE,
    borderRadius: DOT_SIZE / 2,
    backgroundColor: colors.accent,
  },
  label: {
    flex: 1,
  },
});
