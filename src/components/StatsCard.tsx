import { StyleSheet, View } from 'react-native';

import { colors } from '../theme/colors';
import { spacing } from '../theme/spacing';
import { Text } from './Text';

/**
 * StatsCard: a row of small labelled figures, such as min, avg and max.
 */

export type StatsCardItem = {
  label: string;
  /** Already formatted, with its unit. */
  value: string;
};

export type StatsCardProps = {
  items: StatsCardItem[];
  testID?: string;
};

export function StatsCard({ items, testID }: StatsCardProps) {
  return (
    <View style={styles.card} testID={testID}>
      {items.map((item) => (
        <View
          key={item.label}
          style={styles.item}
          accessible
          accessibilityLabel={`${item.label}, ${item.value}`}
        >
          <Text variant="caption" size={11} color="textMuted" style={styles.label}>
            {item.label}
          </Text>
          <Text variant="heading" numberOfLines={1} adjustsFontSizeToFit>
            {item.value}
          </Text>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    width: '100%',
    flexDirection: 'row',
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.xs,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  item: {
    flex: 1,
    alignItems: 'center',
    gap: spacing.xxs,
  },
  label: {
    textTransform: 'uppercase',
    letterSpacing: 1,
  },
});
