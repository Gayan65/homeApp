import { forwardRef, type ComponentRef } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  type PressableProps,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from 'react-native';

import { getColor } from '../theme/colors';

/**
 * Button component
 */

export type ButtonVariant = 'primary' | 'secondary';

export type ButtonProps = Omit<PressableProps, 'children' | 'style'> & {
  label: string;
  variant?: ButtonVariant;
  loading?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
};

type VariantStyle = {
  container: ViewStyle;
  label: TextStyle;
  spinnerColor: string;
};

const VARIANTS: Record<ButtonVariant, VariantStyle> = {
  primary: {
    container: {
      backgroundColor: getColor('accent'),
      borderColor: getColor('accent'),
    },
    label: { color: getColor('onAccent') },
    spinnerColor: getColor('onAccent'),
  },
  secondary: {
    container: {
      backgroundColor: getColor('surface'),
      borderColor: getColor('border'),
    },
    label: { color: getColor('text') },
    spinnerColor: getColor('text'),
  },
};

const MAX_FONT_SIZE_MULTIPLIER = 1.4;

export type ButtonRef = ComponentRef<typeof Pressable>;

export const Button = forwardRef<ButtonRef, ButtonProps>(function Button(
  {
    label,
    variant = 'primary',
    loading = false,
    disabled = false,
    onPress,
    accessibilityLabel,
    style,
    testID,
    ...rest
  },
  ref,
) {
  const isInactive = disabled || loading;
  const variantStyle = VARIANTS[variant];

  return (
    <Pressable
      {...rest}
      ref={ref}
      onPress={onPress}
      disabled={isInactive}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled: isInactive, busy: loading }}
      testID={testID}
      style={({ pressed }) => [
        styles.base,
        variantStyle.container,
        pressed && !isInactive && styles.pressed,
        isInactive && styles.inactive,
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={variantStyle.spinnerColor} />
      ) : (
        <Text
          style={[styles.label, variantStyle.label]}
          numberOfLines={1}
          maxFontSizeMultiplier={MAX_FONT_SIZE_MULTIPLIER}
        >
          {label}
        </Text>
      )}
    </Pressable>
  );
});

const styles = StyleSheet.create({
  base: {
    minHeight: 56,
    width: '100%',
    borderRadius: 16,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  label: {
    fontSize: 17,
    fontWeight: '600',
  },
  pressed: {
    opacity: 0.85,
  },
  inactive: {
    opacity: 0.4,
  },
});
