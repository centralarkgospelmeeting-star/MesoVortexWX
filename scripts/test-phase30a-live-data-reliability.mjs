import fs from 'node:fs';
import assert from 'node:assert/strict';

const read = (p) => fs.readFileSync(p, 'utf8');
const polar = read('lib/radar/level2-polar.ts');
const glm = read('app/api/lightning/glm/route.ts');
const radarMap = read('components/RadarMap.tsx');
const panel = read('components/sounding/AtmosphericAnalysisPanel.tsx');
const quad = read('components/SynchronizedQuadView.tsx');
const pkg = JSON.parse(read('package.json'));

let n = 0;
const ok = (name, fn) => { fn(); n++; console.log('ok - ' + name); };

ok('Level II load retries once before negative-caching failure', () => {
  assert.match(polar, /const attemptLoad = async/);
  assert.match(polar, /attemptLoad\(\)\.catch\(async \(firstError\)/);
});

ok('GLM decoder is self-contained Node + h5wasm (no Python venv)', () => {
  assert.match(glm, /spawn\(process\.execPath/);
  assert.match(glm, /scripts', 'glm_fetch\.mjs/);
  assert.ok(!/GLM_PYTHON|python3/.test(glm));
});

ok('Skew-T shades positive-buoyancy (CAPE) area', () => {
  assert.match(panel, /shade positive buoyancy/);
  assert.match(panel, /rgba\(251,191,36,0\.20\)/);
});

ok('spotter halo layer opens popup too', () => {
  assert.match(radarMap, /map\.on\('click', SPOTTER_HALO_LAYER_ID, openSpotterPopup\)/);
});

ok('quad view contained: min-h-0 grid/panes, truncated labels', () => {
  assert.match(quad, /grid min-h-0 flex-1/);
  assert.match(quad, /relative h-full min-h-0 w-full overflow-hidden/);
  assert.match(quad, /max-w-\[calc\(100%-1rem\)\] truncate/);
});

ok('tower pills compact below zoom 7', () => {
  assert.match(radarMap, /if \(pillZoom < 7\) \{ pill\.style\.fontSize = '8px'/);
});

ok('phase 30a suite wired into verification', () => {
  assert.match(pkg.scripts['test:verify'], /test-phase30a-live-data-reliability\.mjs/);
});

console.log(`Phase 30A live data reliability: ${n} checks passed`);
