import { StyleSheet, View } from 'react-native';

import { colors } from '../theme/colors';
import { spacing } from '../theme/spacing';
import { Text } from './Text';
import { TrendChart, type TrendLine } from './TrendChart';

/**
 * HistoryCard: a titled card with one line over time, such as the temperature
 * of the last 24 hours. The title says what the line is, so the card needs no
 * legend.
 */

export type HistoryCardProps = {
  /** What is measured, such as "Temperature". */
  title: string;
  /** The period, shown at the right of the title, such as "Last 24 hours". */
  caption: string;
  line: TrendLine;
  xLabels: string[];
  /** The values at the grid lines, top to bottom, formatted with their unit. */
  yLabels?: string[];
  /** Shown in place of the chart when the line has no data. */
  emptyText: string;
  /** What a screen reader says for the chart. */
  chartDescription: string;
  testID?: string;
};

export function HistoryCard({
  title,
  caption,
  line,
  xLabels,
  yLabels,
  emptyText,
  chartDescription,
  testID,
}: HistoryCardProps) {
  const hasData = line.values.some((value) => value !== null);

  return (
    <View style={styles.card} testID={testID}>
      <View style={styles.head}>
        <Text variant="heading" style={styles.title} numberOfLines={1}>
          {title}
        </Text>
        <Text variant="caption" size={12} color="textMuted">
          {caption}
        </Text>
      </View>

      {hasData ? (
        <TrendChart
          lines={[line]}
          xLabels={xLabels}
          yLabels={yLabels}
          accessibilityLabel={chartDescription}
        />
      ) : (
        <Text variant="caption" color="textMuted" style={styles.empty}>
          {emptyText}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    width: '100%',
    gap: spacing.md,
    padding: spacing.md,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: spacing.xs,
  },
  title: {
    flexShrink: 1,
  },
  empty: {
    paddingVertical: spacing.xl,
    textAlign: 'center',
  },
});
