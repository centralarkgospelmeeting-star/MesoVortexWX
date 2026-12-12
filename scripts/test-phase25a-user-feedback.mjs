import fs from 'node:fs';
import assert from 'node:assert/strict';

const read = (p) => fs.readFileSync(p, 'utf8');
const page = read('app/page.tsx');
const radarMap = read('components/RadarMap.tsx');
const panel = read('components/sounding/AtmosphericAnalysisPanel.tsx');
const pkg = JSON.parse(read('package.json'));

let n = 0;
const ok = (name, fn) => { fn(); n++; console.log('ok - ' + name); };

ok('persistent AUTO/LOCKED/MANUAL indicator in top bar', () => {
  assert.match(page, /data-auto-radar-mode=\{autoRadarMode\}/);
  assert.match(page, /const autoRadarMode: 'AUTO' \| 'LOCKED' \| 'MANUAL' = radarLocked \? 'LOCKED' : autoRadar \? 'AUTO' : 'MANUAL';/);
  assert.match(page, /RADAR · \{autoRadarMode\}/);
  assert.match(page, /Radar locked: the site will not change while you pan/);
  assert.match(page, /Auto radar: the site follows the nearest NEXRAD/);
  assert.match(page, /Manual radar: auto-follow is off/);
});

ok('indicator sits in the always-visible top nav, not only the workspace', () => {
  const indicator = page.indexOf('data-auto-radar-mode');
  const topNav = page.indexOf('data-top-nav="true"');
  assert.ok(indicator > topNav, 'indicator must be inside/after top-nav start');
  // workspace lock control still exists alongside it
  assert.match(read('components/RadarWorkspace.tsx'), /data-radar-lock="true"/);
});

ok('radar starts on style.load (earlier first useful image), exactly once', () => {
  assert.match(radarMap, /map\.on\('style\.load', startRadarOnce\);/);
  assert.match(radarMap, /let radarStarted = false;/);
  assert.match(radarMap, /const startRadarOnce = \(\) => \{/);
  assert.match(radarMap, /startRadarOnce\(\);/);
  // fallback retained on full load
  assert.match(radarMap, /map\.on\('load', \(\) => \{/);
});

ok('first-load SR explanation distinguishes Level II decode delay', () => {
  assert.match(radarMap, /Live Level II decode — super-resolution takes a few seconds; the basemap is ready now/);
  assert.match(radarMap, /level2MomentForProduct\(product\)/);
  assert.match(radarMap, /Newer scan loading — the previous volume is still on screen/);
});

ok('equivalent products share palette assignment (ref/super_res_ref, vel/super_res_vel)', () => {
  assert.match(page, /PALETTE_EQUIVALENT_GROUPS/);
  assert.match(page, /reflectivity: \['ref', 'super_res_ref'\]/);
  assert.match(page, /velocity: \['vel', 'super_res_vel', 'srvel', 'norm_vel'\]/);
  assert.match(page, /paletteEquivalentsForProduct\(String\(controlProduct\)\)/);
  assert.match(page, /for \(const peer of paletteEquivalentsForProduct\(String\(controlProduct\)\)\) next\[peer\] = id;/);
});

ok('velocity defaults use the velocity table, not reflectivity nws', () => {
  assert.match(page, /super_res_vel: 'vel'/);
  assert.match(page, /srvel: 'vel'/);
  assert.doesNotMatch(page, /super_res_vel: 'nws'/);
  // norm_vel is a velocity-family product
  assert.match(page, /\['super_res_vel', 'vel', 'srvel', 'norm_vel'\]/);
});

ok('sounding trust chip names observed vs forecast confidence in place', () => {
  assert.match(panel, /data-sounding-trust="forecast-model"/);
  assert.match(panel, /not an SPC operational analysis/);
  assert.match(panel, /data-sounding-trust="observed-raob"/);
  assert.match(panel, /representativeness decreases with distance/);
});

ok('phase 25a deliverables exist', () => {
  for (const f of ['auto-radar-ux-report.md', 'radar-performance-report.md', 'palette-consistency-report.md', 'sounding-usability-report.md']) {
    assert.ok(fs.existsSync(`docs/phase25a-real-world-user-feedback-corrections/${f}`), `missing ${f}`);
  }
});

ok('phase 25a suite wired into verification', () => {
  assert.match(pkg.scripts['test:verify'], /test-phase25a-user-feedback\.mjs/);
});

console.log(`Phase 25A user feedback corrections: ${n} checks passed`);
