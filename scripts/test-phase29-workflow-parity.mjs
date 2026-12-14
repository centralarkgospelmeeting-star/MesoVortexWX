import fs from 'node:fs';
import assert from 'node:assert/strict';

const read = (p) => fs.readFileSync(p, 'utf8');
const page = read('app/page.tsx');
const banner = read('components/ProductInfoBanner.tsx');
const card = read('components/WeatherWiseRadarCard.tsx');
const radarMap = read('components/RadarMap.tsx');
const pkg = JSON.parse(read('package.json'));

let n = 0;
const ok = (name, fn) => { fn(); n++; console.log('ok - ' + name); };

ok('legend banner is a floating pill, nav offset adjusted', () => {
  assert.match(banner, /rounded-full border border-slate-700\/70 bg-\[#0a111d\]\/85/);
  assert.match(banner, /w-fit max-w-\[calc\(100vw-1rem\)\]/);
  assert.match(page, /top-\[38px\]/);
});

ok('header pills translucent (controls recede, alerts stay solid)', () => {
  assert.match(page, /bg-\[#181c22\]\/85 p-0\.5 shadow-lg backdrop-blur-sm/);
  assert.match(page, /bg-\[#181c22\]\/85 px-3 py-1 shadow-lg border border-slate-700 backdrop-blur-sm/);
});

ok('bottom card fits viewport and scrolls instead of clipping', () => {
  assert.match(card, /max-w-\[calc\(100vw-1\.5rem\)\] font-sans/);
  assert.match(card, /flex max-w-full items-center gap-1\.5 overflow-x-auto/);
});

ok('quick SR-R/SR-V product buttons in compact bar', () => {
  assert.match(card, /data-quick-products="true"/);
  assert.match(card, /data-quick-product=\{key\}/);
  assert.match(card, /onSelectProduct\(key\)/);
});

ok('station plots never disappear — declustered at national zoom', () => {
  assert.match(radarMap, /sampleByGrid|declusterStationPlots/);
  assert.match(radarMap, /zoom - 3\.5/);
  assert.doesNotMatch(radarMap, /if \(zoom < 4\.5\) \{[\s\S]{0,100}clearRect/);
});

ok('report layers never cluster — individual markers at all zooms', () => {
  assert.match(radarMap, /sampleReports/);
  assert.doesNotMatch(radarMap, /REPORT_CLUSTER_LAYER_ID/);
  assert.doesNotMatch(radarMap, /REPORT_CLUSTER_COUNT_ID/);
  assert.match(radarMap, /REPORT_POINT_LAYER_ID, type: 'circle', minzoom: 3\.5/);
  assert.match(radarMap, /SPOTTER_POSITION_LAYER_ID,\s+type: 'circle',\s+minzoom: 3\.5/);
  assert.match(radarMap, /SPOTTER_HALO_LAYER_ID,\s+type: 'circle',\s+minzoom: 3\.5/);
});

ok('expanded favorites denser (h-9 preview)', () => {
  assert.match(card, /flex h-9 w-full items-center justify-center/);
});

ok('parity report exists', () => {
  assert.ok(fs.existsSync('docs/phase29-weatherwise-workflow-parity/parity-report.md'));
});

ok('phase 29 suite wired into verification', () => {
  assert.match(pkg.scripts['test:verify'], /test-phase29-workflow-parity\.mjs/);
});

console.log(`Phase 29 workflow parity: ${n} checks passed`);
