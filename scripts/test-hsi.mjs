#!/usr/bin/env node
/**
 * Hazard Severity Index (HSI) deterministic scoring contracts.
 *
 * Covers the requested calibration scenarios: quiet weather, marginal
 * environment, severe thunderstorm, tornado warning, tornado emergency, and an
 * extreme multi-signal event. Also verifies bounded contributions, confidence,
 * trend, explainability, and that no historical event name is hardcoded.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';

const source = fs.readFileSync('lib/hazard-severity.ts', 'utf8');
const js = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2020 },
}).outputText;
const mod = await import(`data:text/javascript;base64,${Buffer.from(js).toString('base64')}`);
const {
  HSI_BANDS,
  HSI_CATEGORY_WEIGHTS,
  HSI_SCALES,
  calculateHsi,
  hsiBandForScore,
  hsiAreaLabel,
  alertsForHsiScope,
  alertsNearSite,
  lightningToInput,
  spcCategoryAtPoint,
  stormAnalysisToRadarInput,
} = mod;

/* ------------------------------------------------------------------ */
/* Scale and weights                                                   */
/* ------------------------------------------------------------------ */

assert.deepEqual(HSI_BANDS.map((b) => [b.min, b.max, b.label]), [
  [0, 5, 'Quiet'],
  [6, 15, 'Low Impact'],
  [16, 30, 'Elevated'],
  [31, 50, 'Significant'],
  [51, 70, 'Major Event'],
  [71, 85, 'Dangerous'],
  [86, 95, 'Extreme'],
  [96, 100, 'Catastrophic'],
], 'HSI must use the requested 0–100 classification scale');

assert.equal(hsiBandForScore(0)?.label, 'Quiet');
assert.equal(hsiBandForScore(5)?.label, 'Quiet');
assert.equal(hsiBandForScore(6)?.label, 'Low Impact');
assert.equal(hsiBandForScore(30)?.label, 'Elevated');
assert.equal(hsiBandForScore(50)?.label, 'Significant');
assert.equal(hsiBandForScore(70)?.label, 'Major Event');
assert.equal(hsiBandForScore(85)?.label, 'Dangerous');
assert.equal(hsiBandForScore(95)?.label, 'Extreme');
assert.equal(hsiBandForScore(96)?.label, 'Catastrophic');
assert.equal(hsiBandForScore(100)?.label, 'Catastrophic');

assert.deepEqual(HSI_CATEGORY_WEIGHTS, {
  environment: 0.30,
  radar: 0.30,
  reports: 0.20,
  official: 0.10,
  impact: 0.10,
}, 'Category weights must be exactly 30/30/20/10/10');
assert.equal(
  Object.values(HSI_CATEGORY_WEIGHTS).reduce((sum, value) => sum + value, 0),
  1,
  'Category weights must sum to 1'
);

/* ------------------------------------------------------------------ */
/* Fixtures                                                            */
/* ------------------------------------------------------------------ */

const NOW = '2026-12-04T12:00:00.000Z';

const quietInput = {
  areaLabel: 'Quiet Test HSI',
  alertsAvailable: true,
  alerts: [],
  now: NOW,
  recencyMinutes: 5,
  environment: {
    capeJkg: 100,
    cinJkg: 0,
    shear06Kt: 10,
    srh01M2S2: 0,
    stp: 0,
    ehi: 0,
    lclM: 2500,
  },
  radar: {
    available: true,
    scanTime: NOW,
    maxReflectivityDbz: 20,
    gatesAtLeast50Dbz: 0,
    maxCoupletDeltaKt: 0,
    maxShearS1: 0,
    maxNrot: 0,
    minRhohv: 0.98,
    tdsDetected: false,
    hailSignature: false,
    maxEchoTopKft: 10,
  },
  reports: {
    available: true,
    tornadoReports: 0,
    hailReports: 0,
    windReports: 0,
    floodReports: 0,
    damageReports: 0,
    windowMinutes: 60,
  },
  outlook: { available: true, category: 'NONE', day: '1' },
  fireWeatherOutlook: { available: true, category: 'NONE', day: '1' },
  ero: { available: true, category: 'NONE', day: '1' },
  tornadoProbability: 0,
  hailProbability: 0,
  windProbability: 0,
  flashFloodRisk: 'none',
  tropicalImpact: 'none',
  winterImpact: 'none',
  population: {
    available: true,
    densityPerKm2: 5,
    exposedPopulation: 100,
    schools: 0,
    hospitals: 0,
    nursingFacilities: 0,
    criticalInfrastructure: 0,
  },
};

