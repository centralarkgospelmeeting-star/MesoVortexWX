#!/usr/bin/env node
/**
 * Phase 19 — HSI deterministic engine contracts.
 *
 * The engine already delivered score, confidence, trend, reasons and a category
 * breakdown. Phase 19 removes the last non-deterministic classification path:
 * free-text recognition in the official category, replaced by a structured CAP
 * event-code table plus structured severity escalation.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';

const source = fs.readFileSync('lib/hazard-severity.ts', 'utf8');
const js = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2020 },
}).outputText;
const hsi = await import(`data:text/javascript;base64,${Buffer.from(js).toString('base64')}`);
const { calculateHsi, hsiCapEventFor, HSI_CAP_EVENT_CODES, hsiSeverityRank } = hsi;

const NOW = '2026-12-09T12:00:00.000Z';
const base = { areaLabel: 'Phase 19 Probe', now: NOW, recencyMinutes: 5, alertsAvailable: true };

/* ------------------------------------------------------------------ */
/* 1. No free-text recognition remains                                 */
/* ------------------------------------------------------------------ */
// The engine must never read prose to decide what an alert means.
assert.doesNotMatch(source, /function alertText/, 'the free-text scraper must be gone');
assert.doesNotMatch(source, /JSON\.stringify\(alert\.parameters\)/, 'CAP parameters must not be serialized into prose');
assert.doesNotMatch(source, /\.headline|\.description/, 'alert headlines and descriptions must never be read');
assert.doesNotMatch(source, /\/tornado\/i\.test|test\(alert\.event\)/, 'no regex may be matched against an event string');

/* ------------------------------------------------------------------ */
/* 2. Structured CAP taxonomy                                         */
/* ------------------------------------------------------------------ */
assert.ok(HSI_CAP_EVENT_CODES.length >= 10, 'the event-code table must cover the warning families');
for (const entry of HSI_CAP_EVENT_CODES) {
  assert.ok(entry.code && entry.code.length > 0, 'every code needs a value');
  assert.ok(['tornado', 'severe', 'flood'].includes(entry.family), `${entry.code} family`);
  assert.ok(['warning', 'watch'].includes(entry.product), `${entry.code} product`);
  assert.ok(entry.points > 0 && entry.points <= 30, `${entry.code} points within the official band`);
}

/* Exact match only: fuzzy or embedded strings must not resolve. */
assert.equal(hsiCapEventFor('Tornado Warning')?.points, 16);
assert.equal(hsiCapEventFor('Tornado Emergency')?.points, 30);
assert.equal(hsiCapEventFor('Flash Flood Emergency')?.points, 14);
assert.equal(hsiCapEventFor('Flash Flood Emergency')?.label, 'Flash Flood Emergency');
for (const fuzzy of [
  'Tornado Emergency!!!', 'A Tornado Warning', 'Tornado Warning and Flood Warning',
  'Severe Thunderstorm Warning (Pulaski County)', 'Flash Flood Warning — issued by NWS',
  '', '   ', null, undefined, 42,
]) {
  assert.equal(hsiCapEventFor(fuzzy), null, `fuzzy/embedded value must not resolve: ${JSON.stringify(fuzzy)}`);
}

/* Structured severity is the only escalation signal. */
assert.equal(hsiSeverityRank('Extreme'), 3);
assert.equal(hsiSeverityRank('Severe'), 2);
assert.equal(hsiSeverityRank('Moderate'), 1);
assert.equal(hsiSeverityRank('Unknown'), 0);
assert.equal(hsiSeverityRank(null), 0);

/* ------------------------------------------------------------------ */
/* 3. Prose cannot move the score                                     */
/* ------------------------------------------------------------------ */
const withLyingProse = calculateHsi({
  ...base,
  alerts: [{
    event: 'Tornado Warning', category: 'warning', severity: 'Moderate', areaDesc: 'Pulaski County',
    headline: 'TORNADO EMERGENCY CONFIRMED CATASTROPHIC DESTRUCTIVE PDS',
    description: 'This is a confirmed catastrophic destructive tornado emergency.',
    parameters: { emergency: 'YES', 'particularly-dangerous-situation': true },
  }],
});
const withoutProse = calculateHsi({
  ...base,
  alerts: [{ event: 'Tornado Warning', category: 'warning', severity: 'Moderate', areaDesc: 'Pulaski County' }],
});
assert.equal(withLyingProse.subscores.official, withoutProse.subscores.official,
  'prose must not change the official category');
