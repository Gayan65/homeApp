/**
 * What counts as a comfortable room, and the scale of the bars on the
 * dashboard's tiles. Change the numbers here to change both.
 */

export type ComfortLevel = 'low' | 'ok' | 'high';

type Scale = {
  /** The bar is empty at `barMin` and full at `barMax`. */
  barMin: number;
  barMax: number;
  /** Below `okFrom` is 'low', above `okTo` is 'high'. */
  okFrom: number;
  okTo: number;
};

/** Degrees Celsius. */
export const TEMPERATURE_SCALE: Scale = { barMin: 0, barMax: 50, okFrom: 18, okTo: 26 };
/** Percent relative humidity. */
export const HUMIDITY_SCALE: Scale = { barMin: 0, barMax: 100, okFrom: 30, okTo: 60 };

export function comfortLevel(value: number, scale: Scale): ComfortLevel {
  if (value < scale.okFrom) return 'low';
  if (value > scale.okTo) return 'high';
  return 'ok';
}

/** How full the bar is, from 0 to 1. */
export function barFraction(value: number, scale: Scale): number {
  const fraction = (value - scale.barMin) / (scale.barMax - scale.barMin);
  return Math.min(1, Math.max(0, fraction));
}
