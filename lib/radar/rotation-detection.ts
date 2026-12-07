/**
 * Deterministic radar rotation detection engine.
 *
 * This is **detection only**. It does not predict tornadoes, does not classify
 * your data with AI, does not estimate EF scale, and does not generate tornado
 * probability. It compares measured Level II velocity diagnostics against
 * fixed published thresholds and explains every marker it returns.
 *
 * Same inputs always produce the same output. Missing inputs produce an
 * unavailable result, never an inferred rotation.
 */

export type RotationClassification = 'WEAK' | 'DEVELOPING' | 'STRONG' | 'INTENSE';
export type RotationTrendDirection = 'RISING' | 'STEADY' | 'FALLING' | 'UNKNOWN';
export type RotationConfidenceLevel = 'LOW' | 'MEDIUM' | 'HIGH';

/** Phase 18 detection levels. Level 0 is the absence of a detected marker. */
export type RotationLevel = 0 | 1 | 2 | 3 | 4;

export const ROTATION_LEVELS: readonly {
  level: RotationLevel;
  classification: RotationClassification | 'NONE';
  label: string;
}[] = [
  { level: 0, classification: 'NONE', label: 'No Rotation' },
  { level: 1, classification: 'WEAK', label: 'Weak Rotation' },
  { level: 2, classification: 'DEVELOPING', label: 'Developing Rotation' },
  { level: 3, classification: 'STRONG', label: 'Strong Rotation' },
  { level: 4, classification: 'INTENSE', label: 'Intense Rotation' },
];

export type RotationMetricValue = number | null;

export type RotationMetrics = {
  /** Adjacent-radial velocity couplet magnitude in knots. */
  velocityDeltaKt: RotationMetricValue;
  /** Storm-relative velocity magnitude in knots. Optional/unavailable unless the caller supplies it. */
  stormRelativeVelocityKt: RotationMetricValue;
  /** Azimuthal shear across the circulation in s^-1. */
  azimuthalShearS1: RotationMetricValue;
  /** Gate-to-gate shear in s^-1. Optional/unavailable unless the caller supplies it. */
  gateToGateShearS1: RotationMetricValue;
  /** NROT-style normalized rotation. Not tornado probability. */
  normalizedRotation: RotationMetricValue;
};

export type RotationMarker = {
  id: string;
  analyte: 'circulation';
  source: string;
  lat: number;
  lon: number;
  rangeKm: number;
  bearingDegrees: number;
  elevationDegrees: number | null;
  /** Approximate horizontal footprint used for the marker ring. */
  radiusKm: number;
  centerLat: number;
  centerLon: number;
  classification: RotationClassification;
  /** Phase 18 classification level: 1 weak through 4 intense. */
  level: Exclude<RotationLevel, 0>;
  strength: number;
  confidence: RotationConfidenceLevel;
  confidenceScore: number;
  trend: RotationTrendDirection;
  trendDelta: number | null;
  metrics: RotationMetrics;
  whyFlagged: string[];
  reasons: string[];
  unavailableInputs: string[];
  limitations: string[];
  /** Detection-only disclaimer embedded with every marker. */
  disclaimer: string;
};

export type RotationTrendSample = {
  at: string | number;
  velocityDeltaKt: RotationMetricValue;
  azimuthalShearS1: RotationMetricValue;
  normalizedRotation: RotationMetricValue;
  /** Optional position of the strongest marker, used only to draw a track. */
  lat?: number | null;
  lon?: number | null;
  radiusKm?: number | null;
  strength?: number | null;
};

/** One observed position in a rotation track. Never interpolated or predicted. */
export type RotationTrackPoint = {
  at: string | number;
  lat: number;
  lon: number;
  strength: number;
};

export type RotationInput = RotationMetrics & {
  lat?: number;
  lon?: number;
  rangeKm?: number;
  bearingDegrees?: number;
  elevationDegrees?: number | null;
  /** Approximate footprint used if the caller knows it. Defaults to a documented value. */
  radiusKm?: number;
  stormMotionCorrected?: boolean;
  dealiased?: boolean;
  dealiasingQuality?: 'usable' | 'partial' | 'unavailable';
  sampleCount?: number;
};