const marginalInput = {
  areaLabel: 'Marginal Environment HSI',
  now: NOW,
  recencyMinutes: 5,
  environment: {
    capeJkg: 1200,
    cinJkg: -40,
    shear06Kt: 25,
    srh01M2S2: 60,
    stp: 0.5,
    ehi: 0.6,
    lclM: 1800,
  },
};

const severeInput = {
  areaLabel: 'Severe Thunderstorm HSI',
  alertsAvailable: true,
  now: NOW,
  recencyMinutes: 5,
  environment: {
    capeJkg: 2500,
    cinJkg: -30,
    shear06Kt: 45,
    srh01M2S2: 180,
    stp: 2.5,
    ehi: 3.5,
    lclM: 900,
  },
  radar: {
    available: true,
    scanTime: NOW,
    maxReflectivityDbz: 60,
    gatesAtLeast50Dbz: 200,
    maxCoupletDeltaKt: 30,
    maxShearS1: 0.006,
    maxNrot: 1.2,
    minRhohv: 0.92,
    tdsDetected: false,
    hailSignature: true,
    maxEchoTopKft: 45,
  },
  reports: {
    available: true,
    tornadoReports: 0,
    hailReports: 4,
    windReports: 3,
    floodReports: 0,
    damageReports: 1,
    windowMinutes: 60,
  },
  alerts: [
    { event: 'Severe Thunderstorm Warning', category: 'warning', areaDesc: 'Pulaski County' },
  ],
  outlook: { available: true, category: 'SLGT', day: '1' },
  fireWeatherOutlook: { available: true, category: 'NONE', day: '1' },
  ero: { available: true, category: 'NONE', day: '1' },
  tornadoProbability: 5,
  hailProbability: 15,
  windProbability: 15,
  flashFloodRisk: 'marginal',
  tropicalImpact: 'none',
  winterImpact: 'none',
  population: {
    available: true,
    densityPerKm2: 200,
    exposedPopulation: 50000,
    schools: 3,
    hospitals: 1,
    nursingFacilities: 1,
    criticalInfrastructure: 1,
  },
};

const tornadoWarningInput = {
  ...severeInput,
  areaLabel: 'Tornado Warning HSI',
  alerts: [
    { event: 'Tornado Warning', category: 'warning', areaDesc: 'Pulaski County' },
  ],
  outlook: { available: true, category: 'ENH', day: '1' },
  tornadoProbability: 10,
  reports: {
    ...severeInput.reports,
    tornadoReports: 1,
    damageReports: 2,
  },
  radar: {
    ...severeInput.radar,
    maxCoupletDeltaKt: 50,
    maxShearS1: 0.01,
    maxNrot: 1.8,
    tdsDetected: false,
  },
};

