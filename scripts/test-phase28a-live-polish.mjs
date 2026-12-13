import fs from 'node:fs';
import assert from 'node:assert/strict';

const read = (p) => fs.readFileSync(p, 'utf8');
const page = read('app/page.tsx');
const card = read('components/WeatherWiseRadarCard.tsx');
const details = read('components/AlertDetailsPanel.tsx');
const radarMap = read('components/RadarMap.tsx');
const pkg = JSON.parse(read('package.json'));

let n = 0;
const ok = (name, fn) => { fn(); n++; console.log('ok - ' + name); };

ok('A1: alert details default expanded for new selections', () => {
  assert.match(details, /const \[fullAlertOpen, setFullAlertOpen\] = useState\(true\);/);
  assert.match(details, /setFullAlertOpen\(true\)/);
});

ok('A2: hazard pills in Outlooks header toolbar, not in card', () => {
  assert.match(page, /data-spc-hazard=\{hazard\}/);
  assert.match(page, /outlookProduct === 'spc_convective'/);
  assert.doesNotMatch(card, /data-spc-hazard=/);
});

ok('A3: lightning chip single-line truncated with full title', () => {
  assert.match(radarMap, /<span className="min-w-0 truncate">/);
  assert.match(radarMap, /data-lightning-status=\{glmStatus\.state\} title=/);
});

ok('A6: service worker cache version bumped (stale shell invalidation)', () => {
  assert.match(read('public/service-worker.js'), /mesovortexwx-shell-v4/);
});

ok('session-3 log exists with verbatim entries', () => {
  const log = read('docs/phase27b-live-operation-session/session-3-log.md');
  assert.match(log, /Why do I have to click 'Show details'/);
  assert.match(log, /Where are the hazard controls/);
});

ok('phase 28a suite wired into verification', () => {
  assert.match(pkg.scripts['test:verify'], /test-phase28a-live-polish\.mjs/);
});

console.log(`Phase 28A live weather polish: ${n} checks passed`);
