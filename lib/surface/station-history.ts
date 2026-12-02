import type { StationPlot } from './types';

export const HISTORY_UNAVAILABLE = 'DATA UNAVAILABLE';

export type Trend = { available: boolean; trend: 'rising' | 'falling' | 'steady' | null; values: number[]; summary: string };

function series(raw: unknown, keys: string[]): number[] {
  if (!raw || typeof raw !== 'object') return [];
  const obj = raw as Record<string, unknown>;
  for (const key of keys) {
    const v = obj[key];
    if (Array.isArray(v)) {
      const nums = v.map((x) => Number(x)).filter((n) => Number.isFinite(n));
      if (nums.length >= 2) return nums;
    }
  }
  return [];
}

function trendOf(values: number[]): Trend {
  if (values.length < 2) return { available: false, trend: null, values: [], summary: HISTORY_UNAVAILABLE };
  const first = values[0];
  const last = values[values.length - 1];
  const trend = last > first + 0.5 ? 'rising' : last < first - 0.5 ? 'falling' : 'steady';
  return { available: true, trend, values, summary: `${trend} (${first}→${last})` };
}

export type StationHistory = {
  temperature: Trend;
  dewpoint: Trend;
  pressure: Trend;
  wind: Trend;
};

/**
 * Station history. Only uses real historical series if present in source data.
 * No synthetic history; missing → DATA UNAVAILABLE.
 */
export function stationHistory(plot: StationPlot): StationHistory {
  const raw = (plot as unknown as { raw?: Record<string, unknown> }).raw || {};
  return {
    temperature: trendOf(series(raw, ['temperatureHistory', 'tempC', 'tempHistory', 'temperature_trend', 'tempTrend'])),
    dewpoint: trendOf(series(raw, ['dewpointHistory', 'dewpointC', 'dewpHistory', 'dewpoint_trend', 'dewpointTrend'])),
    pressure: trendOf(series(raw, ['pressureHistory', 'pressure', 'pressureTrend', 'pressure_trend', 'slpHistory'])),
    wind: trendOf(series(raw, ['windHistory', 'windSpeedKt', 'windSpeed', 'windTrend', 'wind_trend'])),
  };
}