const extremeInput = {
  areaLabel: 'Extreme Multi-Signal HSI',
  alertsAvailable: true,
  now: NOW,
  recencyMinutes: 5,
  environment: {
    capeJkg: 4500,
    cinJkg: 0,
    shear06Kt: 65,
    srh01M2S2: 450,
    stp: 5,
    ehi: 6,
    lclM: 600,
  },
  radar: {
    available: true,
    scanTime: NOW,
    maxReflectivityDbz: 70,
    gatesAtLeast50Dbz: 600,
    maxCoupletDeltaKt: 80,
    maxShearS1: 0.015,
    maxRotationKt: 70,
    minRhohv: 0.75,
    tdsDetected: true,
    hailSignature: true,
    maxEchoTopKft: 65,
  },
  reports: {
    available: true,
    tornadoReports: 6,
    hailReports: 12,
    windReports: 12,
    floodReports: 12,
    damageReports: 12,
    windowMinutes: 60,
  },
  alerts: [
    { event: 'Tornado Emergency', category: 'warning', areaDesc: 'Pulaski County' },
    { event: 'Severe Thunderstorm Warning', category: 'warning', severity: 'Extreme', description: 'Destructive' },
    { event: 'Flash Flood Emergency', category: 'warning', areaDesc: 'Pulaski County' },
  ],
  outlook: { available: true, category: 'HIGH', day: '1' },
  fireWeatherOutlook: { available: true, category: 'EXTREME', day: '1' },
  ero: { available: true, category: 'HIGH', day: '1' },
  tornadoProbability: 45,
  hailProbability: 50,
  windProbability: 50,
  flashFloodRisk: 'high',
  tropicalImpact: 'high',
  winterImpact: 'high',
  population: {
    available: true,
    densityPerKm2: 3000,
    exposedPopulation: 300000,
    schools: 7,
    hospitals: 5,
    nursingFacilities: 7,
    criticalInfrastructure: 7,
  },
};

/* ------------------------------------------------------------------ */
/* Data honesty                                                        */
/* ------------------------------------------------------------------ */

const empty = calculateHsi({ areaLabel: 'United States HSI', now: NOW });
assert.equal(empty.score, null, 'no verified inputs must not produce a fabricated score');
assert.equal(empty.bandLabel, 'DATA INCOMPLETE');
assert.equal(empty.dataIncomplete, true);
assert.equal(empty.confidence, 'LOW');
assert.ok(empty.unavailable.includes('CAPE'));
assert.ok(empty.unavailable.includes('NWS warnings'));
assert.deepEqual(empty.subscores, {
  environment: null,
  radar: null,
  reports: null,
  official: null,
  impact: null,
});
assert.deepEqual(
  {
    environment: empty.environmentScore,
    radar: empty.radarScore,
    reports: empty.reportScore,
    official: empty.officialScore,
    impact: empty.impactScore,
  },
  {
    environment: null,
    radar: null,
    reports: null,
    official: null,
    impact: null,
  },
  'named category outputs must match subscores'
);

/* ------------------------------------------------------------------ */
/* Determinism                                                         */
/* ------------------------------------------------------------------ */

const deterministicA = calculateHsi(severeInput);
const deterministicB = calculateHsi(severeInput);
assert.equal(deterministicA.score, deterministicB.score, 'same inputs must produce the same score');
assert.deepEqual(deterministicA.subscores, deterministicB.subscores, 'same inputs must produce the same subscores');
assert.equal(deterministicA.environmentScore, deterministicA.subscores.environment, 'environmentScore must mirror subscore');
assert.equal(deterministicA.radarScore, deterministicA.subscores.radar, 'radarScore must mirror subscore');
assert.equal(deterministicA.reportScore, deterministicA.subscores.reports, 'reportScore must mirror subscore');
assert.equal(deterministicA.officialScore, deterministicA.subscores.official, 'officialScore must mirror subscore');
assert.equal(deterministicA.impactScore, deterministicA.subscores.impact, 'impactScore must mirror subscore');
assert.deepEqual(deterministicA.reasons, deterministicB.reasons, 'same inputs must produce the same reasons');
assert.deepEqual(deterministicA.reasons, deterministicB.reasons, 'same inputs must produce the same reasons');
assert.deepEqual(deterministicA.confidenceDetail, deterministicB.confidenceDetail, 'same inputs must produce the same confidence');

/* ------------------------------------------------------------------ */
/* Quiet weather                                                       */
/* ------------------------------------------------------------------ */

const quiet = calculateHsi(quietInput);
assert.equal(quiet.score, 0, 'quiet weather must score 0');
assert.equal(quiet.level, 'Quiet');
assert.equal(quiet.dataIncomplete, false, 'all five categories present must not be incomplete');
assert.equal(quiet.confidence, 'HIGH');
assert.equal(quiet.trend, 'UNKNOWN', 'a single current observation cannot fabricate a trend');
assert.ok(quiet.factors.length > 0);
assert.ok(quiet.factors.every((factor) => factor.category && factor.label && factor.effect && 'value' in factor && factor.detail));

