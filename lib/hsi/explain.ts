/**
 * Phase 20 — explainability and MesoAI (Supernatur) preparation.
 *
 * Deterministic, import-free summarisation of an HSI result into the exact
 * shaped payloads a future generation layer would consume:
 *
 *   - an explanation (why the score exists, in ordered factors),
 *   - a threat summary (a short operational statement),
 *   - a forecast summary (near-term hazard potential),
 *   - a full dashboard snapshot.
 *
 * Nothing here invents a value, ranks hazards beyond the published HSI bands,
 * predicts a tornado, estimates an EF scale, or runs any model. Every field is
 * either copied from the deterministic HSI result or derived from it by the
 * documented rule in this file. Generation of natural language is deliberately
 * NOT performed here: these are the *inputs* a future, separately-gated layer
 * would render, not the output of one.
 */

/* ---------------------------------------------------------------------------
 * Structural mirror of the parts of lib/hazard-severity.ts consumed here.
 * Declared locally so this module keeps zero imports and stays loadable by the
 * data-URL test harnesses.
 * ------------------------------------------------------------------------- */

export type HsiCategoryId = 'environment' | 'radar' | 'reports' | 'official' | 'impact';
export type HsiFactorEffect = 'POSITIVE' | 'NEGATIVE' | 'NEUTRAL';
export type HsiConfidence = 'LOW' | 'MEDIUM' | 'HIGH';
export type HsiTrendDirection = 'RISING' | 'STEADY' | 'FALLING' | 'UNKNOWN';

export type HsiFactorLike = {
  id: string;
  category: HsiCategoryId;
  label: string;
  effect: HsiFactorEffect;
  value: number | string | boolean | null;
  detail: string;
  points: number;
  source: string;
};

export type HsiResultLike = {
  score: number | null;
  level: string;
  bandLabel: string;
  confidence: HsiConfidence;
  confidenceScore: number;
  dataIncomplete: boolean;
  dataCompleteness: number;
  contributors: Array<{ id: string; label: string; detail: string; source: string; points: number }>;
  factors: HsiFactorLike[];
  unavailable: string[];
  summary: string;
  sourceCount: number;
  subscores: Record<HsiCategoryId, number | null>;
  trend: HsiTrendDirection;
  nearTermHazardScore: number | null;
};

export type HsiSourceStatus = {
  id: HsiCategoryId;
  label: string;
  available: boolean;
  /** Weight the category carries in the HSI score, e.g. 0.3 → 30%. */
  weightPercent: number;
  /** Why the source is unavailable, when it is. */
  reason: string | null;
};

export const HSI_CATEGORY_ORDER: readonly HsiCategoryId[] = [
  'environment', 'radar', 'reports', 'official', 'impact',
];

export const HSI_CATEGORY_LABELS: Record<HsiCategoryId, string> = {
  environment: 'Environment',
  radar: 'Radar',
  reports: 'Reports',
  official: 'Official Signals',
  impact: 'Population Impact',
};

/** HSI category weights, mirrored from HSI_CATEGORY_WEIGHTS. */
export const HSI_EXPLAIN_WEIGHTS: Record<HsiCategoryId, number> = {
  environment: 0.30,
  radar: 0.30,
  reports: 0.20,
  official: 0.10,
  impact: 0.10,
};

export const HSI_CAVEAT =
  'Deterministic, source-scoped hazard index from verified app data. Not official, not a warning, '
  + 'not a tornado prediction, and not an EF estimate.';

/* ---------------------------------------------------------------------------
 * Explanation
 * ------------------------------------------------------------------------- */

export type HsiExplainFactor = {
  id: string;
  label: string;
  detail: string;
  source: string;
  points: number;
  /** Signed contribution: raises, lowers, or does not move the score. */
  direction: 'raises' | 'lowers' | 'neutral';
};

export type HsiExplanation = {
  score: number | null;
  threatLevel: string;
  /** Ordered largest → smallest by absolute contribution. */
  positive: HsiExplainFactor[];
  negative: HsiExplainFactor[];
  neutral: HsiExplainFactor[];
  /** Category scores behind the number, in HSI weight order. */
  categoryBreakdown: Array<{
    id: HsiCategoryId;
    label: string;
    score: number | null;
    weightPercent: number;
  }>;
  sourceStatus: HsiSourceStatus[];
  completeness: number;
  completenessPercent: number;
  confidence: HsiConfidence;
  confidenceScore: number;
  trend: HsiTrendDirection;
  caveat: string;
};

