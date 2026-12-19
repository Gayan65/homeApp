import { Ionicons } from '@expo/vector-icons';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { colors, getColor } from '../theme/colors';
import { spacing } from '../theme/spacing';
import { Text } from './Text';

/**
 * DeviceCard
 */

export const DEVICE_CARD_HEIGHT = 76;
const ICON_BUBBLE = 40;

export type DeviceCardProps = {
  name: string;
  detail?: string;
  trailing?: ReactNode;
  selected?: boolean;
  onPress?: () => void;
  testID?: string;
};

export function DeviceCard({
  name,
  detail,
  trailing,
  selected = false,
  onPress,
  testID,
}: DeviceCardProps) {
  const content = (
    <>
      <View style={styles.bubble}>
        <Ionicons name="hardware-chip-outline" size={22} color={getColor('accent')} />
      </View>

      <View style={styles.text}>
        <Text variant="heading" numberOfLines={1}>
          {name}
        </Text>
        {detail && (
          <Text variant="caption" color="textMuted" numberOfLines={1}>
            {detail}
          </Text>
        )}
      </View>

      {trailing && <View style={styles.trailing}>{trailing}</View>}
    </>
  );

  const cardStyle = [styles.card, selected && styles.selected];

  if (!onPress) {
    return (
      <View
        style={cardStyle}
        accessible
        accessibilityLabel={detail ? `${name}, ${detail}` : name}
        testID={testID}
      >
        {content}
      </View>
    );
  }

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={detail ? `${name}, ${detail}` : name}
      accessibilityState={{ selected }}
      testID={testID}
      style={({ pressed }) => [cardStyle, pressed && styles.pressed]}
    >
      {content}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    height: DEVICE_CARD_HEIGHT,
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  selected: {
    borderColor: colors.accent,
  },
  pressed: {
    opacity: 0.8,
  },
  bubble: {
    width: ICON_BUBBLE,
    height: ICON_BUBBLE,
    borderRadius: ICON_BUBBLE / 2,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surface2,
  },
  text: {
    flex: 1,
    gap: spacing.xxs,
  },
  trailing: {
    alignItems: 'flex-end',
    justifyContent: 'center',
  },
});
