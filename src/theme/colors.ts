/**
 * Color design tokens.
 */

export type HexColor = `#${string}`;

export const colors = {
  bg: '#0B1220',
  surface: '#131C2E',
  surface2: '#1A2540',
  border: '#253352',

  text: '#F1F5F9',
  textMuted: '#94A3B8',

  accent: '#3B82F6',
  accentSoft: '#1B3463',
  onAccent: '#FFFFFF',

  temp: '#FB923C',
  tempSoft: '#3A2414',

  humidity: '#22D3EE',
  humiditySoft: '#0E3440',

  success: '#34D399',
  successSoft: '#0F3A2E',

  danger: '#F87171',
  dangerSoft: '#3A1A1E',
} as const satisfies Record<string, HexColor>;

export type ColorToken = keyof typeof colors;

export function getColor(token: ColorToken): HexColor {
  return colors[token];
}