function directionFor(points: number, effect: HsiFactorEffect): HsiExplainFactor['direction'] {
  // A negative point value is the only true reduction; a reported negative with
  // zero points ("verified absent") is shown as neutral so it cannot look like
  // a score reduction it is not.
  if (points > 0) return 'raises';
  if (points < 0) return 'lowers';
  if (effect === 'NEGATIVE') return 'neutral';
  return 'neutral';
}

function toExplainFactor(factor: HsiFactorLike): HsiExplainFactor {
  return {
    id: factor.id,
    label: factor.label,
    detail: factor.detail,
    source: factor.source,
    points: factor.points,
    direction: directionFor(factor.points, factor.effect),
  };
}

/**
 * Build the ordered explanation. Positive and negative lists are sorted by
 * absolute contribution so the biggest reason is always first.
 */
export function buildHsiExplanation(result: HsiResultLike | null | undefined): HsiExplanation {
  const factors = Array.isArray(result?.factors) ? result!.factors : [];
  const explained = factors
    .map(toExplainFactor)
    .filter((factor) => factor.direction !== 'neutral' || factor.detail.length > 0);

  const positive = explained
    .filter((factor) => factor.direction === 'raises')
    .sort((a, b) => b.points - a.points);
  const negative = explained
    .filter((factor) => factor.direction === 'lowers')
    .sort((a, b) => a.points - b.points);
  const neutral = explained
    .filter((factor) => factor.direction === 'neutral')
    .sort((a, b) => Math.abs(b.points) - Math.abs(a.points));

  const categoryBreakdown = HSI_CATEGORY_ORDER.map((id) => ({
    id,
    label: HSI_CATEGORY_LABELS[id],
    score: result?.subscores?.[id] ?? null,
    weightPercent: Math.round(HSI_EXPLAIN_WEIGHTS[id] * 100),
  }));

  const sourceStatus: HsiSourceStatus[] = categoryBreakdown.map((category) => ({
    id: category.id,
    label: category.label,
    available: category.score !== null,
    weightPercent: category.weightPercent,
    reason: category.score === null
      ? `Not available for this area; its ${category.weightPercent}% weight contributes nothing to HSI.`
      : null,
  }));

  return {
    score: result?.score ?? null,
    threatLevel: result?.bandLabel ?? 'DATA INCOMPLETE',
    positive,
    negative,
    neutral,
    categoryBreakdown,
    sourceStatus,
    completeness: result?.dataCompleteness ?? 0,
    completenessPercent: Math.round((result?.dataCompleteness ?? 0) * 100),
    confidence: result?.confidence ?? 'LOW',
    confidenceScore: result?.confidenceScore ?? 0,
    trend: result?.trend ?? 'UNKNOWN',
    caveat: HSI_CAVEAT,
  };
}

/* ---------------------------------------------------------------------------
 * Threat summary
 * ------------------------------------------------------------------------- */

export type HsiThreatSummary = {
  areaLabel: string;
  headline: string;
  score: number | null;
  threatLevel: string;
  confidence: HsiConfidence;
  trend: HsiTrendDirection;
  /** Top ordered drivers copied from the explanation. */
  primaryDrivers: string[];
  limitingFactors: string[];
  unavailableInputs: string[];
  sourceCount: number;
  caveat: string;
};

const TREND_PHRASE: Record<HsiTrendDirection, string> = {
  RISING: 'rising',
  STEADY: 'steady',
  FALLING: 'falling',
  UNKNOWN: 'not yet measurable (needs more observed history)',
};

export function buildHsiThreatSummary(
  result: HsiResultLike | null | undefined,
  areaLabel: string
): HsiThreatSummary {
  const explanation = buildHsiExplanation(result);
  const scoreText = explanation.score === null ? 'unavailable' : `${explanation.score}/100`;
  const drivers = explanation.positive.slice(0, 3).map((factor) => factor.label);
  const limiters = explanation.negative.slice(0, 3).map((factor) => factor.label);

  const headline = explanation.score === null
    ? `HSI is unavailable for ${areaLabel}: no verified hazard input is available.`
    : `HSI ${scoreText} (${explanation.threatLevel}) for ${areaLabel}, trend ${TREND_PHRASE[explanation.trend]}`
      + `, confidence ${explanation.confidence}`
      + `${drivers.length ? `, driven by ${drivers.join(', ').toLowerCase()}` : ''}.`;

  return {
    areaLabel,
    headline,
    score: explanation.score,
    threatLevel: explanation.threatLevel,
    confidence: explanation.confidence,
    trend: explanation.trend,
    primaryDrivers: drivers,
    limitingFactors: limiters,
    unavailableInputs: Array.isArray(result?.unavailable) ? result!.unavailable : [],
    sourceCount: result?.sourceCount ?? 0,
    caveat: HSI_CAVEAT,
  };
}

