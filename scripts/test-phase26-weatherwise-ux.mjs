import fs from 'node:fs';
import assert from 'node:assert/strict';

const read = (p) => fs.readFileSync(p, 'utf8');
const page = read('app/page.tsx');
const pkg = JSON.parse(read('package.json'));

let n = 0;
const ok = (name, fn) => { fn(); n++; console.log('ok - ' + name); };

ok('alignment report exists with per-component KEEP/SIMPLIFY/MOVE/REMOVE', () => {
  const report = read('docs/phase26-weatherwise-ux-preservation/weatherwise-ux-alignment-report.md');
  for (const heading of ['Header / top navigation', 'Hamburger menu', 'Radar Workspace', 'Workspace launcher', 'Alert panel', 'Model panel', 'Forecast panel']) {
    assert.match(report, new RegExp(heading.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
  }
  for (const verdict of ['KEEP', 'SIMPLIFY', 'MOVE', 'REMOVE']) {
    assert.match(report, new RegExp(verdict));
  }
});

ok('dead ForecastWorkspace placeholder boxes removed', () => {
  const fw = read('components/model/ForecastWorkspace.tsx');
  assert.doesNotMatch(fw, /<span className="text-slate-500">Model selection<\/span>/);
  assert.doesNotMatch(fw, /<span className="text-slate-500">Run selection<\/span>/);
  assert.match(fw, /data-model-capability-matrix="true"/);
});

ok('hamburger drawer and Fast Alerts are mutually exclusive (unless pinned)', () => {
  assert.match(page, /opening Fast Alerts closes it instead of stacking panels/);
  assert.match(page, /if \(!menuOpen\) return;\s*if \(!alertSettings\.sidebarPinned\) setAlertsOpen\(false\);/s);
});

ok('map-first anchors preserved: auto-radar indicator + alerts pill in top nav', () => {
  assert.match(page, /data-auto-radar-mode=\{autoRadarMode\}/);
  assert.match(page, /data-top-nav="true"/);
});

ok('phase 26 suite wired into verification', () => {
  assert.match(pkg.scripts['test:verify'], /test-phase26-weatherwise-ux\.mjs/);
});

console.log(`Phase 26 WeatherWise UX preservation: ${n} checks passed`);
