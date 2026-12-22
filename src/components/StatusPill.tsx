import { StyleSheet, View } from 'react-native';

import { colors, getColor, type ColorToken } from '../theme/colors';
import { spacing } from '../theme/spacing';
import { Text } from './Text';

/**
 * StatusPill: a dot and a short text for a state. Two looks: 'outline' is the
 * neutral pill used in lists and for messages, 'soft' is filled with the dark
 * step of its tone and reads as a badge, such as "Online".
 */

export type StatusPillTone = 'accent' | 'success' | 'danger' | 'muted';

export type StatusPillAppearance = 'outline' | 'soft';

export type StatusPillProps = {
  label: string;
  tone?: StatusPillTone;
  appearance?: StatusPillAppearance;
  testID?: string;
};

const TONE_COLOR: Record<StatusPillTone, ColorToken> = {
  accent: 'accent',
  success: 'success',
  danger: 'danger',
  muted: 'textMuted',
};

const TONE_SOFT: Record<StatusPillTone, ColorToken> = {
  accent: 'accentSoft',
  success: 'successSoft',
  danger: 'dangerSoft',
  muted: 'surface2',
};

const DOT_SIZE = 8;

export function StatusPill({
  label,
  tone = 'accent',
  appearance = 'outline',
  testID,
}: StatusPillProps) {
  const soft = appearance === 'soft';
  const softColor = getColor(TONE_SOFT[tone]);

  return (
    <View
      style={[styles.pill, soft && { backgroundColor: softColor, borderColor: softColor }]}
      accessible
      accessibilityRole="text"
      accessibilityLabel={label}
      testID={testID}
    >
      <View style={[styles.dot, { backgroundColor: getColor(TONE_COLOR[tone]) }]} />
      {/* Wraps: an error has to be readable in full on a narrow phone. */}
      <Text
        variant={soft ? 'label' : 'caption'}
        size={soft ? 13 : undefined}
        color={soft ? TONE_COLOR[tone] : 'text'}
        style={styles.label}
      >
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  pill: {
    alignSelf: 'flex-start',
    minHeight: 32,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xxs,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  label: {
    flexShrink: 1,
  },
  dot: {
    width: DOT_SIZE,
    height: DOT_SIZE,
    borderRadius: DOT_SIZE / 2,
  },
});
