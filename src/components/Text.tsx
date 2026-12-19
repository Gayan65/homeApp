import {
  StyleSheet,
  Text as NativeText,
  type TextProps as NativeTextProps,
  type TextStyle,
} from 'react-native';

import { getColor, type ColorToken } from '../theme/colors';
import { typography, type TextVariant } from '../theme/typography';

/**
 * Text component
 */

export type TextProps = Omit<NativeTextProps, 'style'> & {
  variant?: TextVariant;
  color?: ColorToken;
  size?: number;
  align?: TextStyle['textAlign'];
  style?: NativeTextProps['style'];
  maxFontSizeMultiplier?: number;
};

const DEFAULT_MAX_FONT_SIZE_MULTIPLIER = 1.4;

export function Text({
  variant = 'body',
  color = 'text',
  size,
  align,
  maxFontSizeMultiplier = DEFAULT_MAX_FONT_SIZE_MULTIPLIER,
  style,
  ...rest
}: TextProps) {
  const preset = typography[variant];
  const sizeOverride =
    size === undefined
      ? undefined
      : {
          fontSize: size,
          lineHeight: Math.round((preset.lineHeight / preset.fontSize) * size),
        };

  return (
    <NativeText
      {...rest}
      maxFontSizeMultiplier={maxFontSizeMultiplier}
      style={[
        styles.base,
        preset,
        sizeOverride,
        { color: getColor(color) },
        align && { textAlign: align },
        style,
      ]}
    />
  );
}

const styles = StyleSheet.create({
  base: {
    includeFontPadding: false,
  },
});
