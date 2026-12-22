import { Ionicons } from '@expo/vector-icons';
import { StyleSheet, View } from 'react-native';
import Svg, { Circle, G } from 'react-native-svg';

import { colors, getColor } from '../theme/colors';

/**
 * WifiProgressHero: the large progress ring with a Wi-Fi icon in the centre,
 * used on the "Sending Credentials" screen (frame 3:73 in Figma).
 *
 * Geometry is from Figma: a 160px ring with the icon in a 52px box at the
 * centre. The ring starts at 12 o'clock and fills clockwise. Colours are
 * inferred from the theme tokens.
 */

export const WIFI_HERO_SIZE = 160;
const STROKE_WIDTH = 8;
const ICON_RATIO = 52 / WIFI_HERO_SIZE;

export type WifiHeroTone = 'accent' | 'success' | 'danger';

export type WifiProgressHeroProps = {
  /** Progress from 0 to 1. Values outside that range are clamped. */
  progress: number;
  /** Colour of the arc: accent while working, success when done, danger on failure. */
  tone?: WifiHeroTone;
  /** Width and height in points. Default 160, the Figma size. */
  size?: number;
  testID?: string;
};

export function WifiProgressHero({
  progress,
  tone = 'accent',
  size = WIFI_HERO_SIZE,
  testID,
}: WifiProgressHeroProps) {
  const clamped = Number.isFinite(progress) ? Math.min(1, Math.max(0, progress)) : 0;
  const percent = Math.round(clamped * 100);

  const center = size / 2;
  const radius = center - STROKE_WIDTH / 2;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - clamped);

  return (
    <View
      style={[styles.box, { width: size, height: size }]}
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel="Sending Wi-Fi credentials"
      accessibilityValue={{ min: 0, max: 100, now: percent }}
      testID={testID}
    >
      <Svg width={size} height={size} pointerEvents="none">
        {/* Background ring, full circle. */}
        <Circle
          cx={center}
          cy={center}
          r={radius}
          stroke={colors.border}
          strokeWidth={STROKE_WIDTH}
          fill={colors.surface}
        />
        {/* Progress arc, starting at 12 o'clock. */}
        <G rotation={-90} origin={`${center}, ${center}`}>
          <Circle
            cx={center}
            cy={center}
            r={radius}
            stroke={getColor(tone)}
            strokeWidth={STROKE_WIDTH}
            strokeLinecap="round"
            strokeDasharray={`${circumference} ${circumference}`}
            strokeDashoffset={dashOffset}
            fill="none"
          />
        </G>
      </Svg>

      <View style={styles.icon}>
        <Ionicons
          name="wifi-outline"
          size={Math.round(size * ICON_RATIO)}
          color={getColor('text')}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    alignSelf: 'center',
    alignItems: 'center',
    justifyContent: 'center',
  },
  icon: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
