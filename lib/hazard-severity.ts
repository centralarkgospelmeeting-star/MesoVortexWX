/**
 * Hazard Severity Index (HSI) — deterministic, explainable hazard scoring.
 *
 * HSI is a contextual assessment of weather risk, not a warning count, not a
 * tornado detector, not an EF-rating forecast, and not machine learning. The
 * same inputs always produce the same output. Every point in the score is
 * attributable to a named factor with a visible value and detail string.
 *
 * This module performs no network requests and never invents a missing value.
 * Callers supply structured inputs from already-verified app sources. Missing
 * categories contribute zero and reduce confidence; they are never reweighted
 * into a higher score.
 *
 * Category weights (fixed, never renormalized):
 *   Environment       30%
 *   Radar             30%
 *   Ground truth      20%
 *   Official signals  10%
 *   Population impact 10%
 */

export type HsiScaleId = 'national' | 'regional' | 'state' | 'local' | 'custom';

export const HSI_SCALES: readonly { id: HsiScaleId; label: string; example: string }[] = [
  { id: 'national', label: 'National', example: 'United States HSI' },
  { id: 'regional', label: 'Regional', example: 'Central Plains HSI' },
  { id: 'state', label: 'State', example: 'Arkansas HSI' },
  { id: 'local', label: 'Local', example: 'Pulaski County HSI' },
  { id: 'custom', label: 'Custom', example: 'Custom operational area HSI' },
];

export type IntensityBand = {
  min: number;
  max: number;
  label: string;
  color: string;
  text: string;
};

/**
 * Requested HSI classification scale. Bands are inclusive integer ranges.
 * A fractional score is rounded to the nearest integer before classification.
 */
export const HSI_BANDS: readonly IntensityBand[] = [
  { min: 0, max: 5, label: 'Quiet', color: '#22c55e', text: 'text-emerald-300' },
  { min: 6, max: 15, label: 'Low Impact', color: '#84cc16', text: 'text-lime-300' },
  { min: 16, max: 30, label: 'Elevated', color: '#38bdf8', text: 'text-sky-300' },
  { min: 31, max: 50, label: 'Significant', color: '#eab308', text: 'text-yellow-300' },
  { min: 51, max: 70, label: 'Major Event', color: '#f97316', text: 'text-orange-300' },
  { min: 71, max: 85, label: 'Dangerous', color: '#ef4444', text: 'text-red-300' },
  { min: 86, max: 95, label: 'Extreme', color: '#dc2626', text: 'text-red-200' },
  { min: 96, max: 100, label: 'Catastrophic', color: '#7f1d1d', text: 'text-red-100' },
] as const;

/** Backwards-compatible band export; HSI_BANDS is canonical. */
export const WEATHER_INTENSITY_BANDS = HSI_BANDS;

export type HsiCategory = 'environment' | 'radar' | 'reports' | 'official' | 'impact';

export const HSI_CATEGORY_WEIGHTS: Record<HsiCategory, number> = {
  environment: 0.30,
  radar: 0.30,
  reports: 0.20,
  official: 0.10,
  impact: 0.10,
};

/** Public alias used by reports and future dashboards. */
export const HSI_WEIGHTS = HSI_CATEGORY_WEIGHTS;

export type HsiConfidence = 'LOW' | 'MEDIUM' | 'HIGH';
export type HsiTrendDirection = 'RISING' | 'STEADY' | 'FALLING' | 'UNKNOWN';
export type HsiFactorEffect = 'POSITIVE' | 'NEGATIVE' | 'NEUTRAL';

export type IntensityAlert = {
  event: string;
  category: string;
  severity?: string;
  areaDesc?: string;
  wfo?: string;
  geometry?: any;
  headline?: string;
  description?: string;
  parameters?: Record<string, unknown>;
  sent?: string | null;
};

export type RadarIntensityInput = {
  available: boolean;
  scanTime?: string | null;
  maxReflectivityDbz?: number | null;
  gatesAtLeast50Dbz?: number | null;
  maxCoupletDeltaKt?: number | null;
  maxShearS1?: number | null;
  maxNrot?: number | null;
  /** Rotational velocity in knots, when the caller has it. */
  maxRotationKt?: number | null;
  minRhohv?: number | null;
  /** Verified debris signature. Null/undefined means not assessed. */
  tdsDetected?: boolean | null;
  /** Verified hail signature. Null/undefined means not assessed. */
  hailSignature?: boolean | null;
  maxEchoTopKft?: number | null;
  /**
   * Phase 18 rotation detection fields, reserved for future HSI scoring.
   * rotationScore is a deterministic 0-100 detection strength, never a
   * tornado or EF probability.
   */
  rotationScore?: number | null;
  rotationTrend?: HsiTrendDirection | null;
  rotationConfidence?: HsiConfidence | null;
};

export type LightningIntensityInput = {
  available: boolean;
  flashCount?: number | null;
  minutes?: number | null;
};

export type OutlookIntensityInput = {
  available: boolean;
  category?: string | null;
  day?: string | null;
};

export type EnvironmentIntensityInput = {
  available?: boolean;
  capeJkg?: number | null;
  cinJkg?: number | null;
  effectiveShearKt?: number | null;
  shear06Kt?: number | null;
  srh01M2S2?: number | null;
  stp?: number | null;
  ehi?: number | null;
  lclM?: number | null;
  observedAt?: string | null;
};

export type GroundTruthIntensityInput = {
  available?: boolean;
  tornadoReports?: number | null;
  hailReports?: number | null;
  windReports?: number | null;
  floodReports?: number | null;
  damageReports?: number | null;
  windowMinutes?: number | null;
};

export type PopulationImpactInput = {
  available?: boolean;
  densityPerKm2?: number | null;
  exposedPopulation?: number | null;
  schools?: number | null;
  hospitals?: number | null;
  nursingFacilities?: number | null;
  criticalInfrastructure?: number | null;
};

export type HsiHistoryPoint = {
  score: number;
  at: string;
};

export type HsiInput = {
  scale?: HsiScaleId;
  areaLabel?: string | null;
  radar?: RadarIntensityInput | null;
  alerts?: IntensityAlert[];
  /** True when the alert feed was fetched successfully, including a true zero. */
  alertsAvailable?: boolean | null;
  mcds?: unknown[] | null;
  lightning?: LightningIntensityInput | null;
  outlook?: OutlookIntensityInput | null;
  fireWeatherOutlook?: OutlookIntensityInput | null;
  ero?: OutlookIntensityInput | null;
  environment?: EnvironmentIntensityInput | null;
  reports?: GroundTruthIntensityInput | null;
  population?: PopulationImpactInput | null;
  history?: HsiHistoryPoint[] | null;
  /** Reference time for deterministic trend/recency calculation. */
  now?: string | number | null;
  /** Age of the freshest primary input, in minutes. */
  recencyMinutes?: number | null;

  /** Legacy flat environment inputs. */
  cape?: number | null;
  cin?: number | null;
  shear?: number | null;
  shear06Kt?: number | null;
  effectiveShearKt?: number | null;
  srh?: number | null;
  stp?: number | null;
  ehi?: number | null;
  lclM?: number | null;

  /** Existing SPC probability inputs. */
  tornadoProbability?: number | null;
  hailProbability?: number | null;
  windProbability?: number | null;
  flashFloodRisk?: string | null;
  winterImpact?: string | null;
  tropicalImpact?: string | null;
  /** Legacy population exposure; prefer the structured population input. */
  populationExposure?: number | null;
};

export type HsiFactor = {
  id: string;
  category: HsiCategory;
  label: string;
  effect: HsiFactorEffect;
  value: number | string | boolean | null;
  detail: string;
  /** Contribution to the category score. Negative values reduce the category. */
  points: number;
  source: string;
};

export type IntensityContributor = {
  id: string;
  label: string;
  detail: string;
  source: string;
  points: number;
};

export type HsiSubscores = {
  environment: number | null;
  radar: number | null;
  reports: number | null;
  official: number | null;
  impact: number | null;
};

