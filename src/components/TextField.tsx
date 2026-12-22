import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Pressable, StyleSheet, TextInput, View, type TextInputProps } from 'react-native';

import { useTranslation } from '../i18n';
import { colors, getColor } from '../theme/colors';
import { spacing } from '../theme/spacing';
import { typography } from '../theme/typography';
import { Text } from './Text';

/**
 * TextField:
 */

const FIELD_HEIGHT = 56;
const FIELD_RADIUS = 14;
const EYE_ICON_SIZE = 20;

export type TextFieldProps = Omit<TextInputProps, 'style'> & {
  label: string;
  /** Shown under the field in red, and turns the border red. */
  error?: string;
  testID?: string;
};

export function TextField({
  label,
  error,
  secureTextEntry = false,
  onFocus,
  onBlur,
  testID,
  ...inputProps
}: TextFieldProps) {
  const { t } = useTranslation();
  const [focused, setFocused] = useState(false);
  const [hidden, setHidden] = useState(secureTextEntry);

  return (
    <View style={styles.container}>
      <Text variant="label" color="textMuted">
        {label}
      </Text>

      <View
        style={[styles.field, focused && styles.fieldFocused, error ? styles.fieldError : null]}
      >
        <TextInput
          {...inputProps}
          testID={testID}
          accessibilityLabel={label}
          accessibilityHint={error}
          placeholderTextColor={getColor('textMuted')}
          secureTextEntry={secureTextEntry && hidden}
          onFocus={(event) => {
            setFocused(true);
            onFocus?.(event);
          }}
          onBlur={(event) => {
            setFocused(false);
            onBlur?.(event);
          }}
          maxFontSizeMultiplier={1.4}
          style={styles.input}
        />

        {secureTextEntry && (
          <Pressable
            onPress={() => setHidden((value) => !value)}
            accessibilityRole="button"
            accessibilityLabel={hidden ? t('field.showPassword') : t('field.hidePassword')}
            hitSlop={spacing.xs}
          >
            <Ionicons
              name={hidden ? 'eye-outline' : 'eye-off-outline'}
              size={EYE_ICON_SIZE}
              color={getColor('textMuted')}
            />
          </Pressable>
        )}
      </View>

      {error && (
        <Text variant="caption" color="danger" accessibilityLiveRegion="polite">
          {error}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: spacing.xs,
    width: '100%',
  },
  field: {
    height: FIELD_HEIGHT,
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    borderRadius: FIELD_RADIUS,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    overflow: 'hidden',
  },
  fieldFocused: {
    borderColor: colors.accent,
  },
  fieldError: {
    borderColor: colors.danger,
  },
  input: {
    flex: 1,
    height: '100%',
    fontFamily: typography.body.fontFamily,
    fontSize: typography.body.fontSize,
    lineHeight: typography.body.lineHeight,
    color: getColor('text'),
    padding: 0,
  },
});
