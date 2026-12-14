import fs from 'node:fs';
import assert from 'node:assert/strict';

const read = (p) => fs.readFileSync(p, 'utf8');
const page = read('app/page.tsx');
const panel = read('components/sounding/AtmosphericAnalysisPanel.tsx');
const pkg = JSON.parse(read('package.json'));

let n = 0;
const ok = (name, fn) => { fn(); n++; console.log('ok - ' + name); };

ok('quick Sounding button moved to menu (out of top bar)', () => {
  const page = read('app/page.tsx');
  assert.doesNotMatch(page, /data-sounding-quick="true"/);
  assert.match(page, /Point Sounding — Skew-T \+ Hodograph/);
});

ok('headline indices strip above charts in sounding panel', () => {
  assert.match(panel, /data-sounding-summary="true"/);
  assert.match(panel, /SBCAPE/);
  assert.match(panel, /Shear06/);
});

ok('expert preset prototype wires existing panes (Satellite/CAPE/Dewpoint/Radar)', () => {
  assert.match(page, /data-menu-expert-preset="true"/);
  assert.match(page, /modelField: 'sbcape'/);
  assert.match(page, /modelField: 'dewpoint'/);
  assert.match(page, /modelId: 'gdps'/);
});

ok('adaptive theme: solar lib + preference + menu entry + effect', () => {
  const solar = read('lib/solar.ts');
  assert.match(solar, /export function sunTimes/);
  assert.match(solar, /export function isDaytimeAt/);
  assert.match(page, /themeMode: 'night' \| 'day' \| 'adaptive'/);
  assert.match(page, /data-theme-adaptive="true"/);
  assert.match(page, /isDaytimeAt\(mapCenter\.lat, mapCenter\.lon/);
  assert.match(page, /fromAdaptive/);
});

ok('phase 29c deliverables exist', () => {
  for (const f of ['point-sounding-workflow.md', 'adaptive-theme.md', 'expert-prototype-and-camera-plan.md']) {
    assert.ok(fs.existsSync(`docs/phase29c-forecaster-workflow-polish/${f}`), `missing ${f}`);
  }
});

ok('phase 29c suite wired into verification', () => {
  assert.match(pkg.scripts['test:verify'], /test-phase29c-forecaster-polish\.mjs/);
});

console.log(`Phase 29C forecaster polish: ${n} checks passed`);
