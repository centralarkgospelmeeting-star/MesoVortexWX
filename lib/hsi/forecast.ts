/**
 * Phase 20 — deterministic near-term HSI projection.
 *
 * This is **near-term hazard potential derived from observed history**, not a
 * tornado prediction, not a storm forecast, and not a probability. It answers
 * one narrow question: "if the observed HSI slope of the last stretch of
 * verified history continued unchanged, where would the index sit in 30 or 60
 * minutes?"
 *
 * The projection is a straight line through the two furthest-apart observed
 * points inside the lookback window. There is no learning, no weighting, no
 * model, no randomness, and no attempt to anticipate convection.
 *
 * With less observed history than a horizon needs, the value is reported as
 * unavailable. It is never extrapolated from nothing.
 */

export type HsiNearTermEstimate = {
  minutes: number;
  label: string;
  /** Projected score 0-100, or null when history cannot support the horizon. */
  value: number | null;
  /** Human-readable basis for the number actually shown. */
  basis: 'observed-slope' | 'insufficient-history' | 'no-current-score';
  /** Score the projection started from. */
  projectedFrom: number | null;
  /** Slope in HSI points per hour, rounded to one decimal. */
  slopePerHour: number | null;
  /** How many observed points the slope uses. */
  samplesUsed: number;
  /** Minutes actually spanned by those points. */
  spanMinutes: number | null;
  /** Short explanation of the number, written for the operator. */
  note: string;
  /** Deterministic confidence in the projection itself. */
  confidence: 'LOW' | 'MEDIUM';
};

export type HsiHistoryPoint = { at: string; score: number };

export const HSI_HORIZONS = [
  { minutes: 30, label: '30-minute HSI' },
  { minutes: 60, label: '60-minute HSI' },
] as const;

/** Lookback used to fit the observed slope. */
export const HSI_FORECAST_LOOKBACK_HOURS = 6;
/** Below this many observed points no slope is fitted. */
export const HSI_FORECAST_MIN_SAMPLES = 2;
/** A slope needs at least this much observed time before it is trusted. */
export const HSI_FORECAST_MIN_SPAN_MINUTES = 30;

export function parsePointTime(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value !== 'string') return null;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

/**
 * Fit the observed slope from the two furthest-apart points inside the
 * lookback window. Returns null when there is not enough real history.
 */
export function fitObservedSlope(
  points: readonly HsiHistoryPoint[],
  nowMs: number,
  lookbackHours: number = HSI_FORECAST_LOOKBACK_HOURS
): { slopePerHour: number; fromScore: number; samplesUsed: number; spanMinutes: number } | null {
  if (!Array.isArray(points)) return null;
  const usable = points
    .map((point) => ({ point, at: parsePointTime(point?.at) }))
    .filter((entry): entry is { point: HsiHistoryPoint; at: number } =>
      entry.at !== null && typeof entry.point?.score === 'number' && Number.isFinite(entry.point.score))
    .map((entry) => ({ ...entry, score: entry.point.score }))
    .filter((entry) => nowMs - entry.at <= lookbackHours * 60 * 60 * 1000)
    .sort((a, b) => a.at - b.at);

  if (usable.length < HSI_FORECAST_MIN_SAMPLES) return null;
  const first = usable[0];
  const last = usable[usable.length - 1];
  const spanMinutes = (last.at - first.at) / 60000;
  if (spanMinutes < HSI_FORECAST_MIN_SPAN_MINUTES) return null;

  const slopePerHour = (last.score - first.score) / (spanMinutes / 60);
  return {
    slopePerHour: round1(slopePerHour),
    fromScore: last.score,
    samplesUsed: usable.length,
    spanMinutes: round1(spanMinutes),
  };
}

/**
 * Project the current score forward by `minutes` along the observed slope.
 */
export function projectHsi(
  current: number | null,
  points: readonly HsiHistoryPoint[],
  minutes: number,
  nowMs: number
): HsiNearTermEstimate {
  const label = HSI_HORIZONS.find((horizon) => horizon.minutes === minutes)?.label
    ?? `${minutes}-minute HSI`;

  const empty: HsiNearTermEstimate = {
    minutes,
    label,
    value: null,
    basis: 'insufficient-history',
    projectedFrom: null,
    slopePerHour: null,
    samplesUsed: 0,
    spanMinutes: null,
    note: `Observed HSI history does not yet span ${minutes} minutes, so no ${minutes}-minute value is shown.`,
    confidence: 'LOW',
  };

  if (typeof current !== 'number' || !Number.isFinite(current)) {
    return {
      ...empty,
      basis: 'no-current-score',
      note: `No verified HSI score is available for the selected area, so no ${minutes}-minute value is shown.`,
    };
  }

  const fit = fitObservedSlope(points, nowMs);
  if (!fit) {
    return {
      ...empty,
      projectedFrom: current,
      samplesUsed: Array.isArray(points) ? points.length : 0,
      note: `Observed HSI history covers ${Array.isArray(points) ? points.length : 0} point(s), which is less than the ${HSI_FORECAST_MIN_SPAN_MINUTES}-minute span required for a directional projection. HSI ${current} is the current measured value.`,
    };
  }

  const projected = Math.round(current + (fit.slopePerHour * minutes) / 60);
  const value = Math.min(100, Math.max(0, projected));
  const confidence: 'LOW' | 'MEDIUM' =
    fit.samplesUsed >= 3 && fit.spanMinutes >= 60 ? 'MEDIUM' : 'LOW';

  return {
    minutes,
    label,
    value,
    basis: 'observed-slope',
    projectedFrom: current,
    slopePerHour: fit.slopePerHour,
    samplesUsed: fit.samplesUsed,
    spanMinutes: fit.spanMinutes,
    note: fit.slopePerHour === 0
      ? `Observed HSI slope over the last ${fit.spanMinutes} minutes is flat (0 points/hour), so the ${minutes}-minute value equals the current score.`
      : `Linear continuation of the observed HSI slope (${fit.slopePerHour > 0 ? '+' : ''}${fit.slopePerHour} points/hour over ${fit.spanMinutes} minutes, ${fit.samplesUsed} observed points). Near-term hazard potential only — not a tornado prediction.`,
    confidence,
  };
}

/** Project every Phase 20 horizon. */
export function buildNearTermForecast(
  current: number | null,
  points: readonly HsiHistoryPoint[],
  nowMs: number
): HsiNearTermEstimate[] {
  return HSI_HORIZONS.map((horizon) => projectHsi(current, points, horizon.minutes, nowMs));
}