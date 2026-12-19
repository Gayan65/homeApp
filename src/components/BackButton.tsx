import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { getColor } from '../theme/colors';
import { spacing } from '../theme/spacing';

/**
 * BackButton:
 */

export const BACK_BUTTON_SIZE = 40;
const CHEVRON_SIZE = 10;
const CHEVRON_STROKE = 2;

export type BackButtonProps = {
  onPress: () => void;
  /** Accessible name read by screen readers. */
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
  testID?: string;
};

export function BackButton({
  onPress,
  accessibilityLabel = 'Go back',
  style,
  testID,
}: BackButtonProps) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      hitSlop={spacing.xs}
      testID={testID}
      style={({ pressed }) => [styles.button, pressed && styles.pressed, style]}
    >
      <View style={styles.chevron} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    width: BACK_BUTTON_SIZE,
    height: BACK_BUTTON_SIZE,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: BACK_BUTTON_SIZE / 2,
  },
  chevron: {
    width: CHEVRON_SIZE,
    height: CHEVRON_SIZE,
    marginLeft: spacing.xxs,
    borderLeftWidth: CHEVRON_STROKE,
    borderBottomWidth: CHEVRON_STROKE,
    borderColor: getColor('text'),
    transform: [{ rotate: '45deg' }],
  },
  pressed: {
    opacity: 0.7,
  },
});