/* ------------------------------------------------------------------ */
/* Marginal environment                                                */
/* ------------------------------------------------------------------ */

const marginal = calculateHsi(marginalInput);
assert.ok(marginal.score !== null && marginal.score > 0, 'marginal environment must be nonzero');
assert.ok(marginal.score < 31, 'marginal environment must not be classified as significant');
assert.equal(marginal.subscores.radar, null, 'missing radar is unavailable, not fabricated');
assert.equal(marginal.dataIncomplete, true, 'missing categories must be reported');
assert.notEqual(marginal.confidence, 'HIGH', 'missing categories must cap confidence');

/* ------------------------------------------------------------------ */
/* Severe thunderstorm event                                           */
/* ------------------------------------------------------------------ */

const severe = calculateHsi(severeInput);
assert.ok(severe.score >= 31 && severe.score <= 70, `severe event should be significant/major, got ${severe.score}`);
assert.equal(severe.dataIncomplete, false);
assert.equal(severe.confidence, 'HIGH');
assert.ok(severe.subscores.radar > 0);
assert.ok(severe.subscores.reports > 0);
assert.ok(severe.subscores.official > 0);
assert.ok(severe.reasons.some((reason) => reason.startsWith('+')));

/* ------------------------------------------------------------------ */
/* Tornado warning event                                               */
/* ------------------------------------------------------------------ */

const tornadoWarning = calculateHsi(tornadoWarningInput);
assert.ok(tornadoWarning.score !== null && tornadoWarning.score > severe.score - 20, 'tornado warning must remain a high-end context');
assert.ok(tornadoWarning.score < 96, 'a tornado warning alone must not reach catastrophic');
assert.ok(tornadoWarning.factors.some((factor) => factor.label === 'Tornado Warning'));
assert.ok(tornadoWarning.reasons.some((reason) => /tornado warning/i.test(reason)));

/* ------------------------------------------------------------------ */
/* Tornado emergency event                                             */
/* ------------------------------------------------------------------ */

const emergencyOnly = calculateHsi({
  areaLabel: 'Tornado Emergency Only',
  alertsAvailable: true,
  now: NOW,
  recencyMinutes: 5,
  alerts: [{ event: 'Tornado Emergency', category: 'warning', areaDesc: 'Pulaski County' }],
});
assert.ok(emergencyOnly.score !== null && emergencyOnly.score <= 10, 'Tornado Emergency alone must not produce a high HSI');
assert.ok(emergencyOnly.reasons.some((reason) => /tornado emergency/i.test(reason)));

/* ------------------------------------------------------------------ */
/* Extreme multi-signal event                                          */
/* ------------------------------------------------------------------ */

const extreme = calculateHsi(extremeInput);
assert.equal(extreme.score, 100, 'multiple independent extreme indicators must be able to reach 100');
assert.equal(extreme.level, 'Catastrophic');
assert.equal(extreme.dataIncomplete, false);
assert.equal(extreme.confidence, 'HIGH');
assert.equal(extreme.subscores.environment, 100);
assert.equal(extreme.subscores.radar, 100);
assert.equal(extreme.subscores.reports, 100);
assert.equal(extreme.subscores.official, 100);
assert.equal(extreme.subscores.impact, 100);

/* ------------------------------------------------------------------ */
/* Bounded contributions: one factor cannot produce HSI 100            */
/* ------------------------------------------------------------------ */

const maxRadarOnly = calculateHsi({
  areaLabel: 'Radar Only',
  now: NOW,
  recencyMinutes: 5,
  radar: extremeInput.radar,
});
assert.ok(maxRadarOnly.score !== null && maxRadarOnly.score <= 30, 'radar alone is bounded by its 30% weight');

