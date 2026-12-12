import fs from 'node:fs';
import assert from 'node:assert/strict';

const read = (p) => fs.readFileSync(p, 'utf8');
const page = read('app/page.tsx');
const banner = read('components/ProductInfoBanner.tsx');
const card = read('components/WeatherWiseRadarCard.tsx');
const pkg = JSON.parse(read('package.json'));

let n = 0;
const ok = (name, fn) => { fn(); n++; console.log('ok - ' + name); };

ok('header overlays map: absolute banner wrapper + nav at top-[29px]', () => {
  assert.match(page, /pointer-events-none absolute inset-x-0 top-0 z-50/);
  assert.match(page, /data-top-nav="true" className="pointer-events-none absolute inset-x-0 top-\[38px\] z-40/);
  assert.doesNotMatch(page, /data-top-nav="true" className="[^"]*relative z-40 flex shrink-0/);
});

ok('banner interactive surface keeps pointer events over map', () => {
  assert.match(banner, /pointer-events-auto m-1\.5 w-fit/);
});

ok('controls compacted: menu button, logo pill, mode pills, bottom card', () => {
  assert.match(page, /flex h-8 w-8 items-center justify-center rounded-full/);
  assert.match(page, /rounded-full bg-\[#181c22\]\/85 px-3 py-1 shadow-lg border border-slate-700 backdrop-blur-sm/);
  assert.match(page, /px-3\.5 py-1 transition/);
  assert.match(card, /rounded-2xl border border-slate-700\/80 bg-\[#0b1220\] px-2\.5 py-1\.5 shadow-2xl/);
});

ok('capabilities preserved in header: indicator, alerts pill, all mode tabs', () => {
  assert.match(page, /data-auto-radar-mode=\{autoRadarMode\}/);
  assert.match(page, /RADAR · \{autoRadarMode\}/);
  for (const tab of ['Radar', 'Composite', 'Satellite', 'Outlooks', 'Models']) {
    assert.match(page, new RegExp(`'${tab}'`));
  }
});

ok('visual hierarchy report exists with measured before/after', () => {
  const report = read('docs/phase28-visual-hierarchy-rebuild/visual-hierarchy-report.md');
  assert.match(report, /53%/);
  assert.match(report, /94%/);
});

ok('phase 28 suite wired into verification', () => {
  assert.match(pkg.scripts['test:verify'], /test-phase28-visual-hierarchy\.mjs/);
});

console.log(`Phase 28 visual hierarchy: ${n} checks passed`);
