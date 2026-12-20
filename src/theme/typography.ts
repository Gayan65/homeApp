/**
 * Typography tokens
 */

import {
  Inter_400Regular,
  Inter_500Medium,
  Inter_600SemiBold,
  Inter_700Bold,
} from '@expo-google-fonts/inter';
import type { TextStyle } from 'react-native';

export const fontAssets = {
  Inter_400Regular,
  Inter_500Medium,
  Inter_600SemiBold,
  Inter_700Bold,
};

export const fontFamily = {
  regular: 'Inter_400Regular',
  medium: 'Inter_500Medium',
  semiBold: 'Inter_600SemiBold',
  bold: 'Inter_700Bold',
} as const;

/**
 * Variant -> font, size and line height.
 */
export const typography = {
  display: { fontFamily: fontFamily.bold, fontSize: 40, lineHeight: 48 },
  title: { fontFamily: fontFamily.bold, fontSize: 32, lineHeight: 40 },
  heading: { fontFamily: fontFamily.semiBold, fontSize: 16, lineHeight: 20 },
  body: { fontFamily: fontFamily.regular, fontSize: 16, lineHeight: 24 },
  button: { fontFamily: fontFamily.semiBold, fontSize: 17, lineHeight: 22 },
  label: { fontFamily: fontFamily.medium, fontSize: 14, lineHeight: 18 },
  caption: { fontFamily: fontFamily.regular, fontSize: 13, lineHeight: 18 },
} as const satisfies Record<string, TextStyle>;

export type TextVariant = keyof typeof typography;
