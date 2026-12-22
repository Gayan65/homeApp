import type { CloudReading } from '../store/deviceStore';

/**
 * The numbers behind the dashboard's two "Last 24 hours" charts and their
 * min / avg / max cards, worked out from one board's readings. Temperature
 * and humidity each get a chart and a scale of their own.
 */

export const HISTORY_MS = 24 * 60 * 60 * 1000;
/** A board uploads once a minute. After this long without a row it counts as offline. */
export const LIVE_WINDOW_MS = 5 * 60 * 1000;
/** Points on the chart: one for every half hour. */
export const HISTORY_POINTS = 48;

/** A line on a chart: one value from 0 (bottom) to 1 (top) per point, null where there is no data. */
export type ChartLine = (number | null)[];

export type Stats = { min: number; avg: number; max: number };

/** The values at the bottom and the top of a chart. */
export type Scale = { bottom: number; top: number };

/** One measurement over the period, for a chart of its own. */
export type Series = {
  line: ChartLine;
  /** Null without readings. */
  scale: Scale | null;
  /** Over all readings of the period, or null without readings. */
  stats: Stats | null;
};

export type History = {
  /** Epoch milliseconds of the left and right edge of the charts. */
  start: number;
  end: number;
  temperature: Series;
  humidity: Series;
};

type ScaleRule = {
  /** The bottom and the top of a chart are multiples of this. */
  step: number;
  /** The scale never goes outside these, such as 0 to 100 percent. */
  min?: number;
  max?: number;
};

const TEMPERATURE_RULE: ScaleRule = { step: 1 };
const HUMIDITY_RULE: ScaleRule = { step: 5, min: 0, max: 100 };

/**
 * A scale with round numbers that holds `low` to `high`. It spans an even
 * number of steps, and at least two, so the middle line of the chart is a
 * round number too and a room that hardly changes does not look like a storm.
 */
export function roundScale(low: number, high: number, rule: ScaleRule): Scale {
  const { step } = rule;
  let bottom = Math.floor(low / step) * step;
  let top = Math.ceil(high / step) * step;

  let steps = Math.round((top - bottom) / step);
  while (steps < 2 || steps % 2 === 1) {
    // Add the room on the side where the values come closest to the edge.
    if (top - high <= low - bottom) top += step;
    else bottom -= step;
    steps++;
  }

  if (rule.max !== undefined && top > rule.max) {
    bottom -= top - rule.max;
    top = rule.max;
  }
  if (rule.min !== undefined && bottom < rule.min) {
    top += rule.min - bottom;
    bottom = rule.min;
  }
  return { bottom, top };
}

function statsOf(values: number[]): Stats | null {
  if (values.length === 0) return null;
  let min = values[0];
  let max = values[0];
  let sum = 0;
  for (const value of values) {
    if (value < min) min = value;
    if (value > max) max = value;
    sum += value;
  }
  return { min, avg: sum / values.length, max };
}

function seriesOf(
  readings: readonly CloudReading[],
  start: number,
  end: number,
  pick: (reading: CloudReading) => number,
  rule: ScaleRule,
): Series {
  // The line is drawn through the average of each half hour.
  const sums = new Array<number>(HISTORY_POINTS).fill(0);
  const counts = new Array<number>(HISTORY_POINTS).fill(0);
  const slice = (end - start) / HISTORY_POINTS;
  for (const reading of readings) {
    const index = Math.min(HISTORY_POINTS - 1, Math.floor((reading.recordedAt - start) / slice));
    sums[index] += pick(reading);
    counts[index] += 1;
  }
  const points = sums.map((sum, index) => (counts[index] > 0 ? sum / counts[index] : null));

  const known = points.filter((value): value is number => value !== null);
  if (known.length === 0) {
    return { line: points.map(() => null), scale: null, stats: null };
  }

  const scale = roundScale(Math.min(...known), Math.max(...known), rule);
  const span = scale.top - scale.bottom;
  return {
    line: points.map((value) => (value === null ? null : (value - scale.bottom) / span)),
    scale,
    stats: statsOf(readings.map(pick)),
  };
}

/** The 24 hours that end at `end`. */
export function buildHistory(readings: readonly CloudReading[], end: number): History {
  const start = end - HISTORY_MS;
  const inPeriod = readings.filter((r) => r.recordedAt >= start && r.recordedAt <= end);

  return {
    start,
    end,
    temperature: seriesOf(inPeriod, start, end, (r) => r.temperatureC, TEMPERATURE_RULE),
    humidity: seriesOf(inPeriod, start, end, (r) => r.humidity, HUMIDITY_RULE),
  };
}

/** Time since a reading. Never negative, also when the phone's clock is behind. */
export function ageOf(reading: CloudReading, now: number): number {
  return Math.max(0, now - reading.recordedAt);
}