export type RotationDetectionOptions = {
  history?: RotationTrendSample[];
  /** Caller-provided trend overrides determinism; upstream measurements are preferred. */
  rotationTrend?: {
    direction?: RotationTrendDirection;
    delta?: number;
  } | null;
};

export type RotationDetectionResult = {
  available: boolean;
  source: string;
  method: string;
  detector: 'DETERMINISTIC_ROTATION_DETECTION_ONLY';
  markers: RotationMarker[];
  strongest: RotationMarker | null;
  unavailableInputs: string[];
  thresholds: {
    minimumVelocityDeltaKt: number;
    minimumAzimuthalShearS1: number;
    minimumNormalizedRotation: number;
    weak: number;
    developing: number;
    strong: number;
    intense: number;
  };
  historySamples: number;
  trend: RotationTrendDirection;
  trendDelta: number | null;
  /** Phase 18 overall level for the strongest marker (0 means no rotation detected). */
  rotationLevel: RotationLevel;
  /** 0-100 deterministic strength. Detection only, not a probability. */
  rotationScore: number;
  /** Same value as trend, exposed for future HSI integration. */
  rotationTrend: RotationTrendDirection;
  /** Same value as the strongest marker confidence, exposed for future HSI integration. */
  rotationConfidence: RotationConfidenceLevel;
  /** Observed strongest-marker positions, oldest first. Never predicted. */
  track: RotationTrackPoint[];
  disclaimer: string;
};

const ROTATION_DISCLAIMER =
  'Deterministic rotation detection only. Not a tornado, not a probability, not an EF estimate.';

const THRESHOLDS = {
  minimumVelocityDeltaKt: 20,
  minimumAzimuthalShearS1: 0.002,
  minimumNormalizedRotation: 0.5,
  weak: 20,
  developing: 35,
  strong: 55,
  intense: 75,
};

const METER_LABELS: Record<keyof RotationMetrics, string> = {
  velocityDeltaKt: 'Velocity delta',
  stormRelativeVelocityKt: 'Storm-relative velocity',
  azimuthalShearS1: 'Azimuthal shear',
  gateToGateShearS1: 'Gate-to-gate shear',
  normalizedRotation: 'NROT-style normalized rotation',
};

