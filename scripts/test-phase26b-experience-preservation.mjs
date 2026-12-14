import fs from 'node:fs';
import assert from 'node:assert/strict';

const read = (p) => fs.readFileSync(p, 'utf8');
const radarMap = read('components/RadarMap.tsx');
const pkg = JSON.parse(read('package.json'));

let n = 0;
const ok = (name, fn) => { fn(); n++; console.log('ok - ' + name); };

ok('tower pills always visible at every zoom (sampled at national zoom)', () => {
  assert.match(radarMap, /sampleSitesByGrid/);
  assert.doesNotMatch(radarMap, /nationalOnly = pillZoom < 5;/);
  assert.doesNotMatch(radarMap, /if \(showRadarPillsRef\.current && z >= 5 && pillCount <= 1\)/);
  assert.doesNotMatch(radarMap, /else if \(showRadarPillsRef\.current && z < 5 && pillCount !== 1\)/);
  // per-site click/warm behavior retained behind the gate
  assert.match(radarMap, /pill\.onmouseenter = \(\) => onWarmSiteRef\.current\?\.\(s\.id\);/);
});

ok('unavailable-lightning chip dismissible, returns when ready', () => {
  assert.match(radarMap, /glmStatusDismissed/);
  assert.match(radarMap, /aria-label="Dismiss lightning status"/);
  assert.match(radarMap, /if \(glmStatus\.state === 'ready'\) setGlmStatusDismissed\(false\)/);
});

ok('model source chip shows short host, full provenance retained', () => {
  assert.match(radarMap, /export function shortSourceLabel\(source: string\): string/);
  assert.match(radarMap, /Source \$\{shortSourceLabel\(modelStatus\.source\)\}/);
  assert.match(radarMap, /data-model-source=\{modelStatus\.source \|\| ''\}/);
});

ok('experience preservation report exists with audit inventory', () => {
  const report = read('docs/phase26b-weatherwise-experience-preservation/experience-preservation-report.md');
  assert.match(report, /203/);
  assert.match(report, /Duplicate palette ownership/);
  assert.match(report, /Extra clicks to sounding/);
});

ok('phase 26b suite wired into verification', () => {
  assert.match(pkg.scripts['test:verify'], /test-phase26b-experience-preservation\.mjs/);
});

console.log(`Phase 26B experience preservation: ${n} checks passed`);