assert.equal(withLyingProse.score, withoutProse.score, 'prose must not change the score');
assert.equal(withLyingProse.factors[0].label, 'Tornado Warning',
  'the factor must name the structured event code, not the prose');

/* Structured severity escalates, and only that. */
const escalated = calculateHsi({
  ...base,
  alerts: [{ event: 'Tornado Warning', category: 'warning', severity: 'Extreme', areaDesc: 'Pulaski County' }],
});
assert.equal(escalated.factors[0].label, 'Tornado Emergency', 'structured Extreme escalates to the family top tier');
assert.equal(escalated.subscores.official, 30);

/* An unknown CAP code stays an ordinary other-warning. */
const unknown = calculateHsi({
  ...base,
  alerts: [{ event: 'Blizzard Warning', category: 'warning', areaDesc: 'Test County' }],
});
assert.equal(unknown.factors[0].label, 'Other NWS warning');
assert.equal(unknown.factors[0].points, 3);

/* ------------------------------------------------------------------ */
/* 4. Determinism                                                     */
/* ------------------------------------------------------------------ */
const probe = {
  ...base,
  alerts: [{ event: 'Tornado Warning', category: 'warning', severity: 'Moderate', areaDesc: 'Pulaski County' }],
};
const runs = new Set();
for (let index = 0; index < 50; index++) {
  runs.add(JSON.stringify(calculateHsi(probe)));
}
assert.equal(runs.size, 1, 'identical inputs must always produce identical output');
assert.doesNotMatch(source, /Math\.random/, 'no randomness');
assert.doesNotMatch(source, /fetch\(/, 'no network access');

/* ------------------------------------------------------------------ */
/* 5. Returned contract: score, confidence, trend, reasons, breakdown  */
/* ------------------------------------------------------------------ */
const result = calculateHsi(probe);
for (const field of ['score', 'level', 'bandLabel', 'confidence', 'confidenceScore', 'trend', 'trendDetails', 'reasons', 'contributors', 'factors', 'subscores', 'dataCompleteness', 'summary']) {
  assert.ok(field in result, `calculateHsi must return ${field}`);
}
assert.deepEqual(Object.keys(result.subscores), ['environment', 'radar', 'reports', 'official', 'impact'],
  'the category breakdown must be the five named categories');
assert.equal(result.subscores.official, result.officialScore, 'official subscores must mirror the named output');

/* ------------------------------------------------------------------ */
/* 6. Existing calibration must not have shifted                     */
/* ------------------------------------------------------------------ */
const emergencyOnly = calculateHsi({
  ...base,
  alerts: [{ event: 'Tornado Emergency', category: 'warning', areaDesc: 'Pulaski County' }],
});
assert.ok(emergencyOnly.score !== null && emergencyOnly.score <= 10,
  'a lone emergency is still bounded by the 10% official weight');

const maxOfficialOnly = calculateHsi({
  areaLabel: 'Official Only', now: NOW, recencyMinutes: 5, alertsAvailable: true,
  alerts: [
    { event: 'Tornado Emergency', category: 'warning', areaDesc: 'Pulaski County' },
    { event: 'Severe Thunderstorm Warning', category: 'warning', severity: 'Extreme', description: 'Destructive' },
    { event: 'Flash Flood Emergency', category: 'warning', areaDesc: 'Pulaski County' },
  ],
  outlook: { available: true, day: '1', category: 'HIGH' },
  fireWeatherOutlook: { available: true, category: 'EXTREME' },
  ero: { available: true, category: 'HIGH' },
  tornadoProbability: 45, hailProbability: 50, windProbability: 50,
  flashFloodRisk: 'high', tropicalImpact: 'high', winterImpact: 'high',
});
assert.ok(maxOfficialOnly.score !== null && maxOfficialOnly.score <= 10,
  'official signals alone remain bounded by 10%');
assert.equal(maxOfficialOnly.subscores.official, 100, 'the official category can still saturate');

console.log('PASS: Phase 19 HSI deterministic engine contracts');