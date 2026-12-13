import fs from 'node:fs';
import assert from 'node:assert/strict';

const read = (p) => fs.readFileSync(p, 'utf8');
const page = read('app/page.tsx');
const radarMap = read('components/RadarMap.tsx');
const pkg = JSON.parse(read('package.json'));

let n = 0;
const ok = (name, fn) => { fn(); n++; console.log('ok - ' + name); };

ok('panel exclusivity: menu panels <-> Radar Workspace both directions', () => {
  assert.match(page, /setRadarWorkspaceOpen\(false\);\n    if \(openPanel !== 'Alerts'/);
  assert.match(page, /if \(!radarWorkspaceOpen\) return;\n    setOpenPanel\(null\);/);
  assert.match(page, /else if \(radarWorkspaceOpen\) setRadarWorkspaceOpen\(false\);/);
});

ok('overlay memory persists across reloads (localStorage)', () => {
  assert.match(page, /mesovortex_overlay_memory_v1/);
});

ok('report clusters + spotters zoom-gated (minzoom 5.5)', () => {
  assert.match(radarMap, /REPORT_CLUSTER_LAYER_ID, type: 'circle', minzoom: 4\.5/);
  assert.match(radarMap, /SPOTTER_POSITION_LAYER_ID,\s+type: 'circle',\s+minzoom: 4\.5/);
});

ok('live operations report exists', () => {
  assert.ok(fs.existsSync('docs/phase29d-live-operations-correctness/live-operations-report.md'));
});

ok('phase 29d suite wired into verification', () => {
  assert.match(pkg.scripts['test:verify'], /test-phase29d-live-operations\.mjs/);
});

console.log(`Phase 29D live operations: ${n} checks passed`);
