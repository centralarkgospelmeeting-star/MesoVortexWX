import fs from 'node:fs';
import assert from 'node:assert/strict';

const read = (p) => fs.readFileSync(p, 'utf8');
const page = read('app/page.tsx');
const radarMap = read('components/RadarMap.tsx');
const alertsPanel = read('components/WeatherWiseAlertsPanel.tsx');
const basemap = read('lib/map/basemap-styles.ts');
const pkg = JSON.parse(read('package.json'));

let n = 0;
const ok = (name, fn) => { fn(); n++; console.log('ok - ' + name); };

ok('S1: grouped alert subtitle lists zones (+N more)', () => {
  assert.match(alertsPanel, /areas: string\[\]/);
  assert.match(alertsPanel, /more zones/);
  assert.match(alertsPanel, /existing\.areas\.push\(alert\.areaDesc\)/);
});

ok('S2: opening alerts list clears details selection unless pinned', () => {
  assert.match(page, /setSelectedAlertId\(null\); setLocationContext\(null\); \}/);
  assert.match(page, /Phase 27B live session: symmetric exclusivity/);
});

ok('S3: updateRadar single-flight for identical context within 2s', () => {
  assert.match(radarMap, /const lastRadarFetchRef = useRef/);
  assert.match(radarMap, /lastFetch\.key === fetchKey && nowMs - lastFetch\.at < 2000/);
  assert.match(radarMap, /const fetchKey = JSON\.stringify\(\[mode, site\.radarId, product, tilt/);
});

ok('S4: place-label halo widened for readability over radar', () => {
  assert.match(basemap, /const haloWidth = dark \? 1\.6 : 1\.8;/);
});

ok('S5: forecast hour honest — disabled unless template varies by hour', () => {
  assert.match(radarMap, /const hourAware = /);
  assert.match(radarMap, /forecastHour/);
  assert.match(radarMap, /Latest run \(F0\)/);
  assert.match(page, /disabled=\{!/);
  assert.match(page, /hour not wired for this layer/);
});

ok('session-2 log exists', () => {
  assert.ok(fs.existsSync('docs/phase27b-live-operation-session/session-2-log.md'));
});

ok('phase 27b session2 suite wired into verification', () => {
  assert.match(pkg.scripts['test:verify'], /test-phase27b-session2\.mjs/);
});

console.log(`Phase 27B session 2: ${n} checks passed`);