const maxEnvironmentOnly = calculateHsi({
  areaLabel: 'Environment Only',
  now: NOW,
  recencyMinutes: 5,
  environment: extremeInput.environment,
});
assert.ok(maxEnvironmentOnly.score !== null && maxEnvironmentOnly.score <= 30, 'environment alone is bounded by its 30% weight');

const maxReportsOnly = calculateHsi({
  areaLabel: 'Reports Only',
  now: NOW,
  recencyMinutes: 5,
  reports: extremeInput.reports,
});
assert.ok(maxReportsOnly.score !== null && maxReportsOnly.score <= 20, 'reports alone are bounded by their 20% weight');

const maxOfficialOnly = calculateHsi({
  areaLabel: 'Official Only',
  now: NOW,
  recencyMinutes: 5,
  alertsAvailable: true,
  alerts: extremeInput.alerts,
  outlook: extremeInput.outlook,
  fireWeatherOutlook: extremeInput.fireWeatherOutlook,
  ero: extremeInput.ero,
  tornadoProbability: extremeInput.tornadoProbability,
  hailProbability: extremeInput.hailProbability,
  windProbability: extremeInput.windProbability,
  flashFloodRisk: extremeInput.flashFloodRisk,
  tropicalImpact: extremeInput.tropicalImpact,
  winterImpact: extremeInput.winterImpact,
});
assert.ok(maxOfficialOnly.score !== null && maxOfficialOnly.score <= 10, 'official signals alone are bounded by their 10% weight');

const maxImpactOnly = calculateHsi({
  areaLabel: 'Impact Only',
  now: NOW,
  recencyMinutes: 5,
  population: extremeInput.population,
});
assert.ok(maxImpactOnly.score !== null && maxImpactOnly.score <= 10, 'population impact alone is bounded by its 10% weight');

/* ------------------------------------------------------------------ */
/* Trend engine                                                        */
/* ------------------------------------------------------------------ */

const at = (minutesAgo) => new Date(Date.parse(NOW) - minutesAgo * 60_000).toISOString();
const trended = calculateHsi({
  ...quietInput,
  history: [
    { score: 20, at: at(60) },
    { score: 10, at: at(30) },
    { score: 8, at: at(15) },
  ],
});
assert.equal(trended.trend, 'FALLING');
assert.equal(trended.trendDetails.m15.delta, -8);
assert.equal(trended.trendDetails.m30.delta, -10);
assert.equal(trended.trendDetails.m60.delta, -20);

const rising = calculateHsi({
  ...quietInput,
  history: [
    { score: 0, at: at(60) },
    { score: 0, at: at(30) },
    { score: 0, at: at(15) },
  ],
});
assert.equal(rising.trend, 'STEADY', 'changes below the steady threshold are not rising/falling');

/* ------------------------------------------------------------------ */
/* Confidence engine                                                   */
/* ------------------------------------------------------------------ */

const stale = calculateHsi({ ...quietInput, recencyMinutes: 180 });
assert.ok(stale.confidenceScore < quiet.confidenceScore, 'stale inputs must reduce confidence');
assert.notEqual(stale.confidence, 'HIGH');
assert.ok(stale.confidenceDetail.caps.some((cap) => /stale/i.test(cap)));

const unknownRecency = calculateHsi({ ...quietInput, recencyMinutes: null, now: null });
assert.notEqual(unknownRecency.confidence, 'HIGH', 'unknown recency must cap confidence');
assert.ok(unknownRecency.confidenceDetail.components.recency === null);

/* ------------------------------------------------------------------ */
/* Explainability                                                      */
/* ------------------------------------------------------------------ */

assert.ok(Array.isArray(severe.reasons));
assert.ok(severe.reasons.length > 0);
for (const factor of severe.factors) {
  assert.ok(['environment', 'radar', 'reports', 'official', 'impact'].includes(factor.category));
  assert.ok(['POSITIVE', 'NEGATIVE', 'NEUTRAL'].includes(factor.effect));
  assert.equal(typeof factor.detail, 'string');
  assert.equal(typeof factor.points, 'number');
}
assert.ok(severe.factors.some((factor) => factor.id === 'tds' && factor.effect === 'NEGATIVE'), 'no debris signature must be an explainable negative factor');
assert.ok(severe.factors.some((factor) => factor.category === 'impact'), 'population impact must be represented');
assert.ok(severe.reasons.some((reason) => /no debris signature/i.test(reason)), 'reasons must disclose the missing debris signature');

