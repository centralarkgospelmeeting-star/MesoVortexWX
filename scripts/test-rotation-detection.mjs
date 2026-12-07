#!/usr/bin/env node
/** Deterministic rotation detection contracts. Detection only. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';

const source = fs.readFileSync('lib/radar/rotation-detection.ts', 'utf8');
const js = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2020 },
}).outputText;
const mod = await import(`data:text/javascript;base64,${Buffer.from(js).toString('base64')}`);
const {
  assessStormRotation,
  detectRotation,
  rotationMarkersFromAnalysis,
  rotationMarkersGeoJson,
} = mod;

/* No AI/probability/EF behavior in the engine source. */
assert.doesNotMatch(source, /Math\.random|fetch\(/, 'rotation engine must be deterministic and offline');
assert.doesNotMatch(source, /efScore|efEstimate|ef-?scale\s*(score|rating)|tornadoProbability|probability:/i, 'rotation engine must not compute probability or EF score');
assert.ok(!('tornadoProbability' in (mod.HSI_WEIGHTS || {})), 'no probability output is exported');

/* Detection classifications and explanation. */
const weak = detectRotation({
  velocityDeltaKt: 25,
  azimuthalShearS1: 0.002,
  normalizedRotation: 0.5,
  rangeKm: 42,
  bearingDegrees: 212,
  elevationDegrees: 0.5,
  lat: 34.8,
  lon: -92.3,
  dealiasingQuality: 'usable',
  sampleCount: 12,
  stormMotionCorrected: false,
});
assert.ok(weak, 'screening threshold must produce a marker');
assert.equal(weak.classification, 'WEAK');
assert.ok(weak.strength >= 1 && weak.strength <= 99);
assert.equal(weak.confidence, 'HIGH');
assert.equal(weak.trend, 'UNKNOWN', 'no history must not fabricate a trend');
const weakKeys = Object.keys(weak).concat(Object.keys(weak.metrics));
assert.ok(!weakKeys.some((key) => /probability|ef|tornado/i.test(key)), 'no probability/EF keys on output');
assert.ok(weak.whyFlagged.length > 0, 'flag reason must be explainable');
assert.ok(weak.disclaimer.includes('Not a tornado'), 'marker must carry a tornado disclaimer');

const strong = detectRotation({
  velocityDeltaKt: 45,
  azimuthalShearS1: 0.007,
  gateToGateShearS1: 0.007,
  normalizedRotation: 2,
  rangeKm: 58,
  bearingDegrees: 91,
  elevationDegrees: 1.5,
  lat: 34.8,
  lon: -92.3,
  dealiasingQuality: 'usable',
  sampleCount: 12,
  stormMotionCorrected: true,
  stormRelativeVelocityKt: 30,
});
assert.equal(strong.classification, 'STRONG');
assert.ok(strong.metrics.gateToGateShearS1 === 0.007, 'gate-to-gate metric is preserved');

const intense = detectRotation({
  velocityDeltaKt: 70,
  stormRelativeVelocityKt: 70,
  azimuthalShearS1: 0.015,
  gateToGateShearS1: 0.015,
  normalizedRotation: 3,
  rangeKm: 88,
  bearingDegrees: 12,
  lat: 34.8,
  lon: -92.3,
  dealiasingQuality: 'usable',
  sampleCount: 12,
  stormMotionCorrected: true,
});
assert.equal(intense.classification, 'INTENSE');
assert.equal(intense.strength, 100);

const below = detectRotation({
  velocityDeltaKt: 10,
  azimuthalShearS1: 0.001,
  normalizedRotation: 0.2,
});
assert.equal(below, null, 'below screening thresholds must not be flagged');

/* Confidence is reduced when inputs are missing/partial. */
const low = detectRotation({
  velocityDeltaKt: 30,
  azimuthalShearS1: 0.003,
  dealiasingQuality: 'unavailable',
  sampleCount: 2,
  stormMotionCorrected: false,
});
assert.equal(low.confidence, 'LOW');
assert.ok(low.unavailableInputs.length > 0, 'unavailable inputs are disclosed');

/* Determinism: same input => same output. */
const a = detectRotation({
  velocityDeltaKt: 45,
  azimuthalShearS1: 0.007,
  normalizedRotation: 2,
  rangeKm: 58,
  bearingDegrees: 91,
  lat: 34.8,
  lon: -92.3,
  dealiasingQuality: 'usable',
  sampleCount: 12,
  stormMotionCorrected: true,
});
const b = detectRotation({
  velocityDeltaKt: 45,
  azimuthalShearS1: 0.007,
  normalizedRotation: 2,
  rangeKm: 58,
  bearingDegrees: 91,
  lat: 34.8,
  lon: -92.3,
  dealiasingQuality: 'usable',
  sampleCount: 12,
  stormMotionCorrected: true,
});
assert.deepEqual(JSON.parse(JSON.stringify(a)), JSON.parse(JSON.stringify(b)), 'same inputs must produce the same marker');

/* Trend uses history samples, not prediction. */
const withHistory = detectRotation(
  {
    velocityDeltaKt: 45,
    azimuthalShearS1: 0.007,
    normalizedRotation: 2,
    rangeKm: 58,
    bearingDegrees: 91,
    lat: 34.8,
    lon: -92.3,
    dealiasingQuality: 'usable',
    sampleCount: 12,
    stormMotionCorrected: true,
  },
  {
    history: [
      { at: '2026-12-05T00:00:00.000Z', velocityDeltaKt: 20, azimuthalShearS1: 0.002, normalizedRotation: 0.5 },
      { at: '2026-12-05T00:30:00.000Z', velocityDeltaKt: 22, azimuthalShearS1: 0.002, normalizedRotation: 0.5 },
    ],
  }
);
assert.equal(withHistory.trend, 'RISING');
assert.ok(withHistory.trendDelta !== null, 'trend delta is reported');

/* Storm-analysis conversion uses measured upstream diagnostics only. */
const analysis = {
  scanTime: '2026-12-05T00:45:00.000Z',
  quality: { stormMotionCorrected: false, singleRadar: true, archive: false },
  sweeps: [
    {
      velocity: {
        measuredRadials: 720,
        nyquistRadials: 720,
        dealiasing: { available: true, quality: 'usable' },
      },
      nrot: { maxCyclonic: 1.4 },
    },
  ],
  rotationCouplets: [
    {
      lat: 34.8,
      lon: -92.3,
      rangeKm: 52.1,
      bearingDegrees: 214,
      elevationDegrees: 0.5,
      deltaVelocityKt: 41,
      azimuthalShearS1: 0.0068,
      diameterKm: 2.2,
    },
  ],
  nrotPeaks: [
    {
      lat: 34.79,
      lon: -92.29,
      rangeKm: 52.4,
      bearingDegrees: 214.2,
      elevationDegrees: 0.5,
      nrot: 1.36,
      azimuthalShearS1: 0.0071,
      sampleCount: 12,
      fitWindow: '5x5',
    },
  ],
};

const markers = rotationMarkersFromAnalysis(analysis);
assert.ok(markers.length >= 1, 'measured couplet/NROT diagnostics must produce a marker');
assert.equal(markers[0].source, 'NOAA NEXRAD Level II');
assert.ok(markers[0].whyFlagged.some((reason) => /Couplet ΔV is/.test(reason)), 'couplet reason is shown');
assert.ok(markers[0].metrics.azimuthalShearS1 === 0.0068, 'upstream shear is preserved');
assert.equal(markers[0].metrics.stormRelativeVelocityKt, null, 'missing storm-relative velocity stays unavailable');

const detection = assessStormRotation(analysis);
assert.equal(detection.available, true);
assert.equal(detection.detector, 'DETERMINISTIC_ROTATION_DETECTION_ONLY');
assert.equal(detection.trend, 'UNKNOWN', 'one scan cannot synthesize a trend without history');

const geoJson = rotationMarkersGeoJson(detection);
assert.equal(geoJson.points.type, 'FeatureCollection');
assert.equal(geoJson.rings.type, 'FeatureCollection');
assert.equal(geoJson.points.features[0].geometry.type, 'Point');
assert.equal(geoJson.rings.features[0].geometry.type, 'Polygon');
assert.deepEqual(geoJson.rings.features[0].geometry.coordinates[0][0], geoJson.rings.features[0].geometry.coordinates[0].slice(-1)[0], 'ring is closed');

const emptyDetection = assessStormRotation(null);
assert.equal(emptyDetection.available, false);
assert.equal(emptyDetection.markers.length, 0);
assert.equal(rotationMarkersGeoJson(emptyDetection).points.features.length, 0);

/* UI/display integration: markers, explanations, metrics, trend, no probability/EF. */
const page = fs.readFileSync('app/page.tsx', 'utf8');
const radarMap = fs.readFileSync('components/RadarMap.tsx', 'utf8');
const panel = fs.readFileSync('components/radar/StormAnalysisPanel.tsx', 'utf8');

assert.match(page, /setRotationDetection\(null\)[\s\S]*?setProduct\('ref'\)/, 'closing storm analysis clears the rotation overlay');
assert.match(page, /rotationAnalysis: rotationDetection/, 'rotation detection is passed to the map');
assert.match(page, /if \(product !== 'storm_analysis'\) setRotationDetection\(null\);/, 'stale rotation markers are cleared when the product changes');

for (const layerName of ['mv-rotation-detection-source', 'mv-rotation-detection-ring-source', 'mv-rotation-detection-ring-fill', 'mv-rotation-detection-ring-line', 'mv-rotation-detection-halo']) {
  assert.ok(radarMap.includes(layerName), `radar display must include ${layerName}`);
}
assert.match(radarMap, /setPaintProperty\(ROTATION_MARKER_HALO_ID, 'circle-opacity'/, 'optional subtle pulse animation only changes visual paint properties');
assert.doesNotMatch(radarMap, /tornado probability|Tornado Probability|EF [0-5]/, 'radar display must not add tornado probability or EF text');
assert.match(radarMap, /Gate-to-gate shear:/, 'rotation popup explains gate-to-gate shear');
assert.match(radarMap, /Velocity delta:/, 'rotation popup explains velocity delta');
assert.match(radarMap, /<strong>Trend:<\/strong>/, 'rotation popup explains rotation trend');
assert.match(radarMap, /whyFlagged/, 'rotation popup explains why the marker was flagged');

for (const displayItem of ['data-rotation-detection-panel', 'Strength', 'Confidence', 'Trend', 'Gate-to-gate', 'Why flagged']) {
  assert.ok(panel.includes(displayItem), `analysis panel must display ${displayItem}`);
}
assert.match(panel, /never generates tornado probability and never estimates EF scale/, 'analysis panel states the detection-only limit');

console.log('PASS: Rotation detection engine deterministic contracts');