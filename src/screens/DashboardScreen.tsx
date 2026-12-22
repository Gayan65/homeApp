import { ActivityIndicator, RefreshControl, StyleSheet, View } from 'react-native';

import { Button } from '../components/Button';
import { HistoryCard } from '../components/HistoryCard';
import { ReadingTile } from '../components/ReadingTile';
import { ScreenLayout } from '../components/ScreenLayout';
import { StatsCard } from '../components/StatsCard';
import { StatusPill } from '../components/StatusPill';
import { Text } from '../components/Text';
import { useTranslation } from '../i18n';
import { colors } from '../theme/colors';
import { spacing } from '../theme/spacing';

/**
 * DashboardScreen: one board's latest temperature and humidity, and for each
 * of the two a chart of the last 24 hours with the lowest, average and
 * highest value. Layout is from the "5 Dashboard" frame in Figma, except that
 * the frame's one chart with two lines is two charts here: the two
 * measurements have different units, and each chart has its own scale.
 *
 * Presentational: everything comes in as props, with the numbers already
 * formatted. The texts that need translating are chosen here.
 */

export type DashboardStatus =
  /** First load, nothing to show yet. */
  | 'loading'
  /** Loaded, and no board has stored a reading. */
  | 'empty'
  /** Could not load, and there is nothing from before to show. */
  | 'failed'
  | 'ready';

export type DashboardLevel = 'low' | 'ok' | 'high';

export type DashboardValue = {
  /** Formatted number without its unit, such as "24.6". */
  value: string;
  /** How full the bar is, from 0 to 1. */
  fraction: number;
  /** Below, inside or above the comfortable range. */
  level: DashboardLevel;
};

/** One measurement over the last 24 hours. */
export type DashboardHistory = {
  /** Left to right, each value from 0 (bottom) to 1 (top), or null without data. */
  line: readonly (number | null)[];
  /** The values at the top, middle and bottom of the chart, formatted without unit. */
  scale?: string[];
  /** Lowest, average and highest value, formatted without unit. */
  stats?: { min: string; avg: string; max: string };
};

export type DashboardBoard = {
  /** Shown under the title: the board's Bluetooth address. */
  id: string;
  /** False when the board has sent nothing for a few minutes. */
  online: boolean;
  /** Translated, such as "3 hours ago". Shown while the board is offline. */
  lastReadingAge: string;
  temperature: DashboardValue;
  humidity: DashboardValue;
  temperatureHistory: DashboardHistory;
  humidityHistory: DashboardHistory;
  /** Clock times along the bottom of the charts, without the last one ("Now"). */
  timeLabels: string[];
};

export type DashboardScreenProps = {
  status: DashboardStatus;
  /** Set when `status` is ready. */
  board?: DashboardBoard;
  /** Why the last load failed. With `status` ready it is shown above the old readings. */
  errorMessage?: string;
  /** True while a load that the user asked for is running. */
  refreshing: boolean;
  onRefresh: () => void;
  onBack: () => void;
  testID?: string;
};

