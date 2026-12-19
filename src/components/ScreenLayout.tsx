import type { ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { colors, getColor } from '../theme/colors';
import { spacing } from '../theme/spacing';
import { Text } from './Text';

/**
 * ScreenLayout: the shared frame for every app screen.
 *
 * Structure (top to bottom):
 *   1. Back button (optional, 40px tap target)
 *   2. Header: title and optional subtitle
 *   3. Content: the screen body, optionally scrollable
 *   4. Footer (optional): pinned actions such as buttons
 *
 * The status bar and home indicator are handled by the safe area.
 */

export type ScreenLayoutProps = {
  title?: string;
  subtitle?: string;
  onBack?: () => void;
  footer?: ReactNode;
  scrollable?: boolean;
  children?: ReactNode;
  testID?: string;
};

/**
 * Constants for the back button and chevron.
 * Can be adjusted or replaced with components - todo
 */
const BACK_BUTTON_SIZE = 40;
const CHEVRON_SIZE = 10;
const CHEVRON_STROKE = 2;

function BackButton({ onPress }: { onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel="Go back"
      hitSlop={spacing.xs}
      style={({ pressed }) => [styles.backButton, pressed && styles.pressed]}
    >
      <View style={styles.chevron} />
    </Pressable>
  );
}

export function ScreenLayout({
  title,
  subtitle,
  onBack,
  footer,
  scrollable = false,
  children,
  testID,
}: ScreenLayoutProps) {
  const hasHeader = Boolean(title || subtitle);

  const body = scrollable ? (
    <ScrollView
      style={styles.content}
      contentContainerStyle={styles.scrollContent}
      showsVerticalScrollIndicator={false}
    >
      {children}
    </ScrollView>
  ) : (
    <View style={styles.content}>{children}</View>
  );

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']} testID={testID}>
      <View style={styles.page}>
        {onBack && <BackButton onPress={onBack} />}

        {hasHeader && (
          <View style={styles.header}>
            {title && (
              <Text variant="title" accessibilityRole="header">
                {title}
              </Text>
            )}
            {subtitle && (
              <Text variant="body" color="textMuted">
                {subtitle}
              </Text>
            )}
          </View>
        )}

        {body}
      </View>

      {footer && <View style={styles.footer}>{footer}</View>}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  page: {
    flex: 1,
    paddingHorizontal: spacing.xl,
  },
  backButton: {
    width: BACK_BUTTON_SIZE,
    height: BACK_BUTTON_SIZE,
    marginTop: spacing.xs,
    marginBottom: spacing.lg,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: BACK_BUTTON_SIZE / 2,
  },
  chevron: {
    width: CHEVRON_SIZE,
    height: CHEVRON_SIZE,
    marginLeft: spacing.xxs,
    borderLeftWidth: CHEVRON_STROKE,
    borderBottomWidth: CHEVRON_STROKE,
    borderColor: getColor('text'),
    transform: [{ rotate: '45deg' }],
  },
  header: {
    gap: spacing.xs,
    marginBottom: spacing.lg,
  },
  content: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
  },
  footer: {
    paddingHorizontal: spacing.xl,
    paddingBottom: spacing.md,
    paddingTop: spacing.md,
    gap: spacing.sm,
  },
  pressed: {
    opacity: 0.7,
  },
});
