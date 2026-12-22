import { useState } from 'react';
import { StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import Svg, { Circle, Line, Path } from 'react-native-svg';

import { colors, getColor, type ColorToken } from '../theme/colors';
import { spacing } from '../theme/spacing';
import { chartShape } from './chartPath';
import { Text } from './Text';

/**
 * TrendChart: lines over time on a quiet grid, with labels along the bottom
 * (the "Last 24 hours" chart on the dashboard).
 *
 * Every line arrives already scaled from 0 (bottom) to 1 (top). `yLabels`
 * names the values at the grid lines, so all lines of one chart must share
 * one scale: two measurements with different units belong in two charts.
 */

export type TrendLine = {
  id: string;
  color: ColorToken;
  /** Left to right, 0 (bottom) to 1 (top), null where there is no data. */
  values: readonly (number | null)[];
};

export type TrendChartProps = {
  lines: TrendLine[];
  /** Spread evenly from the left edge to the right edge. */
  xLabels: string[];
  /**
   * The values at the grid lines, top to bottom, already formatted. There is
   * one grid line for each label. Without it the chart has three unnamed lines.
   */
  yLabels?: string[];
  /** Height of the drawing in points, without the labels. */
  height?: number;
  /** What a screen reader says for the whole chart. */
  accessibilityLabel: string;
  testID?: string;
};

const DEFAULT_GRID_LINES = 3;
const STROKE_WIDTH = 2;
/** Room at the top and bottom edge for the stroke and for half a label. */
const INSET = 8;
const Y_LABEL_LINE_HEIGHT = 14;

export function TrendChart({
  lines,
  xLabels,
  yLabels,
  height = 104,
  accessibilityLabel,
  testID,
}: TrendChartProps) {
  // The drawing fills the width it is given, which is only known after layout.
  const [width, setWidth] = useState(0);
  const onLayout = (event: LayoutChangeEvent) => setWidth(event.nativeEvent.layout.width);

  const gridLines = Math.max(2, yLabels?.length ?? DEFAULT_GRID_LINES);
  const gridYs = Array.from(
    { length: gridLines },
    (_, index) => INSET + (index * (height - 2 * INSET)) / (gridLines - 1),
  );

  return (
    <View
      style={styles.chart}
      accessible
      accessibilityRole="image"
      accessibilityLabel={accessibilityLabel}
      testID={testID}
    >
      {yLabels && (
        // Each label is centred on its grid line.
        <View style={[styles.yLabels, { height }]}>
          {yLabels.map((label, index) => (
            <Text
              key={`${index}-${label}`}
              variant="caption"
              color="textMuted"
              align="right"
              style={styles.yLabel}
            >
              {label}
            </Text>
          ))}
        </View>
      )}

      <View style={styles.plot}>
        <View style={{ height }} onLayout={onLayout}>
          {width > 0 && (
            <Svg width={width} height={height}>
              {gridYs.map((y) => (
                <Line
                  key={y}
                  x1={0}
                  x2={width}
                  y1={y}
                  y2={y}
                  stroke={colors.border}
                  strokeWidth={1}
                />
              ))}

              {lines.map((line) => {
                const shape = chartShape(line.values, width, height, INSET);
                const color = getColor(line.color);
                return [
                  ...shape.paths.map((path, index) => (
                    <Path
                      key={`${line.id}-path-${index}`}
                      d={path}
                      stroke={color}
                      strokeWidth={STROKE_WIDTH}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      fill="none"
                    />
                  )),
                  ...shape.dots.map((dot, index) => (
                    <Circle
                      key={`${line.id}-dot-${index}`}
                      cx={dot.x}
                      cy={dot.y}
                      r={STROKE_WIDTH}
                      fill={color}
                    />
                  )),
                ];
              })}
            </Svg>
          )}
        </View>

        <View style={styles.xLabels}>
          {xLabels.map((label, index) => (
            <Text key={`${index}-${label}`} variant="caption" size={11} color="textMuted">
              {label}
            </Text>
          ))}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  chart: {
    flexDirection: 'row',
    gap: spacing.xs,
  },
  yLabels: {
    justifyContent: 'space-between',
    paddingVertical: INSET - Y_LABEL_LINE_HEIGHT / 2,
  },
  yLabel: {
    fontSize: 11,
    lineHeight: Y_LABEL_LINE_HEIGHT,
  },
  plot: {
    flex: 1,
  },
  xLabels: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: spacing.xs,
  },
});