export function DashboardScreen({
  status,
  board,
  errorMessage,
  refreshing,
  onRefresh,
  onBack,
  testID,
}: DashboardScreenProps) {
  const { t } = useTranslation();

  /** The chart of one measurement, and under it the lowest, average and highest value. */
  const historyOf = (kind: 'temperature' | 'humidity', history: DashboardHistory) => {
    const withUnit = (value: string) => t(`dashboard.value.${kind}`, { value });
    return (
      <>
        <HistoryCard
          title={t(`dashboard.${kind}`)}
          caption={t('dashboard.history.period')}
          line={{
            id: kind,
            color: kind === 'temperature' ? 'temp' : 'humidity',
            values: history.line,
          }}
          xLabels={[...(board?.timeLabels ?? []), t('dashboard.history.now')]}
          yLabels={history.scale?.map(withUnit)}
          emptyText={t('dashboard.history.empty')}
          chartDescription={t(`dashboard.history.description.${kind}`)}
        />
        {history.stats && (
          <StatsCard
            items={[
              { label: t('dashboard.stats.min'), value: withUnit(history.stats.min) },
              { label: t('dashboard.stats.avg'), value: withUnit(history.stats.avg) },
              { label: t('dashboard.stats.max'), value: withUnit(history.stats.max) },
            ]}
          />
        )}
      </>
    );
  };

  return (
    <ScreenLayout
      testID={testID}
      onBack={onBack}
      scrollable
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={onRefresh}
          tintColor={colors.text}
          colors={[colors.accent]}
          progressBackgroundColor={colors.surface2}
        />
      }
      footer={
        <Button
          label={t('dashboard.refresh')}
          variant="secondary"
          loading={refreshing}
          onPress={onRefresh}
        />
      }
    >
      <View style={styles.page}>
        <View style={styles.header}>
          <View style={styles.titleBlock}>
            <Text variant="title" size={26} accessibilityRole="header" numberOfLines={1}>
              {t('dashboard.title')}
            </Text>
            {board && (
              <Text variant="label" color="textMuted" numberOfLines={1}>
                {board.id}
              </Text>
            )}
          </View>
          {board && (
            <StatusPill
              appearance="soft"
              tone={board.online ? 'success' : 'danger'}
              label={t(board.online ? 'dashboard.online' : 'dashboard.offline')}
            />
          )}
        </View>

        {status === 'loading' && (
          <View style={styles.center} accessibilityLiveRegion="polite">
            <ActivityIndicator color={colors.text} size="large" />
            <Text variant="body" color="textMuted" align="center">
              {t('dashboard.loading')}
            </Text>
          </View>
        )}

        {status === 'empty' && (
          <View style={styles.center}>
            <Text variant="heading" align="center">
              {t('dashboard.empty.title')}
            </Text>
            <Text variant="body" color="textMuted" align="center">
              {t('dashboard.empty.body')}
            </Text>
          </View>
        )}

        {status === 'failed' && (
          <View style={styles.center} accessibilityLiveRegion="polite">
            <Text variant="heading" align="center">
              {t('dashboard.failedTitle')}
            </Text>
            <Text variant="body" color="danger" align="center">
              {errorMessage}
            </Text>
          </View>
        )}

        {status === 'ready' && board && (
          <>
            {errorMessage && (
              <StatusPill
                tone="danger"
                label={t('dashboard.notRefreshed', { reason: errorMessage })}
              />
            )}
            {!board.online && (
              <StatusPill
                tone="muted"
                label={t('dashboard.lastReading', { age: board.lastReadingAge })}
              />
            )}

            <View style={styles.tiles}>
              <ReadingTile
                kind="temperature"
                label={t('dashboard.temperature')}
                value={board.temperature.value}
                unit={t('dashboard.unit.temperature')}
                fraction={board.temperature.fraction}
                status={t(`dashboard.comfort.temperature.${board.temperature.level}`)}
                statusOk={board.temperature.level === 'ok'}
              />
              <ReadingTile
                kind="humidity"
                label={t('dashboard.humidity')}
                value={board.humidity.value}
                unit={t('dashboard.unit.humidity')}
                fraction={board.humidity.fraction}
                status={t(`dashboard.comfort.humidity.${board.humidity.level}`)}
                statusOk={board.humidity.level === 'ok'}
              />
            </View>

            {historyOf('temperature', board.temperatureHistory)}
            {historyOf('humidity', board.humidityHistory)}
          </>
        )}
      </View>
    </ScreenLayout>
  );
}

const styles = StyleSheet.create({
  page: {
    flexGrow: 1,
    gap: spacing.sm,
    paddingBottom: spacing.md,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginBottom: spacing.xs,
  },
  titleBlock: {
    flex: 1,
    gap: spacing.xxs,
  },
  center: {
    flexGrow: 1,
    justifyContent: 'center',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.xxl,
  },
  tiles: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
});