export type HsiConfidenceDetail = {
  score: number;
  level: HsiConfidence;
  components: {
    completeness: number | null;
    agreement: number | null;
    recency: number | null;
  };
  caps: string[];
};

export type HsiTrendWindow = {
  windowMinutes: 15 | 30 | 60;
  delta: number | null;
  direction: HsiTrendDirection;
  sampleAt: string | null;
};

export type HsiTrendDetails = {
  m15: HsiTrendWindow;
  m30: HsiTrendWindow;
  m60: HsiTrendWindow;
};

export type HsiResult = {
  score: number | null;
  level: string;
  band: IntensityBand | null;
  bandLabel: string;
  confidence: HsiConfidence;
  /** Numeric confidence 0–1 retained for existing callers. */
  confidenceScore: number;
  confidenceDetail: HsiConfidenceDetail;
  dataIncomplete: boolean;
  dataCompleteness: number;
  contributors: IntensityContributor[];
  factors: HsiFactor[];
  reasons: string[];
  unavailable: string[];
  summary: string;
  sourceCount: number;
  areaCount: number;
  subscores: HsiSubscores;
  /** Explicit named category outputs required by the deterministic model. */
  environmentScore: number | null;
  radarScore: number | null;
  reportScore: number | null;
  officialScore: number | null;
  impactScore: number | null;
  weights: Record<HsiCategory, number>;
  trend: HsiTrendDirection;
  trendDetails: HsiTrendDetails;
  nearTermHazardScore: number | null;
};

type ScoredCategory = {
  score: number | null;
  available: boolean;
  coverage: number;
  usable: number;
  total: number;
  factors: HsiFactor[];
  missing: string[];
};

const finite = (value: unknown): number | null =>
  typeof value === 'number' && Number.isFinite(value) ? value : null;

const clamp = (value: number, min = 0, max = 100): number =>
  Math.min(max, Math.max(min, value));

const round1 = (value: number): number => Math.round(value * 10) / 10;

const maxValues = (values: Array<number | null>): number | null => {
  const valid = values.filter((v): v is number => v !== null);
  return valid.length ? Math.max(...valid) : null;
};

const minValues = (values: Array<number | null>): number | null => {
  const valid = values.filter((v): v is number => v !== null);
  return valid.length ? Math.min(...valid) : null;
};

const DATA_INCOMPLETE = 'DATA INCOMPLETE';
const TREND_STEADY_THRESHOLD = 3;

export function hsiBandForScore(score: number | null): IntensityBand | null {
  if (score === null || !Number.isFinite(score)) return null;
  const rounded = Math.round(score);
  if (rounded < 0 || rounded > 100) return null;
  return HSI_BANDS.find((band) => rounded >= band.min && rounded <= band.max) ?? null;
}

/** Backwards-compatible band lookup. */
export const bandForScore = hsiBandForScore;

const EFFECT = (points: number, limiting = false): HsiFactorEffect =>
  points > 0 ? 'POSITIVE' : points < 0 || limiting ? 'NEGATIVE' : 'NEUTRAL';

function pushFactor(
  list: HsiFactor[],
  category: HsiCategory,
  factor: Omit<HsiFactor, 'category'>
): void {
  list.push({ ...factor, category });
}

function categoryResult(
  total: number,
  factors: HsiFactor[],
  missing: string[],
  usable: number
): ScoredCategory {
  const score = usable > 0
    ? clamp(Math.round(factors.reduce((sum, item) => sum + item.points, 0)))
    : null;
  return {
    score,
    available: score !== null,
    coverage: total > 0 ? Math.min(1, usable / total) : 0,
    usable,
    total,
    factors,
    missing,
  };
}

/* ------------------------------------------------------------------ */
/* Environment: 30%                                                    */
/* ------------------------------------------------------------------ */

function environmentScore(input: HsiInput): ScoredCategory {
  const env = input.environment;
  const cape = finite(env?.capeJkg) ?? finite(input.cape);
  const cin = finite(env?.cinJkg) ?? finite(input.cin);
  const effectiveShear = finite(env?.effectiveShearKt) ?? finite(input.effectiveShearKt);
  const shear06 = finite(env?.shear06Kt) ?? finite(input.shear06Kt) ?? finite(input.shear);
  const srh = finite(env?.srh01M2S2) ?? finite(input.srh);
  const stp = finite(env?.stp) ?? finite(input.stp);
  const ehi = finite(env?.ehi) ?? finite(input.ehi);
  const lcl = finite(env?.lclM) ?? finite(input.lclM);

  const factors: HsiFactor[] = [];
  const missing: string[] = [];
  let usable = 0;

  if (cape !== null) {
    usable += 1;
    const points = cape >= 4000 ? 35 : cape >= 3000 ? 29 : cape >= 2000 ? 22 : cape >= 1000 ? 14 : cape >= 500 ? 7 : 0;
    pushFactor(factors, 'environment', {
      id: 'cape',
      label: 'CAPE',
      effect: EFFECT(points, points === 0),
      value: cape,
      detail: `CAPE ${Math.round(cape).toLocaleString()} J/kg${points === 0 ? '; weak buoyancy' : ''}`,
      points,
      source: 'Observed sounding',
    });
  } else missing.push('CAPE');

  if (cin !== null) {
    usable += 1;
    const magnitude = Math.abs(cin);
    // CIN is a limiter. Weak inhibition is neutral, not a hazard by itself;
    // strong inhibition reduces the environment score.
    const points = magnitude <= 50 ? 0 : magnitude <= 100 ? -2 : magnitude <= 150 ? -4 : -8;
    pushFactor(factors, 'environment', {
      id: 'cin',
      label: 'CIN',
      effect: points < 0 ? 'NEGATIVE' : 'NEUTRAL',
      value: cin,
      detail: `CIN ${Math.round(cin)} J/kg${magnitude > 150 ? '; strong inhibition' : magnitude > 100 ? '; inhibiting' : ''}`,
      points,
      source: 'Observed sounding',
    });
  } else missing.push('CIN');

  if (effectiveShear !== null || shear06 !== null) {
    usable += 1;
    const shear = effectiveShear ?? shear06 ?? 0;
    const label = effectiveShear !== null ? 'Effective shear' : 'Deep-layer shear';
    const points = shear >= 60 ? 20 : shear >= 50 ? 18 : shear >= 40 ? 16 : shear >= 30 ? 12 : shear >= 20 ? 6 : 0;
    pushFactor(factors, 'environment', {
      id: effectiveShear !== null ? 'effective-shear' : 'deep-layer-shear',
      label,
      effect: EFFECT(points, points === 0),
      value: shear,
      detail: `${label} ${Math.round(shear)} kt${points === 0 ? '; weak shear' : ''}`,
      points,
      source: effectiveShear !== null ? 'Observed sounding' : 'Observed sounding (0–6 km)',
    });
  } else missing.push('Effective shear');

  if (srh !== null) {
    usable += 1;
    const points = srh >= 400 ? 15 : srh >= 250 ? 14 : srh >= 150 ? 12 : srh >= 100 ? 9 : srh >= 50 ? 5 : 0;
    pushFactor(factors, 'environment', {
      id: 'srh',
      label: 'SRH',
      effect: EFFECT(points, points === 0),
      value: srh,
      detail: `0–1 km SRH ${Math.round(srh).toLocaleString()} m²/s²${points === 0 ? '; weak low-level rotation' : ''}`,
      points,
      source: 'Observed sounding',
    });
  } else missing.push('SRH');

  if (stp !== null) {
    usable += 1;
    const points = stp >= 4 ? 20 : stp >= 3 ? 18 : stp >= 2 ? 15 : stp >= 1 ? 10 : stp >= 0.5 ? 5 : 0;
    pushFactor(factors, 'environment', {
      id: 'stp',
      label: 'STP',
      effect: EFFECT(points, points === 0),
      value: stp,
      detail: `STP ${round1(stp)}${points === 0 ? '; below significant threshold' : ''}`,
      points,
      source: 'Observed sounding',
    });
  } else missing.push('STP');

  if (ehi !== null) {
    usable += 1;
    const points = ehi >= 5 ? 5 : ehi >= 3 ? 4 : ehi >= 2 ? 3 : ehi >= 1 ? 2 : ehi >= 0.5 ? 1 : 0;
    pushFactor(factors, 'environment', {
      id: 'ehi',
      label: 'EHI',
      effect: EFFECT(points, points === 0),
      value: ehi,
      detail: `EHI ${round1(ehi)}${points === 0 ? '; weak energy-helicity overlap' : ''}`,
      points,
      source: 'Observed sounding',
    });
  } else missing.push('EHI');

  if (lcl !== null) {
    usable += 1;
    const points = lcl <= 800 ? 5 : lcl <= 1000 ? 4 : lcl <= 1200 ? 3 : lcl <= 1500 ? 2 : lcl <= 2000 ? 1 : 0;
    pushFactor(factors, 'environment', {
      id: 'lcl',
      label: 'LCL',
      effect: EFFECT(points, points === 0),
      value: lcl,
      detail: `LCL ${Math.round(lcl).toLocaleString()} m${points === 0 ? '; high cloud base' : ''}`,
      points,
      source: 'Observed sounding',
    });
  } else missing.push('LCL');

  return categoryResult(7, factors, missing, usable);
}

