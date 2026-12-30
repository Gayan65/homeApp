import { useRouter } from 'expo-router';
import { useMemo } from 'react';

import { refreshReadings } from '../cloud/cloudService';
import { HUMIDITY_SCALE, TEMPERATURE_SCALE, barFraction, comfortLevel } from '../cloud/comfort';
import { HISTORY_MS, ageOf, buildHistory, type History, type Series } from '../cloud/history';
import { backendTime, boardState } from '../cloud/presence';
import { useBoardWatch } from '../cloud/useBoardWatch';
import { useTranslation, type TranslationKey, type TranslationParams } from '../i18n';
import {
  DashboardScreen,
  type DashboardBoard,
  type DashboardHistory,
  type DashboardStatus,
} from '../screens/DashboardScreen';
import { useDeviceStore, type CloudReading } from '../store/deviceStore';

const MINUTE_MS = 60 * 1000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;

/** The chart is labelled at its left edge and every 6 hours after it; the right edge is "Now". */
const TIME_LABEL_STEPS = 4;

type Translate = (key: TranslationKey, params?: TranslationParams) => string;

function ageText(ageMs: number, t: Translate): string {
  if (ageMs < MINUTE_MS) return t('dashboard.age.now');
  if (ageMs < HOUR_MS) {
    const minutes = Math.floor(ageMs / MINUTE_MS);
    return minutes === 1
      ? t('dashboard.age.oneMinute')
      : t('dashboard.age.minutes', { count: minutes });
  }
  if (ageMs < DAY_MS) {
    const hours = Math.floor(ageMs / HOUR_MS);
    return hours === 1 ? t('dashboard.age.oneHour') : t('dashboard.age.hours', { count: hours });
  }
  const days = Math.floor(ageMs / DAY_MS);
  return days === 1 ? t('dashboard.age.oneDay') : t('dashboard.age.days', { count: days });
}

/** The phone's local time as 14:05. */
function clockText(time: number): string {
  const date = new Date(time);
  const two = (value: number) => String(value).padStart(2, '0');
  return `${two(date.getHours())}:${two(date.getMinutes())}`;
}

/** The sensor measures in tenths, and the board sends one decimal. */
const oneDecimal = (value: number): string => value.toFixed(1);
/** Humidity is shown in whole percent, as in the design: the sensor is no more exact than that. */
const whole = (value: number): string => String(Math.round(value));

/** `format` is for measured values. The scale's own numbers are round, so they need no decimals. */
function toScreenHistory(series: Series, format: (value: number) => string): DashboardHistory {
  const { scale, stats } = series;
  return {
    line: series.line,
    scale: scale
      ? [scale.top, (scale.top + scale.bottom) / 2, scale.bottom].map((value) => String(value))
      : undefined,
    stats: stats
      ? { min: format(stats.min), avg: format(stats.avg), max: format(stats.max) }
      : undefined,
  };
}

function toScreenBoard(
  name: string,
  latest: CloudReading,
  history: History,
  now: number,
  online: boolean | undefined,
  t: Translate,
): DashboardBoard {
  return {
    name,
    online,
    lastReadingAge: ageText(ageOf(latest, now), t),
    temperature: {
      value: oneDecimal(latest.temperatureC),
      fraction: barFraction(latest.temperatureC, TEMPERATURE_SCALE),
      level: comfortLevel(latest.temperatureC, TEMPERATURE_SCALE),
    },
    humidity: {
      value: whole(latest.humidity),
      fraction: barFraction(latest.humidity, HUMIDITY_SCALE),
      level: comfortLevel(latest.humidity, HUMIDITY_SCALE),
    },
    temperatureHistory: toScreenHistory(history.temperature, oneDecimal),
    humidityHistory: toScreenHistory(history.humidity, whole),
    timeLabels: Array.from({ length: TIME_LABEL_STEPS }, (_, step) =>
      clockText(history.start + (step * HISTORY_MS) / TIME_LABEL_STEPS),
    ),
  };
}

/**
 * Dashboard route: "/dashboard". Shows the readings that a board stored in
 * the backend. No Bluetooth is involved, so it works wherever the phone has
 * internet.
 *
 * Opened by "Done" after a setup, when the board's first reading may still be
 * on its way, and by "View readings" on the start screen. Readings load while
 * this screen is in front and the app is open, and stop when either ends.
 */
export default function DashboardRoute() {
  const router = useRouter();
  const { t } = useTranslation();

  const cloud = useDeviceStore((s) => s.cloud);
  const savedBoard = useDeviceStore((s) => s.board);
  const offline = useDeviceStore((s) => s.offline);
  const clock = useBoardWatch();
  // An answer that just arrived is newer than the last tick of the clock.
  const phoneNow = Math.max(clock, cloud.checkedAt ?? 0);
  const state = boardState(cloud, phoneNow, offline);

  // The charts cover the 24 hours before the last load, so they only move when
  // new readings arrive and not with every tick of the clock.
  const chartEnd = backendTime(cloud, cloud.loadedAt ?? 0);
  const history = useMemo(() => buildHistory(cloud.readings, chartEnd), [cloud.readings, chartEnd]);

  // Old readings are shown once the backend has answered, with what is wrong
  // above them. Before that, and while a new board's first reading is on its
  // way, the screen waits.
  // Without internet it cannot arrive, so then there is nothing to wait for.
  const waiting = state === 'checking' || (state === 'expected' && !offline);
  const board =
    cloud.latest && !waiting
      ? toScreenBoard(
          savedBoard?.name ?? '',
          cloud.latest,
          history,
          backendTime(cloud, phoneNow),
          // Without internet the app cannot tell whether the board is still sending.
          offline ? undefined : state === 'live',
          t,
        )
      : undefined;

  const loadError = cloud.error ? t(`dashboard.error.${cloud.error}`) : undefined;
  const status: DashboardStatus = board ? 'ready' : waiting ? 'loading' : 'failed';
  // Over old readings the warning at the top of the screen says enough.
  const problem = offline
    ? board
      ? undefined
      : t('dashboard.error.offline')
    : state === 'silent'
      ? t('dashboard.silent')
      : state === 'none'
        ? t('dashboard.noReadings')
        : board && loadError
          ? t('dashboard.notRefreshed', { reason: loadError })
          : loadError;

  return (
    <DashboardScreen
      status={status}
      board={board}
      loadingText={t(state === 'expected' ? 'dashboard.waiting' : 'dashboard.loading')}
      problem={problem}
      refreshing={cloud.refreshing}
      onRefresh={refreshReadings}
      // Opened by a link there is no screen to go back to; then go to the start.
      onBack={() => (router.canGoBack() ? router.back() : router.replace('/'))}
    />
  );
}
