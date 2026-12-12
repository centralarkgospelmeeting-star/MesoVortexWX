import fs from 'node:fs';
import assert from 'node:assert/strict';

const read = (p) => fs.readFileSync(p, 'utf8');
const page = read('app/page.tsx');
const radarMap = read('components/RadarMap.tsx');
const spcRoute = read('app/api/spc/outlooks/route.ts');
const pkg = JSON.parse(read('package.json'));

let n = 0;
const ok = (name, fn) => { fn(); n++; console.log('ok - ' + name); };

ok('map visibility: single-row scrollable mode pills, tighter nav padding', () => {
  assert.match(page, /flex min-w-0 flex-nowrap items-center justify-start gap-1 overflow-x-auto/);
  assert.match(page, /data-top-nav="true"[\s\S]{0,220}px-4 py-1\.5/);
});

ok('readability: radar inserted below first basemap label layer', () => {
  assert.match(radarMap, /const firstLabelId = \(map\.getStyle\(\)\?\.layers \|\| \[\]\)\.find\(\(layer: any\) => layer\.type === 'symbol'\)\?\.id;/);
  assert.match(radarMap, /const beforeId = firstLabelId \?\? \(map\.getLayer\(WARNINGS_FILL_ID\)/);
});

ok('tile perception: 400ms cross-fade default', () => {
  assert.match(read('lib/radar/render-config.ts'), /DEFAULT_RADAR_RASTER_FADE_DURATION = 400/);
  assert.match(read('scripts/test-phase18d-radar-refinement.mjs'), /DEFAULT_RADAR_RASTER_FADE_DURATION = 400/);
});

ok('SPC hazards: real files per hazard, invalid hazard rejected', () => {
  assert.match(spcRoute, /tornado: 'torn'/);
  assert.match(spcRoute, /day\$\{day\}otlk_\$\{hazardFile\}\.nolyr\.geojson/);
  assert.match(spcRoute, /Invalid hazard/);
  assert.match(spcRoute, /hazard: hazardLabel/);
  assert.doesNotMatch(spcRoute, /product=tornado.*categorical/i);
});

ok('phase 27 deliverables exist', () => {
  for (const f of [
    'map-visibility-report.md',
    'road-city-readability-report.md',
    'tile-loading-perception-report.md',
    'header-simplification-report.md',
    'spc-workflow-audit.md',
    'model-workflow-audit.md',
    'adaptive-theme-proposal.md',
  ]) {
    assert.ok(fs.existsSync(`docs/phase27-map-first-workstation-refinement/${f}`), `missing ${f}`);
  }
});

ok('phase 27 suite wired into verification', () => {
  assert.match(pkg.scripts['test:verify'], /test-phase27-map-first\.mjs/);
});

console.log(`Phase 27 map-first refinement: ${n} checks passed`);
