import { Ionicons } from '@expo/vector-icons';
import { StyleSheet, View } from 'react-native';

import { colors, getColor, type ColorToken } from '../theme/colors';
import { spacing } from '../theme/spacing';
import { Text } from './Text';

/**
 * ReadingTile: one measured value on the dashboard, such as the temperature.
 * From top to bottom: icon, label, the value with its unit, a bar that shows
 * where the value sits on its scale, and a word for what the value means.
 *
 * The number is in the text color. The colored icon and bar say which
 * measurement it is, together with the label, so nothing depends on color alone.
 */

export type ReadingTileKind = 'temperature' | 'humidity';

export type ReadingTileProps = {
  kind: ReadingTileKind;
  label: string;
  /** The number, already formatted, such as "24.6". */
  value: string;
  unit: string;
  /** How full the bar is, from 0 to 1. */
  fraction: number;
  /** What the value means, such as "Comfortable". */
  status: string;
  /** False when the value is outside the comfortable range. */
  statusOk: boolean;
  testID?: string;
};

type KindStyle = {
  icon: keyof typeof Ionicons.glyphMap;
  color: ColorToken;
  soft: ColorToken;
};

const KINDS: Record<ReadingTileKind, KindStyle> = {
  temperature: { icon: 'thermometer-outline', color: 'temp', soft: 'tempSoft' },
  humidity: { icon: 'water-outline', color: 'humidity', soft: 'humiditySoft' },
};

const ICON_BOX = 40;
const BAR_HEIGHT = 6;

export function ReadingTile({
  kind,
  label,
  value,
  unit,
  fraction,
  status,
  statusOk,
  testID,
}: ReadingTileProps) {
  const style = KINDS[kind];
  const filled = Number.isFinite(fraction) ? Math.min(1, Math.max(0, fraction)) : 0;

  return (
    <View
      style={styles.tile}
      accessible
      accessibilityLabel={`${label}, ${value} ${unit}, ${status}`}
      testID={testID}
    >
      <View style={[styles.iconBox, { backgroundColor: getColor(style.soft) }]}>
        <Ionicons name={style.icon} size={22} color={getColor(style.color)} />
      </View>

      <Text variant="label" color="textMuted" numberOfLines={1}>
        {label}
      </Text>

      <View style={styles.valueRow}>
        <Text variant="title" numberOfLines={1} adjustsFontSizeToFit style={styles.value}>
          {value}
        </Text>
        <Text variant="label" color="textMuted" style={styles.unit}>
          {unit}
        </Text>
      </View>

      {/* The track is the dark step of the same color as the fill. */}
      <View style={[styles.bar, { backgroundColor: getColor(style.soft) }]}>
        <View
          style={[
            styles.barFill,
            { width: `${filled * 100}%`, backgroundColor: getColor(style.color) },
          ]}
        />
      </View>

      <Text variant="caption" color={statusOk ? 'success' : 'danger'} numberOfLines={1}>
        {status}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  tile: {
    flex: 1,
    gap: spacing.xs,
    padding: spacing.md,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  iconBox: {
    width: ICON_BOX,
    height: ICON_BOX,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.xxs,
  },
  valueRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: spacing.xxs,
  },
  value: {
    flexShrink: 1,
  },
  unit: {
    // Sits on the baseline of the large number.
    marginBottom: 6,
  },
  bar: {
    height: BAR_HEIGHT,
    borderRadius: BAR_HEIGHT / 2,
    overflow: 'hidden',
    marginTop: spacing.xxs,
  },
  barFill: {
    height: BAR_HEIGHT,
    borderRadius: BAR_HEIGHT / 2,
  },
});
