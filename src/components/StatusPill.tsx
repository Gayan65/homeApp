import { StyleSheet, View } from 'react-native';

import { colors, getColor, type ColorToken } from '../theme/colors';
import { spacing } from '../theme/spacing';
import { Text } from './Text';

/**
 * StatusPill:
 */

export type StatusPillTone = 'accent' | 'success' | 'danger' | 'muted';

export type StatusPillProps = {
  label: string;
  tone?: StatusPillTone;
  testID?: string;
};

const TONE_COLOR: Record<StatusPillTone, ColorToken> = {
  accent: 'accent',
  success: 'success',
  danger: 'danger',
  muted: 'textMuted',
};

const DOT_SIZE = 8;

export function StatusPill({ label, tone = 'accent', testID }: StatusPillProps) {
  return (
    <View
      style={styles.pill}
      accessible
      accessibilityRole="text"
      accessibilityLabel={label}
      testID={testID}
    >
      <View style={[styles.dot, { backgroundColor: getColor(TONE_COLOR[tone]) }]} />
      <Text variant="caption" numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  pill: {
    alignSelf: 'flex-start',
    height: 32,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.md,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  dot: {
    width: DOT_SIZE,
    height: DOT_SIZE,
    borderRadius: DOT_SIZE / 2,
  },
});