/* ------------------------------------------------------------------ */
/* Radar: 30%                                                          */
/* ------------------------------------------------------------------ */

function radarScore(input: HsiInput): ScoredCategory {
  const radar = input.radar;
  if (!radar?.available) {
    return {
      score: null,
      available: false,
      coverage: 0,
      usable: 0,
      total: 9,
      factors: [],
      missing: ['Reflectivity', 'Velocity', 'Rotation', 'Gate-to-gate shear', 'Debris signature', 'Hail signature', 'Echo tops'],
    };
  }

  const factors: HsiFactor[] = [];
  const missing: string[] = [];
  let usable = 0;

  const dbz = finite(radar.maxReflectivityDbz);
  if (dbz !== null) {
    usable += 1;
    const points = dbz >= 65 ? 20 : dbz >= 60 ? 16 : dbz >= 55 ? 12 : dbz >= 50 ? 8 : dbz >= 40 ? 4 : 0;
    pushFactor(factors, 'radar', {
      id: 'reflectivity',
      label: 'Reflectivity',
      effect: EFFECT(points, points === 0),
      value: dbz,
      detail: `Max ${Math.round(dbz)} dBZ${points === 0 ? '; below severe threshold' : ''}`,
      points,
      source: 'NEXRAD Level II',
    });
  } else missing.push('Reflectivity');

  const gates50 = finite(radar.gatesAtLeast50Dbz);
  if (gates50 !== null) {
    usable += 1;
    const points = gates50 >= 500 ? 6 : gates50 >= 100 ? 5 : gates50 >= 1 ? 3 : 0;
    pushFactor(factors, 'radar', {
      id: 'reflectivity-depth',
      label: 'Strong echo coverage',
      effect: EFFECT(points, points === 0),
      value: gates50,
      detail: `${Math.round(gates50).toLocaleString()} gates ≥ 50 dBZ`,
      points,
      source: 'NEXRAD Level II',
    });
  } else missing.push('Reflectivity coverage');

  const deltaV = finite(radar.maxCoupletDeltaKt);
  if (deltaV !== null) {
    usable += 1;
    const points = deltaV >= 70 ? 18 : deltaV >= 50 ? 15 : deltaV >= 35 ? 10 : deltaV >= 20 ? 5 : 0;
    pushFactor(factors, 'radar', {
      id: 'couplet',
      label: 'Velocity couplet',
      effect: EFFECT(points, points === 0),
      value: deltaV,
      detail: `Peak ΔV ${Math.round(deltaV)} kt; screening only`,
      points,
      source: 'NEXRAD Level II',
    });
  } else missing.push('Velocity couplet');

  const shear = finite(radar.maxShearS1);
  if (shear !== null) {
    usable += 1;
    const points = shear >= 0.01 ? 14 : shear >= 0.005 ? 8 : shear >= 0.002 ? 3 : 0;
    pushFactor(factors, 'radar', {
      id: 'gate-to-gate-shear',
      label: 'Gate-to-gate shear',
      effect: EFFECT(points, points === 0),
      value: shear,
      detail: `${shear.toFixed(4)} s⁻¹; adjacent-radial estimate`,
      points,
      source: 'NEXRAD Level II',
    });
  } else missing.push('Gate-to-gate shear');

  const rotationKt = finite(radar.maxRotationKt);
  const nrot = finite(radar.maxNrot);
  if (rotationKt !== null) {
    usable += 1;
    const points = rotationKt >= 60 ? 12 : rotationKt >= 40 ? 8 : rotationKt >= 25 ? 4 : 0;
    pushFactor(factors, 'radar', {
      id: 'rotation',
      label: 'Rotation strength',
      effect: EFFECT(points, points === 0),
      value: rotationKt,
      detail: `Peak rotation ${Math.round(rotationKt)} kt`,
      points,
      source: 'NEXRAD Level II',
    });
  } else if (nrot !== null) {
    usable += 1;
    const magnitude = Math.abs(nrot);
    const points = magnitude >= 2.5 ? 12 : magnitude >= 1 ? 8 : magnitude >= 0.5 ? 4 : 0;
    pushFactor(factors, 'radar', {
      id: 'rotation',
      label: 'Rotation strength',
      effect: EFFECT(points, points === 0),
      value: nrot,
      detail: `Normalized rotation ${nrot >= 0 ? '+' : ''}${nrot.toFixed(2)}; research aid`,
      points,
      source: 'NEXRAD Level II',
    });
  } else missing.push('Rotation');

  if (typeof radar.tdsDetected === 'boolean') {
    usable += 1;
    const points = radar.tdsDetected ? 18 : 0;
    pushFactor(factors, 'radar', {
      id: 'tds',
      label: 'Debris signature',
      effect: radar.tdsDetected ? 'POSITIVE' : 'NEGATIVE',
      value: radar.tdsDetected,
      detail: radar.tdsDetected ? 'Debris signature present in verified radar analysis' : 'No debris signature observed',
      points,
      source: 'NEXRAD Level II',
    });
  } else missing.push('Debris signature');

  if (typeof radar.hailSignature === 'boolean') {
    usable += 1;
    const points = radar.hailSignature ? 6 : 0;
    pushFactor(factors, 'radar', {
      id: 'hail-signature',
      label: 'Hail signature',
      effect: radar.hailSignature ? 'POSITIVE' : 'NEUTRAL',
      value: radar.hailSignature,
      detail: radar.hailSignature ? 'Hail signature present in verified radar analysis' : 'No hail signature in available radar analysis',
      points,
      source: 'NEXRAD Level II',
    });
  } else missing.push('Hail signature');

  const echoTop = finite(radar.maxEchoTopKft);
  if (echoTop !== null) {
    usable += 1;
    const points = echoTop >= 60 ? 4 : echoTop >= 50 ? 3 : echoTop >= 40 ? 2 : echoTop >= 30 ? 1 : 0;
    pushFactor(factors, 'radar', {
      id: 'echo-tops',
      label: 'Echo tops',
      effect: EFFECT(points, points === 0),
      value: echoTop,
      detail: `Max echo top ${Math.round(echoTop)} kft`,
      points,
      source: 'NEXRAD Level II',
    });
  } else missing.push('Echo tops');

  const rhohv = finite(radar.minRhohv);
  if (rhohv !== null) {
    usable += 1;
    const points = rhohv < 0.8 ? 2 : rhohv < 0.9 ? 1 : 0;
    pushFactor(factors, 'radar', {
      id: 'rhohv',
      label: 'Correlation coefficient',
      effect: rhohv < 0.9 ? 'POSITIVE' : 'NEUTRAL',
      value: rhohv,
      detail: `Min CC ${rhohv.toFixed(2)}${rhohv < 0.9 ? '; mixed or non-meteorological targets possible' : ''}`,
      points,
      source: 'NEXRAD Level II',
    });
  } else missing.push('Correlation coefficient');

  return categoryResult(9, factors, missing, usable);
}

