import fs from 'node:fs';
import assert from 'node:assert/strict';

const read = (p) => fs.readFileSync(p, 'utf8');
const page = read('app/page.tsx');
const card = read('components/WeatherWiseRadarCard.tsx');
const radarMap = read('components/RadarMap.tsx');
const alertsPanel = read('components/WeatherWiseAlertsPanel.tsx');
const pkg = JSON.parse(read('package.json'));

let n = 0;
const ok = (name, fn) => { fn(); n++; console.log('ok - ' + name); };

ok('L1: alerts dedupe identical event/office/expiry rows with zone count + areaDesc', () => {
  assert.match(alertsPanel, /function dedupeAlerts\(items: WeatherAlert\[\]\)/);
  assert.match(alertsPanel, /data-alert-dupe-count=\{count\}/);
  assert.match(alertsPanel, /zones with this warning/);
  assert.match(alertsPanel, /alert\.areaDesc/);
  assert.match(alertsPanel, /dedupeAlerts\(group\.items\)\.map/);
});

ok('L2: selecting a warning closes the alerts list unless pinned', () => {
  assert.match(page, /if \(!alertSettings\.sidebarPinned\) setAlertsOpen\(false\);/);
});

ok('L4: Fast Scan card chip toggles directly; workspace mirror retained', () => {
  assert.match(card, /data-fastscan-quick-toggle="true"/);
  assert.match(card, /onToggleFastScan\?\.\(\)/);
  assert.match(page, /onToggleFastScan=\{\(\) => setShowFastScan\(\(v\) => !v\)\}/);
  assert.match(read('components/RadarWorkspace.tsx'), /label="Fast Scan"/);
});

ok('L7: SPC hazard picker wired header toolbar -> page state -> RadarMap fetch', () => {
  // Phase 28A live fix: hazard buttons moved from the collapsed card to the
  // Outlooks header toolbar (next to Day pills) for discoverability.
  assert.match(page, /data-spc-hazard=\{hazard\}/);
  assert.doesNotMatch(card, /data-spc-hazard=/);
  assert.match(page, /const \[spcHazard, setSpcHazard\]/);
  assert.match(page, /spcHazard,\n    outlookProduct,/);
  assert.match(radarMap, /spcHazard = 'categorical'/);
  assert.match(radarMap, /&hazard=\$\{encodeURIComponent\(spcHazard\)\}/);
});

ok('L8: bottom-left status chips share one stack container', () => {
  assert.match(radarMap, /flex max-w-\[calc\(100vw-1\.5rem\)\] flex-col items-start gap-1\.5/);
  assert.doesNotMatch(radarMap, /absolute bottom-40 left-3/);
  assert.doesNotMatch(radarMap, /absolute bottom-32 left-3/);
});

ok('session log exists with verbatim entries', () => {
  const log = read('docs/phase27b-live-operation-session/session-log.md');
  for (const q of ['Why are there 15 identical', 'That took too long', 'WeatherWise does this better', 'writing over the lightning chip']) {
    assert.match(log, new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
  }
});

ok('phase 27b suite wired into verification', () => {
  assert.match(pkg.scripts['test:verify'], /test-phase27b-live-session\.mjs/);
});

console.log(`Phase 27B live session fixes: ${n} checks passed`);
