import fs from 'node:fs';
import assert from 'node:assert/strict';

const read = (p) => fs.readFileSync(p, 'utf8');
const polar = read('lib/radar/level2-polar.ts');
const iemTime = read('lib/radar/iem-scan-time.ts');
const capability = read('lib/radar/capability-matrix.ts');
const panel = read('components/sounding/AtmosphericAnalysisPanel.tsx');
const page = read('app/page.tsx');
const workspace = read('components/RadarWorkspace.tsx');
const pkg = JSON.parse(read('package.json'));

let n = 0;
const ok = (name, fn) => { fn(); n++; console.log('ok - ' + name); };

ok('palette: custom stops preserved and applied in renderer', () => {
  assert.match(polar, /export function isCustomPalette/);
  assert.match(polar, /isCustomPalette\(palette\) && palette!\.appliesTo === momentFamily/);
  assert.match(polar, /const color = customTable \? colorFromPalette\(customTable, value\)/);
  assert.match(polar, /customPalette \? colorFromPalette\(customPalette, minimum\) : minCcColor\(minimum\)/);
});

ok('iem scan-time: wrappers call internal impls with explicit now (no recursion)', () => {
  assert.match(iemTime, /function fetchIemScanListNow/);
  assert.match(iemTime, /function fetchLatestIemScanNow|async function fetchLatestIemScanNow/);
  assert.doesNotMatch(iemTime, /const promise = fetchIemScanList\(options\)/);
  assert.doesNotMatch(iemTime, /const promise = fetchLatestIemScan\(options\)/);
});

ok('norm_vel alias resolves to unavailable nrot capability', () => {
  assert.match(capability, /norm_vel: 'nrot'/);
  assert.match(capability, /No verified NROT source/);
});

ok('skew-t: log-P axis + skewed isotherms with labels', () => {
  assert.match(panel, /const LOG_MAX = Math\.log10\(maxP\)/);
  assert.match(panel, /const SKEW_K = 40/);
  assert.match(panel, /Math\.log10\(Math\.max\(20, p\)\)/);
  assert.match(panel, /x\(t, maxP\), y\(maxP\)/);
  assert.match(panel, /fillText\(String\(t\)/);
});

ok('per-workspace overlay memory snapshot/restore', () => {
  assert.match(page, /overlayMemoryRef/);
  assert.match(page, /overlayMemoryRef\.current!\[prevTab\] = snapshot/);
  assert.match(page, /const saved = overlayMemoryRef\.current!\[tab\]/);
});

ok('workspace panel width capped (not full-screen at small widths)', () => {
  assert.match(workspace, /w-\[min\(22rem,calc\(100vw-0\.5rem\)\)\]/);
  assert.match(workspace, /sm:w-\[min\(24rem,calc\(48vw-1rem\)\)\]/);
});

ok('phase 29a deliverables exist', () => {
  for (const f of ['palette-application-audit.md', 'radar-product-verification.md', 'skewt-correctness-review.md', 'overlay-memory-and-panel-audit.md']) {
    assert.ok(fs.existsSync(`docs/phase29a-forecast-radar-correctness/${f}`), `missing ${f}`);
  }
});

ok('phase 29a suite wired into verification', () => {
  assert.match(pkg.scripts['test:verify'], /test-phase29a-correctness\.mjs/);
});

console.log(`Phase 29A forecast/radar correctness: ${n} checks passed`);