/* ------------------------------------------------------------------ */
/* Ground truth: 20%                                                   */
/* ------------------------------------------------------------------ */

function reportsScore(input: HsiInput): ScoredCategory {
  const reports = input.reports;
  if (!reports || reports.available === false) {
    return {
      score: null,
      available: false,
      coverage: 0,
      usable: 0,
      total: 5,
      factors: [],
      missing: ['Tornado reports', 'Hail reports', 'Wind reports', 'Flood reports', 'Damage reports'],
    };
  }

  const window = finite(reports.windowMinutes);
  const windowLabel = window === null ? 'recent window' : `${Math.round(window)} min`;
  const factors: HsiFactor[] = [];
  const missing: string[] = [];
  let usable = 0;

  const addReport = (
    id: string,
    label: string,
    value: number | null,
    tiers: Array<[number, number]>
  ) => {
    if (value === null) {
      missing.push(label);
      return;
    }
    usable += 1;
    let points = 0;
    for (const [at, p] of tiers) { if (value >= at) { points = p; break; } }
    pushFactor(factors, 'reports', {
      id,
      label,
      effect: value > 0 ? 'POSITIVE' : 'NEUTRAL',
      value,
      detail: `${Math.round(value)} ${label.toLowerCase()} in ${windowLabel}`,
      points,
      source: 'NWS local storm reports',
    });
  };

  addReport('report-tornado', 'Tornado reports', finite(reports.tornadoReports), [
    [6, 40], [3, 32], [2, 25], [1, 15],
  ]);
  addReport('report-hail', 'Hail reports', finite(reports.hailReports), [
    [11, 18], [6, 14], [3, 10], [1, 5],
  ]);
  addReport('report-wind', 'Wind reports', finite(reports.windReports), [
    [11, 16], [6, 12], [3, 9], [1, 5],
  ]);
  addReport('report-flood', 'Flood reports', finite(reports.floodReports), [
    [11, 12], [6, 10], [3, 7], [1, 4],
  ]);
  addReport('report-damage', 'Damage reports', finite(reports.damageReports), [
    [11, 14], [6, 12], [3, 9], [1, 5],
  ]);

  return categoryResult(5, factors, missing, usable);
}

/* ------------------------------------------------------------------ */
/* Official signals: 10%                                               */
/* ------------------------------------------------------------------ */

/**
 * Phase 19: official CAP event codes, matched **exactly** against the structured
 * `event` field.
 *
 * This is a fixed taxonomy lookup, not recognition. Headlines, event
 * descriptions and CAP parameters are never parsed, and no regex is matched
 * against the event string, so an alert's meaning comes only from the
 * structured field NWS published — never from what a sentence happens to say.
 *
 * Escalation between tiers uses the structured `severity` field only.
 */
export type HsiOfficialFamily = 'tornado' | 'severe' | 'flood';
export type HsiOfficialProduct = 'warning' | 'watch';
export type HsiOfficialTier = 'emergency' | 'ordinary';

export type HsiCapEventCode = {
  /** Exact CAP event value, compared case-insensitively after trimming. */
  code: string;
  family: HsiOfficialFamily;
  product: HsiOfficialProduct;
  /** `emergency` is the top tier of a family; `ordinary` is the routine product. */
  tier: HsiOfficialTier;
  /** Points contributed to the official category (warnings only). */
  points: number;
  /** Human label used in scores and reasons. */
  label: string;
};

export const HSI_CAP_EVENT_CODES: readonly HsiCapEventCode[] = [
  // Tornado family.
  { code: 'Tornado Emergency', family: 'tornado', product: 'warning', tier: 'emergency', points: 30, label: 'Tornado Emergency' },
  { code: 'PDS Tornado Warning', family: 'tornado', product: 'warning', tier: 'ordinary', points: 24, label: 'PDS Tornado Warning' },
  { code: 'Tornado Warning', family: 'tornado', product: 'warning', tier: 'ordinary', points: 16, label: 'Tornado Warning' },
  { code: 'Tornado Watch', family: 'tornado', product: 'warning', tier: 'ordinary', points: 6, label: 'Tornado Watch' },
  // Severe thunderstorm family.
  { code: 'Severe Thunderstorm Warning', family: 'severe', product: 'warning', tier: 'ordinary', points: 8, label: 'Severe Thunderstorm Warning' },
  { code: 'Destructive Severe Thunderstorm Warning', family: 'severe', product: 'warning', tier: 'emergency', points: 14, label: 'Destructive Severe Thunderstorm Warning' },
  { code: 'Severe Thunderstorm Watch', family: 'severe', product: 'warning', tier: 'ordinary', points: 4, label: 'Severe Thunderstorm Watch' },
  // Flash flood family.
  { code: 'Flash Flood Emergency', family: 'flood', product: 'warning', tier: 'emergency', points: 14, label: 'Flash Flood Emergency' },
  { code: 'Flash Flood Warning', family: 'flood', product: 'warning', tier: 'ordinary', points: 8, label: 'Flash Flood Warning' },
  { code: 'Flash Flood Watch', family: 'flood', product: 'warning', tier: 'ordinary', points: 3, label: 'Flash Flood Watch' },
] as const;

/** Points for a warning outside the three named families. */
export const HSI_OTHER_WARNING_POINTS = 3;

/**
 * Resolve a structured CAP event value to its code. Returns null for anything
 * not in the fixed table, which keeps unrecognized codes from being scored by
 * string heuristics.
 */
export function hsiCapEventFor(event: string | null | undefined): HsiCapEventCode | null {
  if (typeof event !== 'string') return null;
  const key = event.trim().toLowerCase();
  if (!key) return null;
  return HSI_CAP_EVENT_CODES.find((entry) => entry.code.toLowerCase() === key) ?? null;
}

/** Structured severity escalation: only the CAP severity field is consulted. */
export function hsiSeverityRank(severity: string | null | undefined): number {
  switch (String(severity || '').trim().toLowerCase()) {
    case 'extreme': return 3;
    case 'severe': return 2;
    case 'moderate': return 1;
    default: return 0;
  }
}

function outlookPoints(category: string | null | undefined, map: Record<string, number>): number {
  if (!category) return 0;
  return map[category.trim().toUpperCase()] ?? 0;
}

const SPC_POINTS: Record<string, number> = { HIGH: 16, MDT: 12, ENH: 8, SLGT: 5, MRGL: 2, TSTM: 1 };
const FIRE_POINTS: Record<string, number> = { EXTREME: 8, CRITICAL: 6, ELEVATED: 3 };
const ERO_POINTS: Record<string, number> = { HIGH: 8, MDT: 6, SLGT: 4, MRGL: 2 };

