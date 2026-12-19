import { Ionicons } from '@expo/vector-icons';
import type { ComponentProps } from 'react';
import { StyleSheet, View, type ViewStyle } from 'react-native';

import { colors, getColor } from '../theme/colors';

/**
 * DeviceHero:
 */

const BASE_SIZE = 260;

// Ring and core diameters, from the Figma frame.
const RING_OUTER = 260;
const RING_MIDDLE = 190;
const RING_INNER = 124;
const CORE = 84;
const CORE_ICON = 40;
const BADGE = 52;
const BADGE_ICON = 24;

export type DeviceHeroProps = {
  size?: number;
};

export function DeviceHero({ size = BASE_SIZE }: DeviceHeroProps) {
  const k = size / BASE_SIZE;
  const s = (value: number) => value * k;
  const tempBadge = { top: s(18), left: s(200) };
  const humidityBadge = { top: s(190), left: s(8) };

  return (
    <View
      style={[styles.box, { width: size, height: size }]}
      accessibilityRole="image"
      accessibilityLabel="ESP32 climate sensor"
    >
      <Ring diameter={s(RING_OUTER)} style={styles.ringOuter} />
      <Ring diameter={s(RING_MIDDLE)} style={styles.ringMiddle} />
      <Ring diameter={s(RING_INNER)} style={styles.ringInner} />

      <View style={[styles.core, { width: s(CORE), height: s(CORE), borderRadius: s(CORE) / 2 }]}>
        <Ionicons name="hardware-chip-outline" size={s(CORE_ICON)} color={getColor('onAccent')} />
      </View>

      <Badge
        diameter={s(BADGE)}
        iconSize={s(BADGE_ICON)}
        position={tempBadge}
        icon="thermometer-outline"
        color={getColor('temp')}
        background={getColor('tempSoft')}
      />
      <Badge
        diameter={s(BADGE)}
        iconSize={s(BADGE_ICON)}
        position={humidityBadge}
        icon="water-outline"
        color={getColor('humidity')}
        background={getColor('humiditySoft')}
      />
    </View>
  );
}

type RingProps = { diameter: number; style: ViewStyle };

function Ring({ diameter, style }: RingProps) {
  return (
    <View
      style={[
        styles.ring,
        style,
        { width: diameter, height: diameter, borderRadius: diameter / 2 },
      ]}
    />
  );
}

type BadgeProps = {
  diameter: number;
  iconSize: number;
  position: { top: number; left: number };
  icon: ComponentProps<typeof Ionicons>['name'];
  color: string;
  background: string;
};

function Badge({ diameter, iconSize, position, icon, color, background }: BadgeProps) {
  return (
    <View
      style={[
        styles.badge,
        position,
        {
          width: diameter,
          height: diameter,
          borderRadius: diameter / 2,
          backgroundColor: background,
        },
      ]}
    >
      <Ionicons name={icon} size={iconSize} color={color} />
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    alignSelf: 'center',
    alignItems: 'center',
    justifyContent: 'center',
  },
  ring: {
    position: 'absolute',
    borderWidth: 1,
    alignSelf: 'center',
  },
  ringOuter: {
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  ringMiddle: {
    borderColor: colors.border,
    backgroundColor: colors.surface2,
  },
  ringInner: {
    borderColor: colors.accentSoft,
    backgroundColor: colors.accentSoft,
  },
  core: {
    backgroundColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badge: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