/* ------------------------------------------------------------------ */
/* No hardcoded historical events                                      */
/* ------------------------------------------------------------------ */

assert.doesNotMatch(
  source,
  /Joplin|Bridge Creek|Vilonia|Rolling Fork|Mayfield|Greensburg/i,
  'historical events must be calibration references only, never scoring branches'
);
assert.doesNotMatch(source, /Math\.random|fetch\(/, 'HSI must not invent values or fetch data itself');

/* ------------------------------------------------------------------ */
/* Preserved public adapter APIs                                       */
/* ------------------------------------------------------------------ */

assert.equal(hsiAreaLabel({ scale: 'national' }), 'United States HSI');
assert.equal(hsiAreaLabel({ scale: 'state', text: 'Arkansas' }), 'Arkansas state HSI');
assert.equal(hsiAreaLabel({ scale: 'custom', text: 'Hospital District' }), 'Hospital District custom HSI');
assert.deepEqual(HSI_SCALES.map((s) => s.id), ['national', 'regional', 'state', 'local', 'custom']);

const alerts = [
  { event: 'Tornado Warning', category: 'warning', areaDesc: 'Pulaski County', geometry: { type: 'Polygon', coordinates: [[[-92.4, 34.7], [-92.3, 34.7], [-92.3, 34.8], [-92.4, 34.8], [-92.4, 34.7]]] } },
  { event: 'Flood Warning', category: 'warning', areaDesc: 'Dallas County', geometry: { type: 'Polygon', coordinates: [[[-96.9, 32.7], [-96.8, 32.7], [-96.8, 32.8], [-96.9, 32.8], [-96.9, 32.7]]] } },
];
assert.equal(alertsForHsiScope(alerts, { scale: 'national' }).length, 2);
const square = [[-92.5, 34.6], [-92.2, 34.6], [-92.2, 34.9], [-92.5, 34.9], [-92.5, 34.6]];
const scoped = alertsForHsiScope(alerts, { scale: 'custom', polygon: square });
assert.equal(scoped.length, 1, 'custom operational area must filter alerts geographically');
assert.equal(scoped[0].areaDesc, 'Pulaski County');

assert.equal(alertsNearSite(alerts, 'Little Rock, AR').length, 0, 'state scoping still filters by WFO/area text');
assert.equal(alertsNearSite([{ event: 'Tornado Warning', category: 'warning', areaDesc: 'Pulaski County, AR' }], 'Little Rock, AR').length, 1);

const lightning = lightningToInput({ available: true, flashCount: 12, minutes: 5 });
assert.equal(lightning.available, true);
assert.equal(lightning.flashCount, 12);

const radar = stormAnalysisToRadarInput({
  scanTime: NOW,
  sweeps: [{ reflectivity: { max: 55, gatesAtLeast50DbZ: 120 }, dualPol: { rhohv: { min: 0.9 } } }],
  rotationCouplets: [{ deltaVelocityKt: 40, azimuthalShearS1: 0.006 }],
  nrotPeaks: [{ nrot: -1.2 }],
});
assert.equal(radar.maxReflectivityDbz, 55);
assert.equal(radar.maxCoupletDeltaKt, 40);
assert.equal(radar.maxNrot, 1.2);

const outlook = {
  features: [{
    geometry: { type: 'Polygon', coordinates: [[[-93, 34], [-92, 34], [-92, 35], [-93, 35], [-93, 34]]] },
    properties: { LABEL: 'ENH' },
  }],
};
assert.equal(spcCategoryAtPoint(outlook, 34.5, -92.5), 'ENH');

console.log('PASS: HSI deterministic scoring, calibration scenarios, confidence, trend, and explainability');