function officialScore(input: HsiInput): ScoredCategory {
  const alerts = Array.isArray(input.alerts) ? input.alerts : [];
  const alertsKnown = input.alertsAvailable === true || alerts.length > 0;
  const factors: HsiFactor[] = [];
  const missing: string[] = [];
  let usable = 0;

  const warnings = alerts.filter((alert) => String(alert.category).toLowerCase() === 'warning');
  const watches = alerts.filter((alert) => String(alert.category).toLowerCase() === 'watch');

  /*
   * Phase 19: official signals are scored from the structured CAP taxonomy
   * only. Each alert is resolved by exact event code, and tier escalation uses
   * the structured severity field. Free text is never read, so an alert cannot
   * be upgraded by what its headline or description happens to say.
   */
  /**
   * Score a hazard family from the structured CAP codes only. The returned label
   * is the label of the code that actually matched, so the factor always names
   * the alert NWS published.
   */
  const familyPoints = (family: HsiOfficialFamily): { points: number; label: string } | null => {
    const matches = warnings
      .map((alert) => hsiCapEventFor(alert.event))
      .filter((code): code is HsiCapEventCode => code !== null && code.family === family && code.product === 'warning');
    if (matches.length === 0) return null;
    // Emergency tier is an exact code (e.g. Tornado Emergency). A structured
    // severity of Extreme escalates an ordinary warning into its family's top
    // tier — the only structured escalation signal this engine consults.
    const emergencyCode = matches.find((code) => code.tier === 'emergency');
    if (emergencyCode) return { points: emergencyCode.points, label: emergencyCode.label };
    const best = matches.reduce((top, code) => (code.points > top.points ? code : top));
    const escalated = warnings.some(
      (alert) => hsiCapEventFor(alert.event)?.family === family && hsiSeverityRank(alert.severity) >= 3
    );
    if (escalated) {
      const top = HSI_CAP_EVENT_CODES.filter((entry) => entry.family === family && entry.tier === 'emergency')
        .sort((a, b) => b.points - a.points)[0];
      if (top) return { points: top.points, label: top.label };
    }
    return { points: best.points, label: best.label };
  };

  const familyAlert = (family: HsiOfficialFamily): IntensityAlert | undefined =>
    warnings.find((alert) => hsiCapEventFor(alert.event)?.family === family);

  const familyWatch = (family: HsiOfficialFamily): IntensityAlert | undefined =>
    watches.find((alert) => hsiCapEventFor(alert.event)?.family === family && hsiCapEventFor(alert.event)!.product === 'warning');

  const families: HsiOfficialFamily[] = ['tornado', 'severe', 'flood'];
  const scoredFamilies: Array<{ family: HsiOfficialFamily; points: number; label: string }> = [];
  for (const family of families) {
    const scored = familyPoints(family);
    if (scored === null) continue;
    scoredFamilies.push({ family, points: scored.points, label: scored.label });
    usable += 1;
    const alert = familyAlert(family);
    pushFactor(factors, 'official', {
      id: family === 'tornado' ? 'official-tornado' : family === 'severe' ? 'official-severe' : 'official-flood',
      label: scored.label,
      effect: 'POSITIVE',
      value: scored.label,
      detail: `${alert?.event || scored.label}${alert?.areaDesc ? ` — ${alert.areaDesc}` : ''}`,
      points: scored.points,
      source: 'NWS alerts (structured CAP event code)',
    });
  }

  for (const family of families) {
    if (scoredFamilies.some((scored) => scored.family === family)) continue;
    if (!alertsKnown) continue;
    const watch = familyWatch(family);
    if (!watch) continue;
    usable += 1;
    const code = hsiCapEventFor(watch.event)!;
    pushFactor(factors, 'official', {
      id: `${family === 'tornado' ? 'official-tornado' : family === 'severe' ? 'official-severe' : 'official-flood'}-watch`,
      label: code.label,
      effect: 'POSITIVE',
      value: watch.event,
      detail: watch.areaDesc || `${code.label} in scope`,
      points: code.points,
      source: 'NWS alerts (structured CAP event code)',
    });
  }

  if (alertsKnown) {
    usable += 1;
    const otherWarnings = warnings.filter((alert) => hsiCapEventFor(alert.event) === null);
    if (otherWarnings.length > 0) {
      pushFactor(factors, 'official', {
        id: 'official-other',
        label: 'Other NWS warning',
        effect: 'POSITIVE',
        value: otherWarnings[0].event,
        detail: `${otherWarnings.length} other warning${otherWarnings.length === 1 ? '' : 's'} in scope`,
        points: 3,
        source: 'NWS alerts',
      });
    } else if (warnings.length === 0 && watches.length === 0) {
      pushFactor(factors, 'official', {
        id: 'official-none',
        label: 'No active NWS warnings',
        effect: 'NEUTRAL',
        value: 0,
        detail: 'Alert feed returned successfully with no active warnings in scope',
        points: 0,
        source: 'NWS alerts',
      });
    }
  } else {
    missing.push('NWS warnings');
  }

  const outlook = input.outlook;
  if (outlook?.available && outlook.category) {
    usable += 1;
    const points = outlookPoints(outlook.category, SPC_POINTS);
    pushFactor(factors, 'official', {
      id: 'official-spc-outlook',
      label: 'SPC categorical outlook',
      effect: EFFECT(points, points === 0),
      value: outlook.category,
      detail: `Day ${outlook.day || '1'} ${outlook.category.toUpperCase()}; guidance, not observation`,
      points,
      source: 'SPC outlook',
    });
  } else missing.push('SPC outlook');

  const fire = input.fireWeatherOutlook;
  if (fire?.available && fire.category) {
    usable += 1;
    const points = outlookPoints(fire.category, FIRE_POINTS);
    pushFactor(factors, 'official', {
      id: 'official-fire-weather',
      label: 'SPC Fire Weather outlook',
      effect: EFFECT(points, points === 0),
      value: fire.category,
      detail: `Day ${fire.day || '1'} ${fire.category.toUpperCase()} fire weather`,
      points,
      source: 'SPC Fire Weather outlook',
    });
  } else missing.push('Fire Weather outlook');

  const ero = input.ero;
  if (ero?.available && ero.category) {
    usable += 1;
    const points = outlookPoints(ero.category, ERO_POINTS);
    pushFactor(factors, 'official', {
      id: 'official-ero',
      label: 'WPC Excessive Rainfall Outlook',
      effect: EFFECT(points, points === 0),
      value: ero.category,
      detail: `Day ${ero.day || '1'} ${ero.category.toUpperCase()} excessive rainfall`,
      points,
      source: 'WPC ERO',
    });
  } else missing.push('WPC ERO');

  const addProbability = (
    id: string,
    label: string,
    value: number | null,
    tiers: Array<[number, number]>,
    maxPoints: number
  ) => {
    if (value === null) {
      missing.push(label);
      return;
    }
    usable += 1;
    let points = 0;
    for (const [at, p] of tiers) { if (value >= at) { points = p; break; } }
    pushFactor(factors, 'official', {
      id,
      label,
      effect: EFFECT(points, points === 0),
      value,
      detail: `${label} ${round1(value)}% (SPC guidance)`,
      points: Math.min(maxPoints, points),
      source: 'SPC outlook probabilities',
    });
  };

  addProbability('official-tornado-probability', 'Tornado probability', finite(input.tornadoProbability), [
    [30, 10], [15, 7], [10, 5], [5, 3], [2, 1],
  ], 10);
  addProbability('official-hail-probability', 'Hail probability', finite(input.hailProbability), [
    [45, 6], [30, 5], [15, 3], [5, 1],
  ], 6);
  addProbability('official-wind-probability', 'Wind probability', finite(input.windProbability), [
    [45, 6], [30, 5], [15, 3], [5, 1],
  ], 6);

  if (typeof input.flashFloodRisk === 'string' && input.flashFloodRisk.trim()) {
    usable += 1;
    const risk = input.flashFloodRisk.trim().toLowerCase();
    const points = /high/.test(risk) ? 6 : /moderate/.test(risk) ? 4 : /marginal|slight/.test(risk) ? 2 : 0;
    pushFactor(factors, 'official', {
      id: 'official-flood-risk',
      label: 'Flash flood risk',
      effect: EFFECT(points, points === 0),
      value: input.flashFloodRisk,
      detail: `${input.flashFloodRisk} flash flood risk`,
      points,
      source: 'WPC/SPC guidance',
    });
  } else missing.push('Flash flood risk');

  if (typeof input.tropicalImpact === 'string' && input.tropicalImpact.trim()) {
    usable += 1;
    const value = input.tropicalImpact.trim().toLowerCase();
    const points = /high|major/.test(value) ? 4 : /moderate/.test(value) ? 2 : /low/.test(value) ? 1 : 0;
    pushFactor(factors, 'official', {
      id: 'official-tropical',
      label: 'Tropical impact',
      effect: EFFECT(points, points === 0),
      value: input.tropicalImpact,
      detail: `${input.tropicalImpact} tropical impact`,
      points,
      source: 'NHC/SPC guidance',
    });
  } else missing.push('Tropical impact');

  if (typeof input.winterImpact === 'string' && input.winterImpact.trim()) {
    usable += 1;
    const value = input.winterImpact.trim().toLowerCase();
    const points = /high|major/.test(value) ? 3 : /moderate/.test(value) ? 2 : /low/.test(value) ? 1 : 0;
    pushFactor(factors, 'official', {
      id: 'official-winter',
      label: 'Winter impact',
      effect: EFFECT(points, points === 0),
      value: input.winterImpact,
      detail: `${input.winterImpact} winter impact`,
      points,
      source: 'NWS/SPC guidance',
    });
  } else missing.push('Winter impact');

  const hasAnySignal = factors.some((factor) => factor.points > 0) ||
    alertsKnown ||
    Boolean(outlook?.available) ||
    Boolean(fire?.available) ||
    Boolean(ero?.available);

  if (!hasAnySignal && !alertsKnown) {
    return {
      score: null,
      available: false,
      coverage: 0,
      usable: 0,
      total: 10,
      factors: [],
      missing: ['NWS warnings', 'SPC outlook', 'Fire Weather outlook', 'WPC ERO', 'Tornado probability', 'Hail probability', 'Wind probability', 'Flash flood risk', 'Tropical impact', 'Winter impact'],
    };
  }

  return categoryResult(10, factors, missing, usable);
}

