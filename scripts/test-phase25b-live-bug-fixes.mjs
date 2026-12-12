import fs from 'node:fs';
import assert from 'node:assert/strict';

const read = (p) => fs.readFileSync(p, 'utf8');
const page = read('app/page.tsx');
const radarMap = read('components/RadarMap.tsx');
const panel = read('components/sounding/AtmosphericAnalysisPanel.tsx');
const workspace = read('components/RadarWorkspace.tsx');
const pkg = JSON.parse(read('package.json'));

let n = 0;
const ok = (name, fn) => { fn(); n++; console.log('ok - ' + name); };

ok('B1: tile-error banner has one-click product recovery', () => {
  assert.match(radarMap, /data-tile-error-recover="true"/);
  assert.match(radarMap, /onRecoverProduct\?\.|onRecoverProduct &&/);
  assert.match(radarMap, /product === 'super_res_vel' \? 'super_res_ref' : 'ref'/);
  assert.match(page, /onRecoverProduct=\{\(nextProduct\) => selectRadarProduct\(nextProduct\)\}/);
});

ok('B2: current product palette wins over group peers', () => {
  assert.match(page, /const paletteReadOrder = \[String\(controlProduct\), \.\.\.paletteEquivalentsForProduct\(String\(controlProduct\)\)\.filter\(\(peer\) => peer !== String\(controlProduct\)\)\];/);
  assert.match(page, /const effectiveColorTable = paletteReadOrder/);
  // ...and the map actually receives the effective table via paneProps
  assert.match(page, /colorTable: effectiveColorTable,/);
});

ok('B3: sounding panel reads route distanceKm', () => {
  assert.match(panel, /typeof data\?\.distanceKm === 'number' \? data\.distanceKm : typeof data\?\.stationDistanceKm === 'number'/);
  assert.match(read('app/api/sounding/nearest/route.ts'), /distanceKm: Math\.round\(distanceKm\(lat, lon, station\)\)/);
});

ok('B4: Fast Scan toggle plumbed into Radar Workspace Display', () => {
  assert.match(workspace, /showFastScan\?: boolean;/);
  assert.match(workspace, /label="Fast Scan"/);
  assert.match(page, /showFastScan=\{showFastScan\}/);
  assert.match(page, /onShowFastScan=\{\(value\) => setShowFastScan\(value\)\}/);
});

ok('bug hunt report exists with Expected/Actual/Root cause/Fix/Verification', () => {
  const report = read('docs/phase25b-live-operation-bug-fixes/bug-hunt-report.md');
  for (const section of ['Expected', 'Actual', 'Root cause', 'Fix', 'Verification']) {
    assert.match(report, new RegExp(section));
  }
});

ok('phase 25b suite wired into verification', () => {
  assert.match(pkg.scripts['test:verify'], /test-phase25b-live-bug-fixes\.mjs/);
});

console.log(`Phase 25B live bug fixes: ${n} checks passed`);
