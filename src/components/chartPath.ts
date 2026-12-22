/**
 * Geometry for TrendChart: turns a line of values into SVG paths. Plain
 * arithmetic with no React Native imports, so it can be checked with Node.
 */

export type ChartPoint = { x: number; y: number };

export type ChartShape = {
  /** One path for each unbroken stretch of the line. */
  paths: string[];
  /** A stretch of a single point cannot be a path; it is drawn as a dot. */
  dots: ChartPoint[];
};

const round = (value: number): string => String(Math.round(value * 10) / 10);
const at = (point: ChartPoint): string => `${round(point.x)} ${round(point.y)}`;
const middle = (a: ChartPoint, b: ChartPoint): ChartPoint => ({
  x: (a.x + b.x) / 2,
  y: (a.y + b.y) / 2,
});

/**
 * A curve through a stretch of points. It bends at each point towards the
 * next one and never goes above or below the points themselves, so it cannot
 * show a peak that was not measured.
 */
function curve(points: ChartPoint[]): string {
  if (points.length === 2) return `M ${at(points[0])} L ${at(points[1])}`;

  let path = `M ${at(points[0])} L ${at(middle(points[0], points[1]))}`;
  for (let i = 1; i < points.length - 1; i++) {
    path += ` Q ${at(points[i])} ${at(middle(points[i], points[i + 1]))}`;
  }
  return `${path} L ${at(points[points.length - 1])}`;
}

/**
 * `values` run left to right, each from 0 (bottom) to 1 (top) or null where
 * there is no data. The line is not drawn across a null: a board that was off
 * leaves a gap. `inset` keeps the stroke inside the drawing at top and bottom.
 */
export function chartShape(
  values: readonly (number | null)[],
  width: number,
  height: number,
  inset: number,
): ChartShape {
  const shape: ChartShape = { paths: [], dots: [] };
  if (values.length === 0 || width <= 0 || height <= 0) return shape;

  const step = width / values.length;
  const usable = height - 2 * inset;
  let stretch: ChartPoint[] = [];

  const finish = () => {
    if (stretch.length === 1) shape.dots.push(stretch[0]);
    else if (stretch.length > 1) shape.paths.push(curve(stretch));
    stretch = [];
  };

  values.forEach((value, index) => {
    if (value === null || !Number.isFinite(value)) {
      finish();
      return;
    }
    const clamped = Math.min(1, Math.max(0, value));
    stretch.push({ x: (index + 0.5) * step, y: inset + (1 - clamped) * usable });
  });
  finish();

  return shape;
}