/* ------------------------------------------------------------------ */
/* Population impact: 10%                                              */
/* ------------------------------------------------------------------ */

function populationScore(input: HsiInput): ScoredCategory {
  const population = input.population;
  const legacyExposure = finite(input.populationExposure);
  if (!population && legacyExposure === null) {
    return {
      score: null,
      available: false,
      coverage: 0,
      usable: 0,
      total: 6,
      factors: [],
      missing: ['Population density', 'Exposed population', 'Schools', 'Hospitals', 'Nursing facilities', 'Critical infrastructure'],
    };
  }
  if (population?.available === false) {
    return {
      score: null,
      available: false,
      coverage: 0,
      usable: 0,
      total: 6,
      factors: [],
      missing: ['Population density', 'Exposed population', 'Schools', 'Hospitals', 'Nursing facilities', 'Critical infrastructure'],
    };
  }

  const density = finite(population?.densityPerKm2);
  const exposed = finite(population?.exposedPopulation) ?? legacyExposure;
  const schools = finite(population?.schools);
  const hospitals = finite(population?.hospitals);
  const nursing = finite(population?.nursingFacilities);
  const infrastructure = finite(population?.criticalInfrastructure);

  const factors: HsiFactor[] = [];
  const missing: string[] = [];
  let usable = 0;

  if (density !== null) {
    usable += 1;
    const points = density >= 2500 ? 40 : density >= 1000 ? 34 : density >= 500 ? 28 : density >= 250 ? 22 : density >= 100 ? 16 : density >= 50 ? 10 : density >= 10 ? 6 : 0;
    pushFactor(factors, 'impact', {
      id: 'population-density',
      label: 'Population density',
      effect: points > 0 ? 'POSITIVE' : 'NEGATIVE',
      value: density,
      detail: `${Math.round(density).toLocaleString()} people/km²${points === 0 ? '; sparse exposure' : ''}`,
      points,
      source: 'Verified population dataset',
    });
  } else missing.push('Population density');

  if (exposed !== null) {
    usable += 1;
    const points = exposed >= 250000 ? 20 : exposed >= 100000 ? 16 : exposed >= 50000 ? 12 : exposed >= 10000 ? 8 : exposed >= 1000 ? 4 : 0;
    pushFactor(factors, 'impact', {
      id: 'exposed-population',
      label: 'Exposed population',
      effect: points > 0 ? 'POSITIVE' : 'NEGATIVE',
      value: exposed,
      detail: `${Math.round(exposed).toLocaleString()} people exposed${points === 0 ? '; low exposure' : ''}`,
      points,
      source: 'Verified population dataset',
    });
  } else missing.push('Exposed population');

  const addFacility = (
    id: string,
    label: string,
    value: number | null,
    tiers: Array<[number, number]>,
    maxPoints: number
  ) => {
    if (value === null) {
      missing.push(label);
      return;
    }
    usable += 1;
    let points = 0;
    for (const [at, p] of tiers) { if (value >= at) { points = p; break; } }
    pushFactor(factors, 'impact', {
      id,
      label,
      effect: points > 0 ? 'POSITIVE' : 'NEUTRAL',
      value,
      detail: `${Math.round(value)} ${label.toLowerCase()} in scope`,
      points: Math.min(maxPoints, points),
      source: 'Verified critical-facility dataset',
    });
  };

  addFacility('hospitals', 'Hospitals', hospitals, [[4, 12], [2, 8], [1, 5]], 12);
  addFacility('schools', 'Schools', schools, [[6, 10], [3, 7], [1, 4]], 10);
  addFacility('nursing-facilities', 'Nursing facilities', nursing, [[6, 8], [3, 6], [1, 3]], 8);
  addFacility('critical-infrastructure', 'Critical infrastructure', infrastructure, [[6, 10], [3, 7], [1, 4]], 10);

  return categoryResult(6, factors, missing, usable);
}

/* ------------------------------------------------------------------ */
/* Trend engine                                                        */
/* ------------------------------------------------------------------ */

