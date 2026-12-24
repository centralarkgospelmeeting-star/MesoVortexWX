import fs from 'node:fs';
import assert from 'node:assert/strict';

const read = (p) => fs.readFileSync(p, 'utf8');
const page = read('app/page.tsx');
const radarMap = read('components/RadarMap.tsx');
const analysis = read('lib/sounding/analysis.ts');
const forecastRoute = read('app/api/sounding/forecast/route.ts');
const policy = read('lib/radar/auto-radar-policy.ts');
const dataSources = read('lib/data-sources.ts');
const pkg = JSON.parse(read('package.json'));

let n = 0;
const ok = (name, fn) => { fn(); n++; console.log('ok - ' + name); };

ok('auto-radar metro-stability policy constants intact', () => {
  assert.match(policy, /AUTO_SWITCH_MIN_GAIN_KM = 30/);
  assert.match(policy, /AUTO_SWITCH_OWNERSHIP_GAIN_KM = 45/);
  assert.match(policy, /AUTO_SWITCH_OWNERSHIP_RADIUS_KM = 180/);
  assert.match(policy, /AUTO_SWITCH_MIN_INTERVAL_MS = 2000/);
  assert.match(policy, /metro-stability/);
  assert.match(page, /nearestRadarSite\(lat, lon, \{ network: 'NEXRAD' \}\)/);
});

ok('sounding trust fixes intact (LI sign, km/h winds, parcel anchor)', () => {
  assert.match(analysis, /LI = T_env\(500mb\) - T_parcel\(500mb\)/);
  assert.match(forecastRoute, /const KMH_TO_KT = 0\.5399568035/);
  assert.match(analysis, /l\.heightM !== null && l\.tempC !== null/);
});

ok('fastscan is honest 10s polling with verified-scan chip, no fake reveal', () => {
  assert.match(radarMap, /\}, 10_000\);/);
  assert.match(radarMap, /FASTSCAN ·/);
  assert.match(radarMap, /VERIFIED/);
  assert.match(radarMap, /NO VERIFIED SCAN TIME/);
  assert.match(radarMap, /not a verified ultra-low-latency feed/);
});

ok('palette persistence keys and application path intact', () => {
  assert.match(page, /mesovortex_custom_palettes_v1/);
  assert.match(page, /mesovortex_palette_by_product_v1/);
  assert.match(page, /paletteStops: selectedCustomPalette\?\.stops \?\? null/);
});

ok('point sounding pick-point affordance intact', () => {
  const panel = read('components/sounding/AtmosphericAnalysisPanel.tsx');
  assert.match(panel, /data-sounding-pick-point="true"/);
  assert.match(panel, /Click the map…/);
});

ok('cameras: DOT pilot PARTIAL, broader sources honestly pending', () => {
  assert.match(dataSources, /id: 'live-cameras',[\s\S]{0,900}status: 'PARTIAL'/, 'Phase 30: DOT pilot wired (Travel Midwest), broader camera sources still pending');
});

ok('blank-screen hydration gate still present', () => {
  assert.match(page, /data-hydration-shell="true"/);
  assert.match(page, /const \[hydrated, setHydrated\] = useState\(false\);/);
});

ok('phase 25 polish deliverables exist', () => {
  for (const f of [
    'auto-radar-validation.md',
    'sounding-validation.md',
    'fastscan-validation.md',
    'palette-workflow-report.md',
    'point-sounding-review.md',
    'camera-roadmap.md',
  ]) {
    assert.ok(fs.existsSync(`docs/phase25-operational-polish-field-validation/${f}`), `missing ${f}`);
  }
});

ok('phase 25 polish suite wired into verification', () => {
  assert.match(pkg.scripts['test:verify'], /test-phase25-polish-field-validation\.mjs/);
});

console.log(`Phase 25 polish field validation: ${n} checks passed`);
