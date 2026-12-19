import { forwardRef, type ComponentRef } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  type PressableProps,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

import { getColor, type ColorToken } from '../theme/colors';
import { spacing } from '../theme/spacing';
import { Text } from './Text';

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
  labelColor: ColorToken;
  spinnerColor: string;
};

const VARIANTS: Record<ButtonVariant, VariantStyle> = {
  primary: {
    container: {
      backgroundColor: getColor('accent'),
      borderColor: getColor('accent'),
    },
    labelColor: 'onAccent',
    spinnerColor: getColor('onAccent'),
  },
  secondary: {
    container: {
      backgroundColor: getColor('surface'),
      borderColor: getColor('border'),
    },
    labelColor: 'text',
    spinnerColor: getColor('text'),
  },
};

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
        <Text variant="button" color={variantStyle.labelColor} numberOfLines={1} align="center">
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
    paddingHorizontal: spacing.md,
  },
  pressed: {
    opacity: 0.85,
  },
  inactive: {
    opacity: 0.4,
  },
});