function parseTime(value: string | number | null | undefined): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string') {
    const parsed = Date.parse(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function directionForDelta(delta: number | null): HsiTrendDirection {
  if (delta === null) return 'UNKNOWN';
  if (delta >= TREND_STEADY_THRESHOLD) return 'RISING';
  if (delta <= -TREND_STEADY_THRESHOLD) return 'FALLING';
  return 'STEADY';
}

function trendWindow(
  currentScore: number | null,
  history: HsiHistoryPoint[] | null | undefined,
  nowMs: number | null,
  windowMinutes: 15 | 30 | 60
): HsiTrendWindow {
  if (currentScore === null || nowMs === null || !Array.isArray(history) || history.length === 0) {
    return { windowMinutes, delta: null, direction: 'UNKNOWN', sampleAt: null };
  }
  const target = nowMs - windowMinutes * 60_000;
  const tolerance = 7.5 * 60_000;
  let best: { point: HsiHistoryPoint; distance: number; atMs: number } | null = null;
  for (const point of history) {
    if (!Number.isFinite(point.score)) continue;
    const atMs = parseTime(point.at);
    if (atMs === null) continue;
    const distance = Math.abs(atMs - target);
    if (distance > tolerance) continue;
    if (!best || distance < best.distance) best = { point, distance, atMs };
  }
  if (!best) return { windowMinutes, delta: null, direction: 'UNKNOWN', sampleAt: null };
  const delta = Math.round((currentScore - best.point.score) * 10) / 10;
  return {
    windowMinutes,
    delta,
    direction: directionForDelta(delta),
    sampleAt: best.point.at,
  };
}

function buildTrend(
  currentScore: number | null,
  history: HsiHistoryPoint[] | null | undefined,
  now: string | number | null | undefined
): { trend: HsiTrendDirection; details: HsiTrendDetails } {
  const nowMs = parseTime(now ?? null);
  const m15 = trendWindow(currentScore, history, nowMs, 15);
  const m30 = trendWindow(currentScore, history, nowMs, 30);
  const m60 = trendWindow(currentScore, history, nowMs, 60);
  const trend = m15.direction !== 'UNKNOWN'
    ? m15.direction
    : m30.direction !== 'UNKNOWN'
      ? m30.direction
      : m60.direction !== 'UNKNOWN'
        ? m60.direction
        : 'UNKNOWN';
  return { trend, details: { m15, m30, m60 } };
}

function trendAdjustment(details: HsiTrendDetails): number {
  const delta = details.m15.delta ?? details.m30.delta ?? details.m60.delta;
  if (delta === null) return 0;
  return clamp(delta * 0.5, -10, 10);
}

/* ------------------------------------------------------------------ */
/* Confidence engine                                                   */
/* ------------------------------------------------------------------ */

function recencyScore(
  input: HsiInput,
  nowMs: number | null
): number | null {
  let minutes = finite(input.recencyMinutes);
  if (minutes === null && nowMs !== null) {
    const radarTime = parseTime(input.radar?.scanTime ?? null);
    const envTime = parseTime(input.environment?.observedAt ?? null);
    const candidates = [radarTime, envTime].filter((value): value is number => value !== null);
    if (candidates.length > 0) {
      minutes = Math.max(0, (nowMs - Math.min(...candidates)) / 60_000);
    }
  }
  if (minutes === null) return null;
  if (minutes <= 5) return 1;
  if (minutes <= 15) return 0.8;
  if (minutes <= 30) return 0.6;
  if (minutes <= 60) return 0.4;
  if (minutes <= 120) return 0.2;
  return 0;
}

function confidenceEngine(
  categories: Record<HsiCategory, ScoredCategory>,
  input: HsiInput,
  nowMs: number | null
): HsiConfidenceDetail {
  const entries = Object.entries(categories) as Array<[HsiCategory, ScoredCategory]>;
  const completeness = entries.reduce(
    (sum, [category, result]) => sum + HSI_CATEGORY_WEIGHTS[category] * (result.available ? result.coverage : 0),
    0
  );

  const availableScores = entries
    .map(([, result]) => result.score)
    .filter((score): score is number => score !== null);
  const agreement = availableScores.length >= 2
    ? (() => {
      const mean = availableScores.reduce((sum, value) => sum + value, 0) / availableScores.length;
      const mad = availableScores.reduce((sum, value) => sum + Math.abs(value - mean), 0) / availableScores.length;
      return clamp(1 - mad / 50, 0, 1);
    })()
    : null;

  const recency = recencyScore(input, nowMs);

  const components: Array<{ value: number; weight: number }> = [{ value: completeness, weight: 0.5 }];
  if (agreement !== null) components.push({ value: agreement, weight: 0.3 });
  if (recency !== null) components.push({ value: recency, weight: 0.2 });
  const weightSum = components.reduce((sum, item) => sum + item.weight, 0);
  const score = weightSum > 0
    ? components.reduce((sum, item) => sum + item.value * item.weight, 0) / weightSum
    : 0;

  const caps: string[] = [];
  const availableCategories = entries.filter(([, result]) => result.available).length;
  let cap: HsiConfidence = 'HIGH';
  if (availableCategories < 5) {
    cap = 'MEDIUM';
    caps.push(`${availableCategories} of 5 categories available`);
  }
  if (completeness < 0.5) {
    cap = 'MEDIUM';
    caps.push(`Data completeness ${Math.round(completeness * 100)}%`);
  }
  if (completeness < 0.3) {
    cap = 'LOW';
    caps.push('Data completeness below 30%');
  }
  if (agreement === null) {
    cap = cap === 'HIGH' ? 'MEDIUM' : cap;
    caps.push('Source agreement unavailable');
  } else if (agreement < 0.5) {
    cap = cap === 'HIGH' ? 'MEDIUM' : cap;
    caps.push('Category scores disagree');
  }
  if (recency === null) {
    cap = cap === 'HIGH' ? 'MEDIUM' : cap;
    caps.push('Input recency unknown');
  } else if (recency < 0.6) {
    cap = cap === 'HIGH' ? 'MEDIUM' : cap;
    caps.push('Inputs are stale');
  }

  const rawLevel: HsiConfidence = score >= 0.75 ? 'HIGH' : score >= 0.45 ? 'MEDIUM' : 'LOW';
  const order: Record<HsiConfidence, number> = { LOW: 0, MEDIUM: 1, HIGH: 2 };
  const level = order[rawLevel] <= order[cap] ? rawLevel : cap;

  return {
    score: Math.round(score * 1000) / 1000,
    level,
    components: {
      completeness: Math.round(completeness * 1000) / 1000,
      agreement: agreement === null ? null : Math.round(agreement * 1000) / 1000,
      recency: recency === null ? null : Math.round(recency * 1000) / 1000,
    },
    caps,
  };
}

/* ------------------------------------------------------------------ */
/* Explainability                                                      */
/* ------------------------------------------------------------------ */

function buildReasons(factors: HsiFactor[]): string[] {
  const ranked = [...factors].sort((a, b) => Math.abs(b.points) - Math.abs(a.points) || a.id.localeCompare(b.id));
  const positives = ranked.filter((factor) => factor.effect === 'POSITIVE').slice(0, 6);
  // Only report genuine limiters: negative points or a verified negative
  // boolean finding such as an absent debris signature.
  const negatives = ranked
    .filter((factor) => factor.points < 0 || (factor.effect === 'NEGATIVE' && factor.value === false))
    .slice(0, 4);
  return [...positives, ...negatives].map((factor) => {
    const sign = factor.effect === 'POSITIVE' ? '+' : factor.effect === 'NEGATIVE' ? '-' : '·';
    return `${sign} ${factor.detail}`;
  });
}

function buildContributors(factors: HsiFactor[]): IntensityContributor[] {
  return factors
    .filter((factor) => factor.points > 0)
    .sort((a, b) => b.points - a.points)
    .map((factor) => ({
      id: factor.id,
      label: factor.label,
      detail: factor.detail,
      source: factor.source,
      points: factor.points,
    }));
}

/* ------------------------------------------------------------------ */
/* Public calculation                                                  */
/* ------------------------------------------------------------------ */

export function calculateHsi(input: HsiInput): HsiResult {
  const environment = environmentScore(input);
  const radar = radarScore(input);
  const reports = reportsScore(input);
  const official = officialScore(input);
  const impact = populationScore(input);

  const categories: Record<HsiCategory, ScoredCategory> = {
    environment,
    radar,
    reports,
    official,
    impact,
  };

  const factors = [
    ...environment.factors,
    ...radar.factors,
    ...reports.factors,
    ...official.factors,
    ...impact.factors,
  ];
  const unavailable = [
    ...environment.missing,
    ...radar.missing,
    ...reports.missing,
    ...official.missing,
    ...impact.missing,
  ];

  const subscores: HsiSubscores = {
    environment: environment.score,
    radar: radar.score,
    reports: reports.score,
    official: official.score,
    impact: impact.score,
  };

  const availableCategories = Object.values(categories).filter((category) => category.available).length;
  const sourceCount = availableCategories;
  const areaCount = new Set(
    (Array.isArray(input.alerts) ? input.alerts : [])
      .map((alert) => alert.areaDesc || alert.wfo)
      .filter((value): value is string => Boolean(value))
  ).size;

  const weighted = (Object.entries(HSI_CATEGORY_WEIGHTS) as Array<[HsiCategory, number]>)
    .reduce((sum, [category, weight]) => sum + (subscores[category] ?? 0) * weight, 0);
  const score = availableCategories > 0 ? clamp(Math.round(weighted), 0, 100) : null;
  const band = hsiBandForScore(score);
  const nowMs = parseTime(input.now ?? null);
  const confidenceDetail = confidenceEngine(categories, input, nowMs);
  const dataCompleteness = confidenceDetail.components.completeness ?? 0;
  const dataIncomplete = unavailable.length > 0 || dataCompleteness < 0.6;
  const bandLabel = dataIncomplete ? DATA_INCOMPLETE : band?.label ?? DATA_INCOMPLETE;
  const level = bandLabel;
  const reasons = buildReasons(factors);
  const contributors = buildContributors(factors);
  const { trend, details: trendDetails } = buildTrend(score, input.history, input.now ?? null);
  const nearTermHazardScore = environment.score === null && radar.score === null
    ? null
    : clamp(Math.round(
      0.6 * (environment.score ?? 0) +
      0.4 * (radar.score ?? 0) +
      trendAdjustment(trendDetails)
    ), 0, 100);

  const areaLabel = input.areaLabel?.trim() || 'selected area';
  const top = contributors.slice(0, 3);
  const cause = top.length
    ? top.map((item) => item.label.toLowerCase()).join(', ')
    : 'reported inputs below hazard thresholds';
  const unavailableNote = unavailable.length
    ? ` ${unavailable.length} input${unavailable.length === 1 ? '' : 's'} unavailable; confidence ${confidenceDetail.level}.`
    : '';
  const summary = score === null
    ? `${DATA_INCOMPLETE} — no verified hazard inputs available for ${areaLabel}.`
    : `${band?.label ?? DATA_INCOMPLETE} for ${areaLabel}: ${cause}.${unavailableNote}`;

  return {
    score,
    level,
    band,
    bandLabel,
    confidence: confidenceDetail.level,
    confidenceScore: confidenceDetail.score,
    confidenceDetail,
    dataIncomplete,
    dataCompleteness: Math.round(dataCompleteness * 1000) / 1000,
    contributors,
    factors,
    reasons,
    unavailable,
    summary,
    sourceCount,
    areaCount,
    subscores,
    environmentScore: environment.score,
    radarScore: radar.score,
    reportScore: reports.score,
    officialScore: official.score,
    impactScore: impact.score,
    weights: HSI_CATEGORY_WEIGHTS,
    trend,
    trendDetails,
    nearTermHazardScore,
  };
}

/** Backwards-compatible alias retained for historical callers only. */
export const calculateWeatherIntensity = calculateHsi;

/* ------------------------------------------------------------------ */
/* Existing input adapters                                             */
/* ------------------------------------------------------------------ */

export function stormAnalysisToRadarInput(payload: any): RadarIntensityInput {
  const sweeps = Array.isArray(payload?.sweeps) ? payload.sweeps : [];
  const reflectivity = sweeps.map((sweep: any) => sweep?.reflectivity).filter(Boolean);
  const couplets = Array.isArray(payload?.rotationCouplets) ? payload.rotationCouplets : [];
  const nrotPeaks = Array.isArray(payload?.nrotPeaks) ? payload.nrotPeaks : [];
  const rotation = payload?.rotationDetection;
  return {
    available: sweeps.length > 0,
    scanTime: typeof payload?.scanTime === 'string' ? payload.scanTime : null,
    maxReflectivityDbz: maxValues(reflectivity.map((item: any) => finite(item.max))),
    gatesAtLeast50Dbz: maxValues(reflectivity.map((item: any) => finite(item.gatesAtLeast50DbZ))),
    maxCoupletDeltaKt: maxValues(couplets.map((item: any) => finite(item?.deltaVelocityKt))),
    maxShearS1: maxValues(couplets.map((item: any) => finite(item?.azimuthalShearS1))),
    maxNrot: maxValues(nrotPeaks.map((item: any) => {
      const value = finite(item?.nrot);
      return value === null ? null : Math.abs(value);
    })),
    minRhohv: minValues(sweeps.map((sweep: any) => finite(sweep?.dualPol?.rhohv?.min))),
    rotationScore: finite(rotation?.rotationScore),
    rotationTrend: typeof rotation?.rotationTrend === 'string' ? rotation.rotationTrend : null,
    rotationConfidence: typeof rotation?.rotationConfidence === 'string' ? rotation.rotationConfidence : null,
  };
}

export function lightningToInput(payload: any): LightningIntensityInput {
  const available = payload?.available !== false && !String(payload?.reason || '').startsWith('DATA UNAVAILABLE');
  const features = Array.isArray(payload?.features?.features) ? payload.features.features : [];
  const count = finite(payload?.flashCount) ?? features.length;
  return {
    available: available && count > 0,
    flashCount: available ? count : null,
    minutes: finite(payload?.minutes) ?? finite(payload?.windowMinutes),
  };
}

function stateFromSiteName(siteName: string): string {
  const parts = siteName.split(',').map((part) => part.trim());
  const last = parts[parts.length - 1] || '';
  return /^[A-Z]{2}$/.test(last) ? last : '';
}

export function alertsNearSite(alerts: IntensityAlert[] | undefined, siteName: string): IntensityAlert[] {
  if (!Array.isArray(alerts)) return [];
  const state = stateFromSiteName(siteName);
  if (!state) return alerts;
  return alerts.filter((alert) => {
    const haystack = `${alert.areaDesc || ''} ${alert.wfo || ''}`.toUpperCase();
    return haystack.includes(state);
  });
}

/** GeoJSON point-in-polygon for SPC categorical outlook features. */
export function spcCategoryAtPoint(payload: any, lat: number, lon: number): string | null {
  const features = Array.isArray(payload?.features) ? payload.features : [];
  const point: [number, number] = [lon, lat];
  for (const feature of features) {
    const geometry = feature?.geometry;
    if (!geometry) continue;
    const polygons = geometry.type === 'Polygon'
      ? [geometry.coordinates]
      : geometry.type === 'MultiPolygon'
        ? geometry.coordinates
        : [];
    const inside = polygons.some((polygon: any) => {
      const ring = Array.isArray(polygon?.[0]) ? polygon[0] : [];
      let hit = false;
      for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const xi = Number(ring[i]?.[0]);
        const yi = Number(ring[i]?.[1]);
        const xj = Number(ring[j]?.[0]);
        const yj = Number(ring[j]?.[1]);
        if (![xi, yi, xj, yj].every(Number.isFinite)) continue;
        const intersects = yi > point[1] !== yj > point[1]
          && point[0] < ((xj - xi) * (point[1] - yi)) / (yj - yi) + xi;
        if (intersects) hit = !hit;
      }
      return hit;
    });
    if (!inside) continue;

    const props = feature?.properties || {};
    const raw = [props.DAY1, props.DAY, props.CATEGORY, props.LABEL, props.category, props.label]
      .map((value) => String(value ?? ''))
      .join(' ');
    const match = raw.match(/\b(HIGH|MDT|ENH|SLGT|MRGL|TSTM)\b/i);
    if (match) return match[1].toUpperCase();
  }
  return null;
}

