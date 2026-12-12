import fs from 'node:fs';
import assert from 'node:assert/strict';

const read = (p) => fs.readFileSync(p, 'utf8');
const page = read('app/page.tsx');
const card = read('components/WeatherWiseRadarCard.tsx');
const workspace = read('components/RadarWorkspace.tsx');
const pkg = JSON.parse(read('package.json'));

let n = 0;
const ok = (name, fn) => { fn(); n++; console.log('ok - ' + name); };

ok('palette: card + settings are status/deep-link only, workspace owns', () => {
  assert.doesNotMatch(card, /<select value=\{colorTable\}/);
  assert.match(card, /data-palette-owner-status="true"/);
  assert.match(card, /onOpenWorkspaceSection\?\.\('color-tables'\)/);
  assert.doesNotMatch(page, /<label className="mt-1 block text-\[10px\] text-slate-500">Reflectivity Palette<\/label>/);
  assert.match(page, /data-settings-palette-status="true"/);
  assert.match(workspace, /Color Tables/);
  assert.match(workspace, /onImportPal/);
});

ok('model: card is status-only, Models panel owns selection', () => {
  assert.doesNotMatch(card, /onSelectModel\?\.\(m\.id\)/);
  assert.doesNotMatch(card, /onSelectModelField\?\.\(f\.id\)/);
  assert.match(card, /data-model-owner-status="true"/);
  assert.match(card, /onOpenModelControls/);
  assert.match(page, /onOpenModelControls=\{\(\) => setOpenPanel\('Models'\)\}/);
  // owner retains real selects
  assert.match(page, /<select value=\{modelId\}/);
  assert.match(page, /<select value=\{modelField\}/);
});

ok('fastscan: card quick-toggle mirrors workspace owner (Phase 27B live fix)', () => {
  // Superseded by live-session evidence: storm-time access beats strict
  // single-surface purity. One state, card chip toggles, workspace mirrors.
  assert.match(card, /data-fastscan-quick-toggle="true"/);
  assert.match(card, /data-fastscan-owner-status="true"/);
  assert.match(card, /onOpenWorkspaceSection\?\.\('display'\)/);
  assert.match(workspace, /label="Fast Scan"/);
  assert.match(page, /onToggleFastScan=\{\(\) => setShowFastScan\(\(v\) => !v\)\}/);
});

ok('sounding entry: menu Point Sounding opens panel at map center', () => {
  assert.match(page, /data-menu-sounding="true"/);
  assert.match(page, /setAnalysisPoint\(\{ lat: mapCenter\.lat, lon: mapCenter\.lon \}\)/);
  assert.match(page, /Point Sounding — Skew-T \+ Hodograph/);
});

ok('phase 27a deliverables exist', () => {
  for (const f of [
    'ownership-matrix.md',
    'palette-ownership-report.md',
    'model-ownership-report.md',
    'fastscan-ownership-report.md',
    'workspace-entry-audit.md',
    'menu-reduction-report.md',
    'forecast-workflow-discoverability-report.md',
  ]) {
    assert.ok(fs.existsSync(`docs/phase27a-single-ownership-cleanup/${f}`), `missing ${f}`);
  }
});

ok('phase 27a suite wired into verification', () => {
  assert.match(pkg.scripts['test:verify'], /test-phase27a-single-ownership\.mjs/);
});

console.log(`Phase 27A single ownership: ${n} checks passed`);
