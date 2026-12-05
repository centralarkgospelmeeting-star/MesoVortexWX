#!/usr/bin/env node
/** Phase 13 outlook restoration contracts: verified products only. */
import assert from 'node:assert/strict';
import fs from 'node:fs';

const lib = fs.readFileSync('lib/outlooks.ts', 'utf8');
const page = fs.readFileSync('app/page.tsx', 'utf8');
const radarMap = fs.readFileSync('components/RadarMap.tsx', 'utf8');
const fireRoute = fs.readFileSync('app/api/spc/fire-outlooks/route.ts', 'utf8');
const droughtRoute = fs.readFileSync('app/api/drought/usdm/route.ts', 'utf8');
const severeCapabilities = fs.readFileSync('lib/capabilities/severe-capabilities.ts', 'utf8');

const products = ['spc_convective', 'spc_fire', 'wpc_ero', 'usdm_drought'];

for (const id of products) {
  assert.ok(lib.includes(`id: '${id}'`), `outlook registry must include ${id}`);
}

// Convective/fire/ERO are day-parameterized; drought is current-week data.
assert.match(lib, /id: 'spc_convective'[\s\S]*?endpoint: \(day\) => `\/api\/spc\/outlooks\?day=\$\{day\}`/, 'convective endpoint wired');
assert.match(lib, /id: 'spc_fire'[\s\S]*?endpoint: \(day\) => `\/api\/spc\/fire-outlooks\?day=\$\{day\}`/, 'fire endpoint wired');
assert.match(lib, /id: 'wpc_ero'[\s\S]*?endpoint: \(day\) => `\/api\/wpc\/ero\?day=\$\{day\}`/, 'ERO endpoint wired');
assert.match(lib, /id: 'usdm_drought'[\s\S]*?days: \[\],/, 'drought has no day parameter');
assert.match(lib, /id: 'usdm_drought'[\s\S]*?endpoint: \(\) => '\/api\/drought\/usdm'/, 'drought endpoint wired');

// Fire route uses the real NOAA SPC_firewx MapServer service, not stale 404 paths.
assert.match(fireRoute, /SERVICE_BASE = 'https:\/\/mapservices\.weather\.noaa\.gov\/vector\/rest\/services\/fire_weather\/SPC_firewx\/MapServer'/, 'fire route uses verified MapServer');
assert.doesNotMatch(fireRoute, /day1fireotlk_cat\.nolyr\.geojson/, 'stale 404 fire URL must not be the implementation source');
assert.match(fireRoute, /day < 1 \|\| day > 8/, 'fire route supports Days 1-8');

// Drought route uses the real IEM USDM GeoJSON service.
assert.match(droughtRoute, /SOURCE = 'https:\/\/mesonet\.agron\.iastate\.edu\/geojson\/usdm\.py'/, 'drought route uses verified IEM USDM service');
assert.match(droughtRoute, /NDMC, NOAA, USDA via Iowa Environmental Mesonet/, 'drought attribution is explicit');

// Outlooks workspace owns a product selector and passes it to the map.
assert.match(page, /data-outlook-product="true"/, 'outlook product selector exists');
assert.match(page, /setOutlookProduct\(next\)/, 'product selector is stateful');
assert.match(page, /outlookProduct,\n\s*outlookOpacity,\n\s*radarOpacity/, 'map receives selected outlook product');
assert.match(radarMap, /outlookProduct = DEFAULT_OUTLOOK_PRODUCT/, 'RadarMap accepts the outlook product');
assert.match(radarMap, /OUTLOOK_SOURCE_ID = 'mv-outlook-source'/, 'outlook map source exists');
for (const layer of ['OUTLOOK_FILL_ID', 'OUTLOOK_LINE_ID', 'OUTLOOK_LABEL_ID']) {
  assert.ok(radarMap.includes(`${layer} = 'mv-`), `outlook map layer exists: ${layer}`);
}
assert.match(radarMap, /data-outlook-status={outlookStatus\.state}/, 'outlook loading/error state is visible');
assert.match(radarMap, /outlookFeatureColors\(product\.id, props\)/, 'map colors derive from real outlook fields');

// Honest capability status.
for (const id of products) {
  const start = severeCapabilities.indexOf(`{ id: '${id}'`);
  assert.ok(start !== -1, `capability entry exists for ${id}`);
  const entry = severeCapabilities.slice(start, severeCapabilities.indexOf('},', start) + 1);
  assert.match(entry, /status: 'WORKING'/, `${id} must be marked WORKING`);
}

console.log('PASS: Phase 13 outlook restoration');