/** Scale-aware area label used by the HSI panel and copied summaries. */
export function hsiAreaLabel(scope: { scale: HsiScaleId; text?: string | null }): string {
  const def = HSI_SCALES.find((item) => item.id === scope.scale) || HSI_SCALES[0];
  const text = scope.text?.trim();
  if (text) return `${text} ${def.label.toLowerCase()} HSI`;
  return def.example;
}

function alertCoordinate(alert: IntensityAlert): [number, number] | null {
  const geometry = alert.geometry;
  const coordinates = geometry?.type === 'Polygon'
    ? geometry.coordinates?.[0]?.[0]
    : geometry?.type === 'MultiPolygon'
      ? geometry.coordinates?.[0]?.[0]?.[0]
      : null;
  const lon = Number(coordinates?.[0]);
  const lat = Number(coordinates?.[1]);
  return Number.isFinite(lon) && Number.isFinite(lat) ? [lon, lat] : null;
}

function pointInRing(point: [number, number], ring: Array<[number, number]>): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = Number(ring[i]?.[0]);
    const yi = Number(ring[i]?.[1]);
    const xj = Number(ring[j]?.[0]);
    const yj = Number(ring[j]?.[1]);
    if (![xi, yi, xj, yj].every(Number.isFinite)) continue;
    const intersects = yi > point[1] !== yj > point[1]
      && point[0] < ((xj - xi) * (point[1] - yi)) / (yj - yi) + xi;
    if (intersects) inside = !inside;
  }
  return inside;
}

/**
 * Scope alerts to a national/regional/state/local/custom area. Custom areas
 * use an emergency manager's drawn polygon; area matching is approximate and
 * is never represented as a legal boundary or official jurisdiction.
 */
export function alertsForHsiScope(
  alerts: IntensityAlert[] | undefined,
  scope: { scale: HsiScaleId; text?: string | null; polygon?: Array<[number, number]> | null }
): IntensityAlert[] {
  if (!Array.isArray(alerts)) return [];
  if (scope.scale === 'national') return alerts;
  if (scope.scale === 'custom' && Array.isArray(scope.polygon) && scope.polygon.length >= 3) {
    return alerts.filter((alert) => {
      const point = alertCoordinate(alert);
      return point !== null && pointInRing(point, scope.polygon as Array<[number, number]>);
    });
  }
  const text = (scope.text || '').trim().toUpperCase();
  if (!text) return alerts;
  return alerts.filter((alert) => `${alert.areaDesc || ''} ${alert.wfo || ''}`.toUpperCase().includes(text));
}