function finiteOrNull(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function clamp(value: number, min = 0, max = 100): number {
  return Math.min(max, Math.max(min, value));
}

function bandScore(value: number | null, bands: Array<[number, number]>): number {
  if (value === null) return 0;
  for (const [threshold, points] of bands) {
    if (value >= threshold) return points;
  }
  return 0;
}

function scoreVelocityDelta(value: number | null): number {
  return bandScore(value, [
    [70, 40],
    [55, 34],
    [45, 28],
    [35, 18],
    [25, 8],
    [20, 4],
  ]);
}

function scoreAzimuthalShear(value: number | null): number {
  return bandScore(value, [
    [0.015, 25],
    [0.01, 21],
    [0.007, 15],
    [0.005, 9],
    [0.003, 5],
    [0.002, 2],
  ]);
}

function scoreNormalizedRotation(value: number | null): number {
  const magnitude = value === null ? null : Math.abs(value);
  return bandScore(magnitude, [
    [3, 20],
    [2.5, 17],
    [2, 13],
    [1.5, 8],
    [1, 4],
    [0.5, 2],
  ]);
}

function scoreGateToGateShear(value: number | null): number {
  return bandScore(value, [
    [0.015, 10],
    [0.01, 8],
    [0.007, 5],
    [0.004, 2],
    [0.002, 1],
  ]);
}

function scoreStormRelative(value: number | null): number {
  const magnitude = value === null ? null : Math.abs(value);
  return bandScore(magnitude, [
    [70, 5],
    [50, 3],
    [30, 1],
  ]);
}

function classificationForStrength(strength: number): RotationClassification {
  if (strength >= THRESHOLDS.intense) return 'INTENSE';
  if (strength >= THRESHOLDS.strong) return 'STRONG';
  if (strength >= THRESHOLDS.developing) return 'DEVELOPING';
  return 'WEAK';
}

export function rotationLevelForClassification(classification: RotationClassification): Exclude<RotationLevel, 0> {
  if (classification === 'INTENSE') return 4;
  if (classification === 'STRONG') return 3;
  if (classification === 'DEVELOPING') return 2;
  return 1;
}

export function rotationLevelLabel(level: RotationLevel): string {
  return ROTATION_LEVELS.find((entry) => entry.level === level)?.label ?? 'No Rotation';
}

function parseTime(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value !== 'string') return null;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function directionForDelta(delta: number | null): RotationTrendDirection {
  if (delta === null) return 'UNKNOWN';
  if (delta >= 5) return 'RISING';
  if (delta <= -5) return 'FALLING';
  return 'STEADY';
}

/** Score a historical sample so trend comparison uses the same engine as detection. */
function historicalStrength(sample: RotationTrendSample): number {
  return clamp(Math.round(
    scoreVelocityDelta(sample.velocityDeltaKt) +
    scoreAzimuthalShear(sample.azimuthalShearS1) +
    scoreNormalizedRotation(sample.normalizedRotation)
  ));
}

function trendFromHistory(
  strength: number,
  history: RotationTrendSample[] | undefined
): { direction: RotationTrendDirection; delta: number | null } {
  if (!Array.isArray(history)) return { direction: 'UNKNOWN', delta: null };
  const samples = history
    .map((sample) => ({ sample, at: parseTime(sample?.at) }))
    .filter((entry): entry is { sample: RotationTrendSample; at: number } => entry.at !== null)
    .sort((a, b) => a.at - b.at);
  if (!samples.length) return { direction: 'UNKNOWN', delta: null };
  const previous = samples[samples.length - 1].sample;
  const previousStrength = historicalStrength(previous);
  const delta = strength - previousStrength;
  return { direction: directionForDelta(delta), delta };
}

function unavailableInputsFor(metrics: RotationMetrics): Array<keyof RotationMetrics> {
  const unavailable: Array<keyof RotationMetrics> = [];
  for (const key of Object.keys(metrics) as Array<keyof RotationMetrics>) {
    const value = metrics[key];
    if (value === null || !Number.isFinite(value)) unavailable.push(key);
  }
  return unavailable;
}

function confidenceFor(input: RotationInput, metrics: RotationMetrics): { level: RotationConfidenceLevel; score: number; reasons: string[] } {
  const unavailable = unavailableInputsFor(metrics);
  const availableCount = Object.keys(metrics).length - unavailable.length;
  const completeness = availableCount / Object.keys(metrics).length;

  const primaryAvailable = metrics.velocityDeltaKt !== null
    && (metrics.azimuthalShearS1 !== null || metrics.normalizedRotation !== null);
  const dealiasingQuality = input.dealiasingQuality ?? (input.dealiased ? 'usable' : 'partial');
  const quality = dealiasingQuality === 'usable' ? 1 : dealiasingQuality === 'partial' ? 0.6 : 0.15;
  const motionCorrected = input.stormMotionCorrected === true;
  const sampleSupport = (input.sampleCount ?? 0) >= 9 ? 1 : (input.sampleCount ?? 0) >= 4 ? 0.7 : 0.3;

  const score = clamp(Math.round((completeness * 0.55 + quality * 0.35 + sampleSupport * 0.1) * 100), 0, 100);
  let level: RotationConfidenceLevel = 'LOW';
  if (primaryAvailable && quality === 1 && sampleSupport >= 0.7) level = 'HIGH';
  else if (primaryAvailable && quality >= 0.6) level = 'MEDIUM';

  const reasons: string[] = [];
  if (!primaryAvailable) reasons.push('A primary rotation metric is unavailable, so confidence is capped.');
  if (!motionCorrected) reasons.push('Velocity is radial rather than verified storm-relative; no storm motion was measured here.');
  if (dealiasingQuality !== 'usable') reasons.push(`Velocity dealiasing quality is ${dealiasingQuality}; residual folding can change ΔV.`);
  if ((input.sampleCount ?? 0) < 9) reasons.push('Fewer than nine polar-fit samples were available for the local estimate.');
  if (!reasons.length) reasons.push('Measured inputs, usable dealiasing, and at least nine local samples were available.');

  return { level, score, reasons };
}

function whyFlagged(metrics: RotationMetrics, strength: number, classification: RotationClassification): string[] {
  const flagged: string[] = [];
  if ((metrics.velocityDeltaKt ?? 0) >= THRESHOLDS.minimumVelocityDeltaKt) {
    flagged.push(`Couplet ΔV is ${metrics.velocityDeltaKt?.toFixed(1)} kt, at/above the ${THRESHOLDS.minimumVelocityDeltaKt} kt detection threshold.`);
  }
  if ((metrics.azimuthalShearS1 ?? 0) >= THRESHOLDS.minimumAzimuthalShearS1) {
    flagged.push(`Azimuthal shear is ${metrics.azimuthalShearS1?.toFixed(4)} s⁻¹, at/above the ${THRESHOLDS.minimumAzimuthalShearS1} s⁻¹ screening threshold.`);
  }
  if ((metrics.normalizedRotation ?? 0) >= THRESHOLDS.minimumNormalizedRotation) {
    flagged.push(`NROT-style normalized rotation is ${Math.abs(metrics.normalizedRotation as number).toFixed(3)}, at/above the ${THRESHOLDS.minimumNormalizedRotation} screening threshold.`);
  }
  if (!flagged.length) {
    flagged.push('No screening threshold was met; this marker should not be treated as circulation.');
  }
  flagged.push(`Deterministic strength ${strength}/100 classified as Level ${rotationLevelForClassification(classification)} ${rotationLevelLabel(rotationLevelForClassification(classification))}.`);
  return flagged;
}

function shouldFlag(metrics: RotationMetrics): boolean {
  return (metrics.velocityDeltaKt ?? 0) >= THRESHOLDS.minimumVelocityDeltaKt
    || (metrics.azimuthalShearS1 ?? 0) >= THRESHOLDS.minimumAzimuthalShearS1
    || Math.abs(metrics.normalizedRotation ?? 0) >= THRESHOLDS.minimumNormalizedRotation;
}

function fallbackRadius(input: RotationInput, metrics: RotationMetrics): number {
  if (input.radiusKm !== null && Number.isFinite(input.radiusKm) && (input.radiusKm as number) > 0) {
    return Number(((input.radiusKm as number) / 2).toFixed(3));
  }
  // One-half of a documented minimum couplet separation is displayed if the
  // upstream product does not expose a footprint. It is not a "circulation size."
  if ((metrics.velocityDeltaKt ?? 0) >= THRESHOLDS.minimumVelocityDeltaKt) return Math.max(0.75, 1.0);
  return 1.0;
}

/** Detect rotation from already-measured inputs. Same input => same marker. */
export function detectRotation(input: RotationInput, options: RotationDetectionOptions = {}): RotationMarker | null {
  const metrics: RotationMetrics = {
    velocityDeltaKt: finiteOrNull(input.velocityDeltaKt),
    stormRelativeVelocityKt: finiteOrNull(input.stormRelativeVelocityKt),
    azimuthalShearS1: finiteOrNull(input.azimuthalShearS1),
    gateToGateShearS1: finiteOrNull(input.gateToGateShearS1),
    normalizedRotation: finiteOrNull(input.normalizedRotation),
  };

  if (!shouldFlag(metrics)) return null;

  const strength = clamp(Math.round(
    scoreVelocityDelta(metrics.velocityDeltaKt) +
    scoreStormRelative(metrics.stormRelativeVelocityKt) +
    scoreAzimuthalShear(metrics.azimuthalShearS1) +
    scoreGateToGateShear(metrics.gateToGateShearS1) +
    scoreNormalizedRotation(metrics.normalizedRotation)
  ));
  const classification = classificationForStrength(strength);
  const confidence = confidenceFor(input, metrics);
  const trendFromInput = options.history?.length ? trendFromHistory(strength, options.history) : { direction: 'UNKNOWN' as RotationTrendDirection, delta: null };
  const trend = options.rotationTrend?.direction ?? trendFromInput.direction;
  const trendDelta = options.rotationTrend?.delta ?? trendFromInput.delta;
  const unavailable = unavailableInputsFor(metrics).map((key) => METER_LABELS[key]);
  const rangeKm = finiteOrNull(input.rangeKm) ?? 0;
  const bearingDegrees = finiteOrNull(input.bearingDegrees) ?? 0;
  const elevationDegrees = finiteOrNull(input.elevationDegrees);
  const lat = finiteOrNull(input.lat) ?? 0;
  const lon = finiteOrNull(input.lon) ?? 0;
  const radiusKm = fallbackRadius(input, metrics);

  const limitations = [
    'One radar sweep and one elevation angle; not a three-dimensional mesocyclone.',
    'Adjacent-radial screening and NROT-style estimates are not GR2 Analyst NROT.',
    'Radial velocity may retain residual fold ambiguity; dealiasing is an approximation.',
    'Storm-relative velocity is unavailable unless a separate verified field supplies it.',
  ];

  return {
    id: `rotation-${rangeKm.toFixed(1)}-${bearingDegrees.toFixed(1)}-${classification}-${metrics.velocityDeltaKt ?? 'NA'}`,
    analyte: 'circulation',
    source: 'NOAA NEXRAD Level II',
    lat,
    lon,
    centerLat: lat,
    centerLon: lon,
    rangeKm,
    bearingDegrees,
    elevationDegrees,
    radiusKm,
    classification,
    level: rotationLevelForClassification(classification),
    strength,
    confidence: confidence.level,
    confidenceScore: confidence.score,
    trend,
    trendDelta,
    metrics,
    whyFlagged: whyFlagged(metrics, strength, classification),
    reasons: confidence.reasons,
    unavailableInputs: unavailable,
    limitations,
    disclaimer: ROTATION_DISCLAIMER,
  };
}

type AnalysisCouplet = {
  lat?: number; lon?: number; rangeKm?: number; bearingDegrees?: number; elevationDegrees?: number | null;
  deltaVelocityKt?: number | null; azimuthalShearS1?: number | null; diameterKm?: number | null;
};
type AnalysisNrotPeak = {
  lat?: number; lon?: number; rangeKm?: number; bearingDegrees?: number; elevationDegrees?: number | null;
  nrot?: number | null; azimuthalShearS1?: number | null; diameterKm?: number | null; sampleCount?: number | null;
};
type StormAnalysisLike = {
  quality?: {
    stormMotionCorrected?: boolean;
    singleRadar?: boolean;
    archive?: boolean;
  };
  sweeps?: Array<{
    velocity?: {
      dealiasing?: {
        available?: boolean;
        quality?: 'usable' | 'partial' | 'unavailable';
      };
      nyquistRadials?: number;
      measuredRadials?: number;
    };
    nrot?: { maxCyclonic?: number | null };
  }>;
  rotationCouplets?: AnalysisCouplet[];
  nrotPeaks?: AnalysisNrotPeak[];
};

function analysisDealiasing(analysis: StormAnalysisLike): { quality: 'usable' | 'partial' | 'unavailable'; available: boolean; nyquistRadials: number; measuredRadials: number } {
  const sweeps = Array.isArray(analysis.sweeps) ? analysis.sweeps : [];
  const dealiasing = sweeps.map((sweep) => sweep?.velocity?.dealiasing).filter(Boolean) as Array<{ available?: boolean; quality?: 'usable' | 'partial' | 'unavailable' }>;
  const available = dealiasing.some((entry) => entry?.available);
  const usableCount = dealiasing.filter((entry) => entry?.quality === 'usable').length;
  const partialCount = dealiasing.filter((entry) => entry?.quality === 'partial').length;
  const quality: 'usable' | 'partial' | 'unavailable' = usableCount > 0 && partialCount === 0 ? 'usable' : usableCount > 0 || partialCount > 0 ? 'partial' : 'unavailable';
  const nyquistRadials = sweeps.reduce((sum, sweep) => sum + (sweep?.velocity?.nyquistRadials ?? 0), 0);
  const measuredRadials = sweeps.reduce((sum, sweep) => sum + (sweep?.velocity?.measuredRadials ?? 0), 0);
  return { available, quality, nyquistRadials, measuredRadials };
}

function cleanInput(input: RotationInput): RotationInput {
  const rangeKm = finiteOrNull(input.rangeKm);
  const radiusKm = finiteOrNull(input.radiusKm);
  const sampleCount = finiteOrNull(input.sampleCount);
  const bearingDegrees = finiteOrNull(input.bearingDegrees);
  return {
    ...input,
    velocityDeltaKt: finiteOrNull(input.velocityDeltaKt),
    stormRelativeVelocityKt: finiteOrNull(input.stormRelativeVelocityKt),
    azimuthalShearS1: finiteOrNull(input.azimuthalShearS1),
    gateToGateShearS1: finiteOrNull(input.gateToGateShearS1),
    normalizedRotation: finiteOrNull(input.normalizedRotation),
    rangeKm: rangeKm === null ? undefined : rangeKm,
    bearingDegrees: bearingDegrees === null ? undefined : bearingDegrees,
    elevationDegrees: finiteOrNull(input.elevationDegrees),
    radiusKm: radiusKm === null ? undefined : radiusKm,
    sampleCount: sampleCount === null ? undefined : sampleCount,
  };
}

/**
 * Convert the existing storm-analysis payload into rotation markers.
 * The payload already carries measured Level II diagnostics; this engine does
 * not synthesize velocity, shear, or NROT.
 */
export function rotationMarkersFromAnalysis(
  analysis: StormAnalysisLike | null | undefined,
  options: RotationDetectionOptions = {}
): RotationMarker[] {
  if (!analysis) return [];
  const dealiasing = analysisDealiasing(analysis);
  const markers: RotationMarker[] = [];

  const couplets = Array.isArray(analysis.rotationCouplets) ? analysis.rotationCouplets : [];
  couplets.forEach((couplet, index) => {
    const marker = detectRotation(cleanInput({
      velocityDeltaKt: couplet.deltaVelocityKt ?? null,
      azimuthalShearS1: couplet.azimuthalShearS1 ?? null,
      gateToGateShearS1: couplet.azimuthalShearS1 ?? null,
      normalizedRotation: null,
      stormRelativeVelocityKt: null,
      lat: couplet.lat ?? 0,
      lon: couplet.lon ?? 0,
      rangeKm: couplet.rangeKm ?? 0,
      bearingDegrees: couplet.bearingDegrees ?? 0,
      elevationDegrees: couplet.elevationDegrees ?? null,
      radiusKm: couplet.diameterKm ?? undefined,
      dealiased: dealiasing.available,
      dealiasingQuality: dealiasing.quality,
      stormMotionCorrected: analysis.quality?.stormMotionCorrected === true,
      sampleCount: 5,
    }), options);
    if (marker) markers.push({ ...marker, id: `rotation-couplet-${index + 1}-${marker.classification.toLowerCase()}` });
  });

  const nrotPeaks = Array.isArray(analysis.nrotPeaks) ? analysis.nrotPeaks : [];
  nrotPeaks.forEach((peak, index) => {
    const magnitude = Math.abs(finiteOrNull(peak.nrot) ?? 0);
    if (magnitude < THRESHOLDS.minimumNormalizedRotation) return;
    const marker = detectRotation(cleanInput({
      velocityDeltaKt: null,
      stormRelativeVelocityKt: null,
      azimuthalShearS1: peak.azimuthalShearS1 ?? null,
      gateToGateShearS1: null,
      normalizedRotation: peak.nrot ?? null,
      lat: peak.lat ?? 0,
      lon: peak.lon ?? 0,
      rangeKm: peak.rangeKm ?? 0,
      bearingDegrees: peak.bearingDegrees ?? 0,
      elevationDegrees: peak.elevationDegrees ?? null,
      radiusKm: peak.diameterKm ?? undefined,
      dealiased: dealiasing.available,
      dealiasingQuality: dealiasing.quality,
      stormMotionCorrected: analysis.quality?.stormMotionCorrected === true,
      sampleCount: peak.sampleCount ?? undefined,
    }), options);
    if (marker) markers.push({ ...marker, id: `rotation-nrot-${index + 1}-${marker.classification.toLowerCase()}` });
  });

  // Merge nearby couplet and NROT markers so the map does not double-draw one
  // circulation at essentially the same range/bearing.
  const bearingDelta = (a: number, b: number) => {
    const diff = Math.abs(((a - b + 540) % 360) - 180);
    return Math.min(diff, 360 - diff);
  };
  const hasNearby = (list: RotationMarker[], marker: RotationMarker) =>
    list.some((existing) =>
      Math.abs(existing.rangeKm - marker.rangeKm) < 1.5
      && bearingDelta(existing.bearingDegrees, marker.bearingDegrees) < 2.4
    );
  const nearbyMarker = (list: RotationMarker[], marker: RotationMarker) =>
    list.find((existing) =>
      Math.abs(existing.rangeKm - marker.rangeKm) < 1.5
      && bearingDelta(existing.bearingDegrees, marker.bearingDegrees) < 2.4
    );

  const merged: RotationMarker[] = [];
  markers.sort((a, b) => b.strength - a.strength).forEach((marker) => {
    if (!hasNearby(merged, marker)) {
      merged.push(marker);
      return;
    }
    const target = nearbyMarker(merged, marker);
    if (!target) return;
    if (marker.strength > target.strength) {
      target.strength = marker.strength;
      target.classification = marker.classification;
      target.metrics = { ...target.metrics, ...marker.metrics };
    }
    target.whyFlagged = target.whyFlagged.concat(marker.whyFlagged.filter((entry) => target.whyFlagged.indexOf(entry) === -1));
  });

  return merged.slice(0, 12);
}

/** Build a rotation sample that can be trended across a later scan. */
export function rotationTrendSample(analysis: StormAnalysisLike | null | undefined): RotationTrendSample | null {
  const markers = rotationMarkersFromAnalysis(analysis);
  if (!markers.length) return null;
  const strongest = markers[0];
  return {
    at: (analysis as any)?.scanTime ?? Date.now(),
    velocityDeltaKt: strongest.metrics.velocityDeltaKt,
    azimuthalShearS1: strongest.metrics.azimuthalShearS1,
    normalizedRotation: strongest.metrics.normalizedRotation,
    lat: strongest.lat,
    lon: strongest.lon,
    radiusKm: strongest.radiusKm,
    strength: strongest.strength,
  };
}

/**
 * Build a track from observed history positions only. A track needs at least
 * two real samples; no interpolation, extrapolation, or motion vector is added.
 */
function buildTrack(
  strongest: RotationMarker | null,
  history: RotationTrendSample[] | undefined
): RotationTrackPoint[] {
  const points: RotationTrackPoint[] = [];
  if (Array.isArray(history)) {
    history
      .map((sample) => ({ sample, at: parseTime(sample?.at) }))
      .filter((entry): entry is { sample: RotationTrendSample; at: number } => entry.at !== null)
      .sort((a, b) => a.at - b.at)
      .forEach(({ sample, at }) => {
        const lat = finiteOrNull(sample.lat);
        const lon = finiteOrNull(sample.lon);
        if (lat === null || lon === null) return;
        points.push({
          at: sample.at,
          lat,
          lon,
          strength: finiteOrNull(sample.strength) ?? 0,
        });
      });
  }
  if (strongest) {
    const last = points[points.length - 1];
    if (!last || Math.abs(last.lat - strongest.lat) > 1e-4 || Math.abs(last.lon - strongest.lon) > 1e-4) {
      points.push({ at: 'current', lat: strongest.lat, lon: strongest.lon, strength: strongest.strength });
    }
  }
  return points;
}

/** Detect and organize rotation from a storm-analysis payload. */
export function assessStormRotation(
  analysis: StormAnalysisLike | null | undefined,
  options: RotationDetectionOptions = {}
): RotationDetectionResult {
  const markers = rotationMarkersFromAnalysis(analysis, options);
  const strongest = markers[0] ?? null;
  const unavailableInputs = strongest?.unavailableInputs
    ?? ['Storm-relative velocity', 'Gate-to-gate shear', 'NROT-style normalized rotation'];

  const historySamples = Array.isArray(options.history) ? options.history.length : 0;
  let trend: RotationTrendDirection = 'UNKNOWN';
  let trendDelta: number | null = null;
  if (options.rotationTrend?.direction) {
    trend = options.rotationTrend.direction;
    trendDelta = options.rotationTrend.delta ?? null;
  } else if (strongest && historySamples > 0) {
    const computed = trendFromHistory(strongest.strength, options.history);
    trend = computed.direction;
    trendDelta = computed.delta;
  }

  return {
    available: markers.length > 0,
    source: 'NOAA NEXRAD Level II',
    method:
      'Adjacent-radial velocity couplet screening and NROT-style normalized azimuthal shear are combined with fixed deterministic thresholds. No AI classification, no tornado probability, no EF estimate.',
    detector: 'DETERMINISTIC_ROTATION_DETECTION_ONLY',
    markers,
    strongest,
    unavailableInputs,
    thresholds: THRESHOLDS,
    historySamples,
    trend,
    trendDelta,
    rotationLevel: strongest ? rotationLevelForClassification(strongest.classification) : 0,
    rotationScore: strongest?.strength ?? 0,
    rotationTrend: trend,
    rotationConfidence: strongest?.confidence ?? 'LOW',
    track: buildTrack(strongest, options.history),
    disclaimer: ROTATION_DISCLAIMER,
  };
}

/** Minimal shape consumed by a future HSI engine. No probability/EF fields. */
export type RotationHsiInput = {
  rotationScore: number;
  rotationTrend: RotationTrendDirection;
  rotationConfidence: RotationConfidenceLevel;
};

/** Expose rotation fields for HSI integration without changing detection. */
export function rotationHsiFields(
  result: RotationDetectionResult | null | undefined
): RotationHsiInput {
  return {
    rotationScore: result?.rotationScore ?? 0,
    rotationTrend: result?.rotationTrend ?? 'UNKNOWN',
    rotationConfidence: result?.rotationConfidence ?? 'LOW',
  };
}

/** MapLibre-ready FeatureCollection for marker centers and rings. */
export function rotationMarkersGeoJson(result: RotationDetectionResult | null | undefined) {
  const pointFeatures = (result?.markers ?? []).map((marker) => ({
    type: 'Feature' as const,
    properties: {
      id: marker.id,
      classification: marker.classification,
      level: marker.level,
      label: `L${marker.level} ${marker.classification} ${marker.strength}`,
      strength: marker.strength,
      confidence: marker.confidence,
      trend: marker.trend,
      velocityDeltaKt: marker.metrics.velocityDeltaKt,
      azimuthalShearS1: marker.metrics.azimuthalShearS1,
      gateToGateShearS1: marker.metrics.gateToGateShearS1,
      normalizedRotation: marker.metrics.normalizedRotation,
      why: marker.whyFlagged.join(' '),
    },
    geometry: { type: 'Point' as const, coordinates: [marker.lon, marker.lat] },
  }));

  const ringFeatures = (result?.markers ?? []).map((marker) => ({
    type: 'Feature' as const,
    properties: {
      id: marker.id,
      classification: marker.classification,
      strength: marker.strength,
    },
    geometry: {
      type: 'Polygon' as const,
      coordinates: [ringCoordinates(marker.centerLon, marker.centerLat, marker.radiusKm)],
    },
  }));

  // Phase 18 names the ring fill a rotation polygon. It is the same closed
  // geometry, exposed under both names so callers can use either label.
  const polygons = { type: 'FeatureCollection' as const, features: ringFeatures };

  const trackPoints = (result?.track ?? []).filter((point) => Number.isFinite(point.lat) && Number.isFinite(point.lon));
  const tracks = {
    type: 'FeatureCollection' as const,
    features: trackPoints.length >= 2
      ? [{
          type: 'Feature' as const,
          properties: {
            levels: (result?.markers ?? []).map((marker) => marker.level),
            strongestLevel: result?.rotationLevel ?? 0,
          },
          geometry: {
            type: 'LineString' as const,
            coordinates: trackPoints.map((point) => [point.lon, point.lat]),
          },
        }]
      : [],
  };

  return {
    points: { type: 'FeatureCollection' as const, features: pointFeatures },
    rings: { type: 'FeatureCollection' as const, features: ringFeatures },
    polygons,
    tracks,
  };
}

function ringCoordinates(lon: number, lat: number, radiusKm: number, steps = 36): Array<[number, number]> {
  const angular = Math.max(radiusKm, 0.1) / 6371.0088;
  const lat1 = lat * (Math.PI / 180);
  const lon1 = lon * (Math.PI / 180);
  const coordinates: Array<[number, number]> = [];
  for (let i = 0; i <= steps; i++) {
    const bearing = (i / steps) * 2 * Math.PI;
    const lat2 = Math.asin(Math.sin(lat1) * Math.cos(angular) + Math.cos(lat1) * Math.sin(angular) * Math.cos(bearing));
    const lon2 = lon1 + Math.atan2(
      Math.sin(bearing) * Math.sin(angular) * Math.cos(lat1),
      Math.cos(angular) - Math.sin(lat1) * Math.sin(lat2)
    );
    coordinates.push([Number((((lon2 * 180) / Math.PI + 540) % 360) - 180), Number((lat2 * 180) / Math.PI)]);
  }
  return coordinates;
}