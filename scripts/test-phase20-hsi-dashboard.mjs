#!/usr/bin/env node
/**
 * Phase 20 — HSI dashboard and explainability contracts.
 *
 * Three layers are checked:
 *   1. the pure Phase 20 modules (history store, near-term projection,
 *      explainability/MesoAI preparation) load standalone and behave
 *      deterministically;
 *   2. the dashboard component exposes the required surfaces;
 *   3. the app wires an "HSI" entry point to it.
 *
 * Everything is asserted as a contract on source and on deterministic output.
 * No live data is fetched and no value is invented by this test.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';

const load = (path) => fs.readFileSync(path, 'utf8');

const transpile = (source) => ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2020 },
}).outputText;

const importModule = async (source) =>
  import(`data:text/javascript;base64,${Buffer.from(transpile(source)).toString('base64')}`);

/* -------------------------------------------------------------------------
 * 1. Pure modules must be import-free and deterministic.
 * ----------------------------------------------------------------------- */
for (const file of ['lib/hsi/history-store.ts', 'lib/hsi/forecast.ts', 'lib/hsi/explain.ts']) {
  const source = load(file);
  assert.doesNotMatch(source, /Math\.random|fetch\(|XMLHttpRequest/, `${file} must not invent or fetch data`);
  assert.doesNotMatch(source, /efScore|ef-?scale|tornadoProbability|tornado probability|neural network|machine learning/i, `${file} must not predict EF or tornado ratings`);
  // These modules are loaded by data-URL harnesses; a relative import would break resolution.
  assert.doesNotMatch(source, /^import .* from ['"]\./, `${file} must stay import-free for data-URL harnesses`);
}

const store = await importModule(load('lib/hsi/history-store.ts'));
assert.equal(store.HSI_HISTORY_WINDOWS.map((window) => window.label).join('|'), 'Last Hour|Last Six Hours|Last Day',
  'the trend graph must offer Last Hour, Last Six Hours and Last Day');
assert.equal(store.HSI_HISTORY_RETENTION_MS, 24 * 60 * 60 * 1000, 'stored history must retain a full day');
assert.equal(store.HSI_HISTORY_STORAGE_KEY, 'mesovortex_hsi_history_v1', 'history must persist under a versioned key');

const NOW = Date.parse('2026-12-07T18:00:00.000Z');
const minutesAgo = (minutes) => new Date(NOW - minutes * 60_000).toISOString();

// Stored points carry timestamp, score and trend — exactly the required triple.
const seeded = [
  { at: minutesAgo(120), score: 30, trend: 'UNKNOWN' },
  { at: minutesAgo(90), score: 34, trend: 'STEADY' },
  { at: minutesAgo(60), score: 40, trend: 'RISING' },
  { at: minutesAgo(30), score: 55, trend: 'RISING' },
  { at: minutesAgo(0), score: 62, trend: 'RISING' },
];

// Old points are dropped; old-to-new ordering and dedupe are stable.
const pruned = store.pruneHistory([
  { at: minutesAgo(2000), score: 10, trend: 'STEADY' },
  ...seeded.map((point) => ({ ...point, at: point.at })),
], NOW);
assert.equal(pruned[0].score, 30, 'history is ordered oldest first');
assert.equal(pruned.length, 5, 'a point outside the 24 h retention window is dropped');
assert.equal(pruned.every((point) => typeof point.at === 'string' && typeof point.score === 'number' && 'trend' in point), true,
  'every stored point carries timestamp, score and trend');

// A repeat score inside one minute does not create a duplicate.
const appended = store.appendHistoryPoint(seeded, { at: minutesAgo(1), score: 62, trend: 'RISING' }, NOW);
assert.equal(appended.length, 5, 'a repeated score inside the dedupe window does not bloat history');
const distinct = store.appendHistoryPoint(seeded, { at: minutesAgo(1), score: 70, trend: 'RISING' }, NOW);
assert.equal(distinct.length, 6, 'a new score observation is always stored');
assert.equal(store.appendHistoryPoint(seeded, { at: 'not a time', score: 50 }, NOW).length, 5, 'an unusable timestamp is ignored');

const windows = store.buildHistoryWindows(seeded, NOW);
const hour = windows.find((window) => window.id === 'hour');
const day = windows.find((window) => window.id === 'day');
assert.equal(hour.sampleCount, 3, 'Last Hour keeps only points inside the hour');
assert.equal(hour.spanMinutes, 60, 'the observed span is reported, never assumed');
assert.equal(day.sampleCount, 5, 'Last Day keeps every retained point');
assert.equal(store.windowHistory(seeded, 60, NOW).length, 3, 'windowHistory is inclusive of the cutoff');
assert.equal(store.historySpanMinutes([seeded[0]]), null, 'a single observation has no span');

/* -------------------------------------------------------------------------
 * 2. Near-term projection: honest, linear, and silent without history.
 * ----------------------------------------------------------------------- */
const forecast = await importModule(load('lib/hsi/forecast.ts'));
assert.deepEqual(forecast.HSI_HORIZONS.map((horizon) => horizon.minutes), [30, 60],
  'the forecast panel reports 30-minute and 60-minute horizons');

// No current score at all -> nothing is shown.
const noScore = forecast.projectHsi(null, seeded, 30, NOW);
assert.equal(noScore.value, null, 'no score means no projection');
assert.equal(noScore.basis, 'no-current-score');
assert.match(noScore.note, /not a tornado prediction|no verified HSI score/i);

// Too little history -> nothing is shown, and the reason names the requirement.
const thin = forecast.projectHsi(62, [seeded[4]], 30, NOW);
assert.equal(thin.value, null, 'one observation cannot produce a slope');
assert.equal(thin.basis, 'insufficient-history');
assert.match(thin.note, /30-minute span required/, 'the shortfall is stated, not hidden');

// Observed slope: 62 over 120 minutes is -31 points/hour, i.e. not falling here.
const fit = forecast.fitObservedSlope(seeded, NOW);
assert.equal(fit.samplesUsed, 5, 'all in-window observations are used');
assert.equal(fit.spanMinutes, 120, 'the fitted span is the real observed span');

const projected60 = forecast.projectHsi(62, seeded, 60, NOW);
assert.ok(projected60.value !== null && projected60.value >= 0 && projected60.value <= 100,
  'a projection is always clamped into the 0-100 index range');
assert.equal(projected60.basis, 'observed-slope');
assert.equal(projected60.projectedFrom, 62, 'the projection starts from the current measured score');

// Flat history projects to the current score and says so.
const flat = [{ at: minutesAgo(90), score: 50, trend: 'STEADY' }, { at: minutesAgo(30), score: 50, trend: 'STEADY' }];
const flatForecast = forecast.projectHsi(50, flat, 30, NOW);
assert.equal(flatForecast.value, 50, 'a flat observed slope keeps the score unchanged');
assert.match(flatForecast.note, /is flat/, 'a flat slope is disclosed as flat');

const all = forecast.buildNearTermForecast(62, seeded, NOW);
assert.equal(all.length, 2, 'both horizons are always produced');

/* -------------------------------------------------------------------------
 * 3. Explainability + MesoAI preparation structures.
 * ----------------------------------------------------------------------- */
const explain = await importModule(load('lib/hsi/explain.ts'));
assert.deepEqual(Object.keys(explain.HSI_CATEGORY_LABELS), ['environment', 'radar', 'reports', 'official', 'impact'],
  'the dashboard explains the five published categories');
assert.equal(explain.HSI_CATEGORY_LABELS.impact, 'Population Impact', 'category naming must match the Phase 20 spec');
assert.equal(explain.HSI_CATEGORY_LABELS.official, 'Official Signals', 'category naming must match the Phase 20 spec');
assert.deepEqual(Object.values(explain.HSI_EXPLAIN_WEIGHTS).reduce((sum, value) => sum + value, 0), 1,
  'explained weights must mirror the HSI weights and sum to 1');

const resultLike = {
  score: 82,
  level: 'Dangerous',
  bandLabel: 'Dangerous',
  confidence: 'HIGH',
  confidenceScore: 0.82,
  dataIncomplete: false,
  dataCompleteness: 0.95,
  contributors: [],
  factors: [
    { id: 'shear', category: 'radar', label: 'Gate-to-gate shear', effect: 'POSITIVE', value: 0.02, detail: 'Shear 0.0200 s⁻¹', points: 12, source: 'KLZK Level II' },
    { id: 'warning', category: 'official', label: 'Tornado Warning', effect: 'POSITIVE', value: 'Tornado Warning', detail: 'Active warning', points: 10, source: 'NWS' },
    { id: 'tds', category: 'radar', label: 'Debris signature', effect: 'NEGATIVE', value: false, detail: 'No debris signature observed', points: 0, source: 'KLZK dual-pol' },
    { id: 'cin', category: 'environment', label: 'CIN', effect: 'NEGATIVE', value: -40, detail: 'CIN -40 J/kg', points: -4, source: 'RAOB' },
    { id: 'population', category: 'impact', label: 'Population density', effect: 'NEGATIVE', value: 5, detail: 'Low density', points: 0, source: 'Census' },
  ],
  unavailable: [],
  summary: 'Dangerous for Arkansas HSI: gate-to-gate shear.',
  sourceCount: 5,
  subscores: { environment: 91, radar: 87, reports: 72, official: 80, impact: 64 },
  trend: 'RISING',
  nearTermHazardScore: 78,
};

const explanation = explain.buildHsiExplanation(resultLike);
assert.equal(explanation.score, 82);
assert.equal(explanation.threatLevel, 'Dangerous');
assert.equal(explanation.categoryBreakdown.map((category) => category.score).join(','), '91,87,72,80,64',
  'the category breakdown reports Environment, Radar, Reports, Official and Population Impact');
assert.equal(explanation.categoryBreakdown[0].weightPercent, 30, 'environment weight is reported');
assert.equal(explanation.categoryBreakdown[2].weightPercent, 20, 'reports weight is reported');
assert.equal(explanation.positive.length, 2, 'positive factors are separated');
assert.equal(explanation.negative.length, 1, 'only a genuine point reduction counts as negative');
assert.equal(explanation.negative[0].points, -4, 'the negative factor keeps its signed points');
assert.ok(explanation.positive.every((factor) => factor.direction === 'raises'));
assert.ok(explanation.neutral.some((factor) => factor.id === 'tds'),
  'a verified-absent factor with zero points is neutral, not a score reduction');
assert.equal(explanation.sourceStatus.filter((source) => !source.available).length, 0, 'all five sources are available here');
assert.match(explanation.caveat, /not a tornado prediction/i, 'every explanation carries the detection-only caveat');

const emptyExplanation = explain.buildHsiExplanation(null);
assert.equal(emptyExplanation.score, null, 'no result means no explanation score');
assert.equal(emptyExplanation.threatLevel, 'DATA INCOMPLETE');
assert.equal(emptyExplanation.sourceStatus.every((source) => source.available === false), true,
  'with no result every source reads as unavailable, which is the honest state');

const threat = explain.buildHsiThreatSummary(resultLike, 'Arkansas HSI');
assert.equal(threat.score, 82);
assert.equal(threat.primaryDrivers.length, 2, 'threat summaries list the ordered drivers');
assert.match(threat.headline, /HSI 82\/100 \(Dangerous\) for Arkansas HSI, trend rising, confidence HIGH/);
assert.match(threat.caveat, /not an EF estimate/i, 'threat summaries never imply EF ratings');

const forecastSummary = explain.buildHsiForecastSummary({
  areaLabel: 'Arkansas HSI',
  current: 82,
  confidence: 'HIGH',
  trend: 'RISING',
  horizons: [{
    minutes: 30, label: '30-minute HSI', value: 84, basis: 'observed-slope',
    note: 'linear continuation', confidence: 'MEDIUM', slopePerHour: 4,
  }],
});
assert.equal(forecastSummary.horizons[0].value, 84, 'the forecast summary keeps the computed value');
assert.match(forecastSummary.caveat, /not a tornado prediction/i);

const snapshot = explain.buildHsiDashboardSnapshot({
  areaLabel: 'Arkansas HSI',
  result: resultLike,
  history: seeded,
  forecast: {
    areaLabel: 'Arkansas HSI', current: 82, confidence: 'HIGH', trend: 'RISING',
    horizons: [{
      minutes: 30, label: '30-minute HSI', value: 84, basis: 'observed-slope',
      note: 'linear continuation', confidence: 'MEDIUM', slopePerHour: 4,
    }],
  },
  extraLimits: ['Scope: Arkansas HSI'],
});
assert.equal(snapshot.schema, 'mesovortex.hsi.explain.v1', 'the MesoAI payload is schema-tagged');
assert.equal(snapshot.score, 82);
assert.equal(snapshot.trendHistory.length, 5, 'the snapshot carries observed history for trend calculation');
assert.equal(snapshot.forecast.caveat, explain.HSI_CAVEAT, 'the snapshot cannot omit the caveat');
assert.ok(snapshot.limits.length >= 3, 'the snapshot states its limits');
assert.match(JSON.stringify(snapshot), /"score":82/, 'the snapshot is JSON-serializable for a future adapter');

/* -------------------------------------------------------------------------
 * 4. Dashboard component surface.
 * ----------------------------------------------------------------------- */
const dashboard = fs.readFileSync('components/hsi/HsiDashboard.tsx', 'utf8');
for (const marker of [
  'data-hsi-dashboard="true"',
  'data-hsi-dashboard-top="true"',
  'data-hsi-dashboard-breakdown="true"',
  'data-hsi-dashboard-factors="true"',
  'data-hsi-dashboard-trend="true"',
  'data-hsi-dashboard-forecast="true"',
  'data-hsi-dashboard-reasons="true"',
  'data-hsi-dashboard-confidence-drivers="true"',
  'data-hsi-dashboard-transparency="true"',
  'data-hsi-dashboard-mesoai="true"',
]) {
  assert.ok(dashboard.includes(marker), `dashboard must expose ${marker}`);
}
for (const section of ['HSI Score', 'Threat Level', 'Confidence', 'Trend',
  'Threat Breakdown', 'Contributing Factors', 'Trend Graph',
  'Reasons',
  'Forecast Panel', 'Current HSI', 'estimate.label',
  'Transparency', 'Available sources', 'Unavailable sources', 'Data completeness',
  'Confidence drivers',
  'MesoAI Preparation', 'Positive factors', 'Negative factors']) {
  assert.ok(dashboard.includes(section), `dashboard must display ${section}`);
}
assert.ok(dashboard.includes('Near-Term Hazard Potential'), 'the forecast panel must label itself as near-term hazard potential');
assert.ok(dashboard.includes('not a tornado prediction'), 'the forecast panel must state what it is not');
assert.ok(dashboard.includes('HSI_HISTORY_WINDOWS'), 'the trend graph must render every stored window (Last Hour, Last Six Hours, Last Day)');
/* Phase 20: reasons must come from the engine, not from a re-derivation. */
assert.ok(dashboard.includes('result.reasons.map'), 'reasons must be rendered from the engine result');
assert.ok(dashboard.includes('data-hsi-dashboard-reasons'), 'the reasons block must be observable');
assert.doesNotMatch(dashboard, /result\.reasons\.filter\(/ , 'reasons must be shown in full, not filtered');

/* Phase 20: confidence drivers must come from the engine's own detail. */
assert.ok(dashboard.includes('result.confidenceDetail.caps.map'), 'confidence caps must be rendered from the engine');
assert.ok(dashboard.includes('result.confidenceDetail.components'), 'confidence components must be rendered from the engine');
assert.match(dashboard, /Completeness.*Agreement.*Recency/s, 'all three confidence components must be shown');
assert.match(dashboard, /held the confidence level down/, 'a cap must be explained when present');
assert.match(dashboard, /No cap held the confidence level down/, 'the absence of a cap must be stated');

/* Phase 20: display-only. The dashboard must not score anything itself. */
assert.doesNotMatch(dashboard, /export function calculate/, 'the dashboard must not contain its own scorer');
assert.doesNotMatch(dashboard, /EnvironmentScore *= *\{/, 'the dashboard must not recompute category scores');
assert.ok(dashboard.includes('calculateHsi'), 'the dashboard must call the engine');
assert.match(dashboard, /const result = useMemo\(\(\) => calculateHsi\(/, 'the score must come from one calculateHsi call');
// The engine stays the authority: unchanged weights and bands.
const engine = fs.readFileSync('lib/hazard-severity.ts', 'utf8');
assert.match(engine, /environment: 0\.30,\s*\n\s*radar: 0\.30,\s*\n\s*reports: 0\.20,\s*\n\s*official: 0\.10,\s*\n\s*impact: 0\.10/, 'category weights must be untouched');
assert.match(engine, /label: 'Dangerous'/, 'threat bands must be untouched');
assert.doesNotMatch(engine, /Math\.random|fetch\(/, 'the engine must stay deterministic and offline');

assert.ok(dashboard.includes('buildNearTermForecast'), 'projections must come from the deterministic forecast module');
assert.ok(dashboard.includes('storeHsiHistoryPoint'), 'observations must be persisted for trend calculation');
assert.ok(dashboard.includes('loadHsiHistory'), 'stored history must be restored when the dashboard opens');
assert.ok(dashboard.includes('calculateHsi'), 'the score must come from the deterministic HSI engine');
assert.ok(dashboard.includes('buildHsiDashboardSnapshot'), 'the dashboard must build the Supernatur-ready payload');
assert.doesNotMatch(dashboard, /animate-(fade-in|slide-left|slide-right|bounce|pulse|spin)/, 'the dashboard must not use decorative looping animations');
assert.doesNotMatch(dashboard, /text-\[8px\]|text-\[9px\]/, 'the dashboard must not use sub-10px text');
assert.doesNotMatch(dashboard, /Math\.random/, 'the dashboard must not use randomness');

// Every zone must be present in the input loader, with no fabricated fallback.
const loader = fs.readFileSync('components/hsi/hsi-input-source.ts', 'utf8');
for (const marker of ['stormAnalysisToRadarInput', 'lightningToInput', 'spcCategoryAtPoint',
  '/api/radar/storm-analysis', '/api/lightning/glm', '/api/spc/outlooks', '/api/sounding/nearest', '/api/lsr']) {
  assert.ok(loader.includes(marker), `the shared loader must use ${marker}`);
}
assert.ok(loader.includes('timedOut'), 'a source timeout must be surfaced instead of hanging');

/* -------------------------------------------------------------------------
 * 5. App wiring: an "HSI" entry point opens the dashboard.
 * ----------------------------------------------------------------------- */
const page = fs.readFileSync('app/page.tsx', 'utf8');
assert.match(page, /HsiDashboard/, 'the page must mount the HSI dashboard');
assert.match(page, /data-menu-hsi-dashboard="true"/, 'the menu must expose the HSI dashboard entry point');
assert.match(page, /setHsiDashboardOpen\(\(v\) => !v\)/, 'the entry point must toggle the dashboard');
assert.match(page, /<HsiDashboard/, 'the dashboard must be rendered when open');
assert.match(page, /onClose=\{\(\) => setHsiDashboardOpen\(false\)\}/, 'the dashboard must close');
// The existing compact rail contract must survive Phase 20 untouched.
assert.match(page, /<HsiPanel/, 'the compact HSI panel must remain mounted');
assert.match(page, /data-menu-hsi-toggle="true"/, 'the existing HSI panel menu control must remain');
assert.match(page, /setHsiOpen\(\(v\) => !v\)/, 'the existing HSI panel toggle must remain');

console.log('PASS: Phase 20 HSI dashboard, explainability, trend engine, and MesoAI preparation contracts');