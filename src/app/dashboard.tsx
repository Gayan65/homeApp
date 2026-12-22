import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { AppState } from 'react-native';

import {
  refreshReadings,
  startWatchingReadings,
  stopWatchingReadings,
} from '../cloud/cloudService';
import { HUMIDITY_SCALE, TEMPERATURE_SCALE, barFraction, comfortLevel } from '../cloud/comfort';
import {
  HISTORY_MS,
  LIVE_WINDOW_MS,
  ageOf,
  buildHistory,
  type History,
  type Series,
} from '../cloud/history';
import { useTranslation, type TranslationKey, type TranslationParams } from '../i18n';
import {
  DashboardScreen,
  type DashboardBoard,
  type DashboardHistory,
  type DashboardStatus,
} from '../screens/DashboardScreen';
import { useDeviceStore, type CloudReading } from '../store/deviceStore';

/** How often "online" and "3 minutes ago" are worked out again between loads. */
const CLOCK_TICK_MS = 15000;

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
  latest: CloudReading,
  history: History,
  now: number,
  t: Translate,
): DashboardBoard {
  const age = ageOf(latest, now);

  return {
    id: latest.deviceId,
    online: age <= LIVE_WINDOW_MS,
    lastReadingAge: ageText(age, t),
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
 * Readings load while this screen is in front and the app is open, and stop
 * when either ends.
 */
export default function DashboardRoute() {
  const router = useRouter();
  const { t } = useTranslation();

  const cloud = useDeviceStore((s) => s.cloud);
  const [clock, setClock] = useState(() => Date.now());

  useFocusEffect(
    useCallback(() => {
      startWatchingReadings();
      // Stop while the app is in the background, and load again on return. The
      // system also reports "active" when nothing changed, which must not
      // start a second load.
      let paused = false;
      const appState = AppState.addEventListener('change', (state) => {
        if (state !== 'active') {
          paused = true;
          stopWatchingReadings();
        } else if (paused) {
          paused = false;
          startWatchingReadings();
        }
      });
      const tick = setInterval(() => setClock(Date.now()), CLOCK_TICK_MS);

      return () => {
        appState.remove();
        clearInterval(tick);
        stopWatchingReadings();
      };
    }, []),
  );

  // The chart covers the 24 hours before the last load, so it only moves when
  // new readings arrive and not with every tick of the clock.
  const loadedAt = cloud.loadedAt ?? 0;
  const history = useMemo(() => buildHistory(cloud.readings, loadedAt), [cloud.readings, loadedAt]);

  // A load that just finished is newer than the last tick of the clock.
  const now = Math.max(clock, loadedAt);
  const board = cloud.latest ? toScreenBoard(cloud.latest, history, now, t) : undefined;

  const status: DashboardStatus = board
    ? 'ready'
    : cloud.error
      ? 'failed'
      : cloud.loadedAt === null
        ? 'loading'
        : 'empty';

  return (
    <DashboardScreen
      status={status}
      board={board}
      errorMessage={cloud.error ? t(`dashboard.error.${cloud.error}`) : undefined}
      refreshing={cloud.refreshing}
      onRefresh={refreshReadings}
      // Opened by a link there is no screen to go back to; then go to the start.
      onBack={() => (router.canGoBack() ? router.back() : router.replace('/'))}
    />
  );
}
