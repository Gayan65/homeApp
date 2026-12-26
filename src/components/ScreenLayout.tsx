import { useContext, type ReactElement, type ReactNode } from 'react';
import { ScrollView, StyleSheet, View, type RefreshControlProps } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { colors } from '../theme/colors';
import { spacing } from '../theme/spacing';
import { BackButton } from './BackButton';
import { NoticeContext } from './NoticeContext';
import { StatusPill } from './StatusPill';
import { Text } from './Text';

/**
 * ScreenLayout: the shared frame for every app screen.
 *
 * Structure (top to bottom):
 *   0. The app's warning, when there is one (NoticeContext)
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
  /** Pull to refresh. Only used when `scrollable` is set. */
  refreshControl?: ReactElement<RefreshControlProps>;
  children?: ReactNode;
  testID?: string;
};

export function ScreenLayout({
  title,
  subtitle,
  onBack,
  footer,
  scrollable = false,
  refreshControl,
  children,
  testID,
}: ScreenLayoutProps) {
  const notice = useContext(NoticeContext);
  const hasHeader = Boolean(title || subtitle);

  const body = scrollable ? (
    <ScrollView
      style={styles.content}
      contentContainerStyle={styles.scrollContent}
      showsVerticalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
      refreshControl={refreshControl}
    >
      {children}
    </ScrollView>
  ) : (
    <View style={styles.content}>{children}</View>
  );

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']} testID={testID}>
      <View style={styles.page}>
        {notice && (
          <View style={styles.notice} accessibilityLiveRegion="assertive">
            <StatusPill appearance="soft" tone="danger" label={notice} />
          </View>
        )}

        {onBack && <BackButton onPress={onBack} style={styles.backButton} />}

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
  notice: {
    marginTop: spacing.xs,
    marginBottom: spacing.xs,
  },
  backButton: {
    // Layout placement only; the button itself has no margins.
    marginTop: spacing.xs,
    marginBottom: spacing.lg,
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
});
