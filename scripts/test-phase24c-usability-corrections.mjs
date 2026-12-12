import fs from 'node:fs';
import assert from 'node:assert/strict';

const read = (p) => fs.readFileSync(p, 'utf8');
const page = read('app/page.tsx');
const panel = read('components/sounding/AtmosphericAnalysisPanel.tsx');
const workspace = read('components/RadarWorkspace.tsx');
const tile = read('app/api/radar/level2-tile/route.ts');
const frames = read('app/api/nexrad/frames/route.ts');
const policy = read('lib/radar/auto-radar-policy.ts');
const pkg = JSON.parse(read('package.json'));

let n = 0; const ok = (name, fn) => { fn(); n++; };

// Auto radar: DFW/OKC/Chicago metro thrash protection (policy contract)
ok('policy encodes smart ownership + hysteresis + settle + lock', () => {
  assert.match(policy, /AUTO_SWITCH_MIN_GAIN_KM = 30/);
  assert.match(policy, /AUTO_SWITCH_OWNERSHIP_GAIN_KM = 45/);
  assert.match(policy, /AUTO_SWITCH_OWNERSHIP_RADIUS_KM = 180/);
  assert.match(policy, /AUTO_SWITCH_MIN_INTERVAL_MS = 2000/);
  assert.match(policy, /if \(locked\) return \{ action: 'keep', reason: 'locked'/);
  assert.match(policy, /if \(!enabled\) return \{ action: 'keep', reason: 'disabled'/);
  assert.match(policy, /const gainNeeded = currentDistanceKm !== null && currentDistanceKm <= AUTO_SWITCH_OWNERSHIP_RADIUS_KM/);
  assert.match(policy, /AUTO_SWITCH_OWNERSHIP_GAIN_KM[\s\S]*AUTO_SWITCH_MIN_GAIN_KM/);
  assert.match(policy, /if \(currentDistanceKm !== null && currentDistanceKm - nearest\.distanceKm < gainNeeded\)/);
  assert.match(policy, /return \{ action: 'keep', reason: 'metro-stability'/);
  assert.match(policy, /if \(nowMs - lastSwitchAtMs < AUTO_SWITCH_MIN_INTERVAL_MS\)/);
  assert.match(policy, /return \{ action: 'keep', reason: 'settling'/);
  assert.match(policy, /return \{ action: 'switch', siteId: nearest\.siteId, reason: 'switch' \}/);
});
ok('page auto-handoff is NEXRAD-only and policy-driven', () => {
  assert.match(page, /nearestRadarSite\(lat, lon, \{ network: 'NEXRAD' \}\)/);
  assert.match(page, /smart ownership \+ hysteresis \+ settle/);
  assert.match(page, /decideAutoRadarSite\(\{/);
  assert.match(page, /locked: radarLockedRef\.current/);
  assert.match(page, /enabled: autoRadarRef\.current/);
  assert.match(page, /if \(decision\.action !== 'switch' \|\| !nearest\) return;/);
});
ok('lock control remains explicit in workspace and card', () => {
  assert.match(workspace, /data-radar-lock="true"/);
  assert.match(workspace, /Never change the addressed radar while you pan/);
  assert.match(page, /radarLocked/);
});

// Sounding trust/provenance
ok('sounding panel shows real provenance and point', () => {
  assert.match(panel, /stationDistanceKm/);
  assert.match(panel, /from point/);
  assert.match(panel, /loaded\?\.model/);
  assert.match(panel, /loaded\?\.modelRun/);
  assert.match(panel, /Real data only: levels come from the cited source/);
  assert.match(panel, /never fabricated/);
  assert.match(panel, /data-sounding-pick-point="true"/);
  assert.match(panel, /observed profile and the hodograph will rebuild/);
  assert.match(panel, /point \{lat\.toFixed\(3\)\}, \{lon\.toFixed\(3\)\}/);
});
ok('sounding workflow stays in workspace (pick point arms map tool)', () => {
  assert.match(page, /setToolMode\('sounding'\); setSoundingPickArmed\(true\);/);
  assert.match(page, /onSoundingPoint: \(lat: number, lon: number\) => \{[\s\S]*setAnalysisPoint\(\{ lat, lon \}\);[\s\S]*setSoundingPickArmed\(false\);/);
  assert.match(panel, /useEffect\([\s\S]*open, lat, lon, kind/);
});

// Palette per-family + actual application
ok('palette selection is per-product and custom stops reach the renderer', () => {
  assert.match(page, /paletteByProduct/);
  assert.match(page, /mesovortex_palette_by_product_v1/);
  assert.match(page, /data-settings-palette-status="true"/, 'Phase 27A: Settings palette is status + deep link');
  assert.match(page, /Assignment is remembered per product group/);
  assert.match(page, /selectColorTable\(entry\.id\)/);
  assert.match(page, /paletteStops: selectedCustomPalette\?\.stops \?\? null/);
  assert.match(frames, /paletteStops=/);
  assert.match(tile, /decodePaletteStops\(params\.get\('paletteStops'\)\)/);
  assert.match(tile, /paletteApplied = decoded\.family === momentFamily \? 'custom' : 'family-fallback'/);
  assert.match(workspace, /customPalettes\.map/);
});

ok('phase 24c suite is wired into verification', () => {
  assert.match(pkg.scripts['test:verify'], /test-phase24c-usability-corrections\.mjs/);
});
ok('phase 24b suite still wired', () => {
  assert.match(pkg.scripts['test:verify'], /test-phase24b-workflow-corrections\.mjs/);
});

console.log(`Phase 24C usability corrections: ${n} checks passed`);
