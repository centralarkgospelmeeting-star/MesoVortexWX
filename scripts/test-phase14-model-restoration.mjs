#!/usr/bin/env node
/** Phase 14 model restoration: verified model fields only, no synthetic meteorology. */
import assert from 'node:assert/strict';
import fs from 'node:fs';

const registry = fs.readFileSync('lib/model-registry.ts', 'utf8');
const matrix = fs.readFileSync('lib/model-capability-matrix.ts', 'utf8');
const radarMap = fs.readFileSync('components/RadarMap.tsx', 'utf8');

const requestedFields = ['temp', 'dewpoint', 'wind', 'precip', 'mslp', 'sbcape', 'cin', 'avort', 'ref'];

function fieldBlock(modelId, fieldId) {
  const modelStart = registry.indexOf(`id: '${modelId}'`);
  assert.ok(modelStart !== -1, `model entry exists: ${modelId}`);
  const fieldStart = registry.indexOf(`{ id: '${fieldId}'`, modelStart);
  assert.ok(fieldStart !== -1, `${modelId} field exists: ${fieldId}`);
  const nextModel = registry.indexOf('\n    id: \'', fieldStart);
  const nextField = registry.indexOf("{ id: '", fieldStart + 10);
  let end = Infinity;
  if (nextField !== -1) end = Math.min(end, nextField);
  if (nextModel !== -1) end = Math.min(end, nextModel);
  return registry.slice(fieldStart, end === Infinity ? undefined : end);
}

// Registry supports both verified WMS layers and verified tile templates.
assert.match(registry, /wmsBaseUrl\?: string/, 'model registry supports per-field WMS base URL');
assert.match(registry, /tileUrlTemplate\?: string/, 'model registry supports verified tile templates');

// GDPS verified GeoMet fields.
for (const fieldId of ['temp', 'dewpoint', 'wind', 'precip', 'mslp', 'sbcape', 'cin', 'avort']) {
  const block = fieldBlock('gdps', fieldId);
  assert.match(block, /status: 'READY_NOW'/, `GDPS ${fieldId} is WORKING`);
  assert.match(block, /wmsLayer: 'GDPS_15km_/, `GDPS ${fieldId} has a verified GeoMet layer`);
  assert.match(block, /wmsBaseUrl: 'https:\/\/geo\.weather\.gc\.ca\/geomet'/, `GDPS ${fieldId} uses the verified GeoMet WMS base URL`);
}

// HRRR composite reflectivity is the verified Phase 14 model tile product.
const hrrrRef = fieldBlock('hrrr', 'ref');
assert.match(hrrrRef, /status: 'READY_NOW'/, 'HRRR composite reflectivity is WORKING');
assert.match(hrrrRef, /tileUrlTemplate: 'https:\/\/mesonet\.agron\.iastate\.edu\/cache\/tile\.py\/1\.0\.0\/hrrr::REFD-F0000-0\/\{z\}\/\{x\}\/\{y\}\.png'/, 'HRRR composite reflectivity uses the verified IEM TMS');

// Honest unavailable fields remain unavailable with no placeholders.
for (const modelId of ['hrrr', 'rap', 'gfs', 'nam3km']) {
  const fields = modelId === 'hrrr'
    ? requestedFields.filter((f) => f !== 'ref')
    : requestedFields;
  for (const fieldId of fields) {
    const block = fieldBlock(modelId, fieldId);
    assert.match(block, /status: 'NEEDS_SOURCE'/, `${modelId} ${fieldId} is UNAVAILABLE`);
    assert.doesNotMatch(block, /status: 'READY_NOW'/, `${modelId} ${fieldId} must not be marked ready without a verified source`);
  }
}

// Map rendering honors both verified WMS and verified tile templates.
assert.match(radarMap, /field\.tileUrlTemplate/, 'RadarMap renders verified model tile templates');
assert.match(radarMap, /field\.wmsBaseUrl \|\| 'https:\/\/geo\.weather\.gc\.ca\/geomet'/, 'RadarMap renders verified model WMS layers');
assert.match(radarMap, /data-model-status=\{modelStatus\.state\}/, 'model status is visible on the map');
assert.match(radarMap, /DATA UNAVAILABLE/, 'map preserves DATA UNAVAILABLE for missing model fields');

// Matrix semantics: zero verified fields means UNAVAILABLE, not PARTIAL.
assert.match(matrix, /function capOf\(status: ModelStatus, readyFields: number\)/, 'capability matrix accounts for verified field count');
assert.match(matrix, /readyFields > 0\) return 'PARTIAL'/, 'NEEDS_SOURCE with verified fields is PARTIAL');
assert.match(matrix, /return 'UNAVAILABLE'/, 'NEEDS_SOURCE with no verified fields is UNAVAILABLE');

// No synthetic model meteorology is introduced by Phase 14.
assert.doesNotMatch(registry, /SYNTHETIC/, 'model registry contains no synthetic products');

console.log('PASS: Phase 14 model restoration');