/* ---------------------------------------------------------------------------
 * Forecast summary
 * ------------------------------------------------------------------------- */

export type HsiForecastSummaryInput = {
  areaLabel: string;
  current: number | null;
  confidence: HsiConfidence;
  trend: HsiTrendDirection;
  horizons: Array<{
    minutes: number;
    label: string;
    value: number | null;
    basis: string;
    note: string;
    confidence: 'LOW' | 'MEDIUM';
    slopePerHour: number | null;
  }>;
};

export type HsiForecastSummary = {
  areaLabel: string;
  generatedAt: string | null;
  current: number | null;
  confidence: HsiConfidence;
  trend: HsiTrendDirection;
  horizons: HsiForecastSummaryInput['horizons'];
  caveat: string;
};

export function buildHsiForecastSummary(
  input: HsiForecastSummaryInput,
  generatedAt: string | null = null
): HsiForecastSummary {
  return {
    areaLabel: input.areaLabel,
    generatedAt,
    current: input.current,
    confidence: input.confidence,
    trend: input.trend,
    horizons: input.horizons.map((horizon) => ({
      minutes: horizon.minutes,
      label: horizon.label,
      value: horizon.value,
      basis: horizon.basis,
      note: horizon.note,
      confidence: horizon.confidence,
      slopePerHour: horizon.slopePerHour,
    })),
    caveat: HSI_CAVEAT,
  };
}

/* ---------------------------------------------------------------------------
 * Full snapshot — the shape a future Supernatur adapter would consume.
 * ------------------------------------------------------------------------- */

export type HsiDashboardSnapshot = {
  schema: 'mesovortex.hsi.explain.v1';
  areaLabel: string;
  score: number | null;
  threatLevel: string;
  confidence: HsiConfidence;
  trend: HsiTrendDirection;
  categories: Array<{ id: HsiCategoryId; label: string; score: number | null; weightPercent: number }>;
  sources: HsiSourceStatus[];
  completeness: number;
  explanation: {
    positive: Array<{ label: string; detail: string; points: number; source: string }>;
    negative: Array<{ label: string; detail: string; points: number; source: string }>;
  };
  trendHistory: Array<{ at: string; score: number; trend: HsiTrendDirection | null }>;
  forecast: HsiForecastSummary;
  threat: HsiThreatSummary;
  limits: string[];
};

export function buildHsiDashboardSnapshot(args: {
  areaLabel: string;
  result: HsiResultLike | null | undefined;
  history: Array<{ at: string; score: number; trend?: HsiTrendDirection | null }>;
  /**
   * Accepts either the raw forecast input or a summary already built by
   * `buildHsiForecastSummary`, so callers cannot forget the caveat.
   */
  forecast: HsiForecastSummaryInput | HsiForecastSummary;
  /** Extra operator-facing limits already surfaced in the UI. */
  extraLimits?: string[];
}): HsiDashboardSnapshot {
  const explanation = buildHsiExplanation(args.result);
  const threat = buildHsiThreatSummary(args.result, args.areaLabel);
  const forecast = 'caveat' in args.forecast && args.forecast.caveat
    ? args.forecast as HsiForecastSummary
    : buildHsiForecastSummary(args.forecast as HsiForecastSummaryInput, null);
  return {
    schema: 'mesovortex.hsi.explain.v1',
    areaLabel: args.areaLabel,
    score: explanation.score,
    threatLevel: explanation.threatLevel,
    confidence: explanation.confidence,
    trend: explanation.trend,
    categories: explanation.categoryBreakdown,
    sources: explanation.sourceStatus,
    completeness: explanation.completeness,
    explanation: {
      positive: explanation.positive.map((factor) => ({
        label: factor.label,
        detail: factor.detail,
        points: factor.points,
        source: factor.source,
      })),
      negative: explanation.negative.map((factor) => ({
        label: factor.label,
        detail: factor.detail,
        points: factor.points,
        source: factor.source,
      })),
    },
    trendHistory: (Array.isArray(args.history) ? args.history : []).map((point) => ({
      at: point.at,
      score: point.score,
      trend: point.trend ?? null,
    })),
    forecast,
    threat,
    limits: [
      HSI_CAVEAT,
      'Trend is computed only from observed HSI history; a single scan yields UNKNOWN.',
      'Near-term values are linear continuations of the observed slope, never a storm forecast.',
      ...(Array.isArray(args.extraLimits) ? args.extraLimits : []),
    ],
  };
}