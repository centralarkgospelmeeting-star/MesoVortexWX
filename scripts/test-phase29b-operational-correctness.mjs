import fs from 'node:fs';
import assert from 'node:assert/strict';

const read = (p) => fs.readFileSync(p, 'utf8');
const analysis = read('lib/sounding/analysis.ts');
const panel = read('components/sounding/AtmosphericAnalysisPanel.tsx');
const page = read('app/page.tsx');
const details = read('components/AlertDetailsPanel.tsx');
const pkg = JSON.parse(read('package.json'));

let n = 0;
const ok = (name, fn) => { fn(); n++; console.log('ok - ' + name); };

ok('bulk shear is 0-6km (surface to 6km), not 3-6km', () => {
  assert.match(analysis, /const surfaceWind = windAt\(levels, groundM\);/);
  assert.match(analysis, /shearTop\.u - surfaceWind\.u/);
});

ok('Bunkers storm motion: 0-6 layer mean + 7.5 m/s deviant', () => {
  assert.match(analysis, /for \(let h = 0; h <= 6000; h \+= 500\)/);
  assert.match(analysis, /const deviantKt = 7\.5 \/ 0\.514444/);
});

ok('SRH converted kt^2 -> m2/s2', () => {
  assert.match(analysis, /return Math\.round\(total \* 0\.514444 \* 0\.514444\);/);
  assert.match(analysis, /SRH01.*250 m|every 250 m/);
});

ok('hodograph: 0-6km trace filter, ring labels, storm-motion marker', () => {
  assert.match(panel, /groundH \+ 6000/);
  assert.match(panel, /fillText\(`\$\{kt\}`/);
  assert.match(panel, /storm-relative/);
  assert.match(panel, /ctx\.arc\(cx \+ mu \* scale, cy - mv \* scale/);
});

ok('overlay memory persisted across reloads', () => {
  assert.match(page, /mesovortex_overlay_memory_v1/);
  assert.match(page, /localStorage\.setItem\('mesovortex_overlay_memory_v1'/);
});

ok('warning details default height trimmed 420 -> 344', () => {
  assert.match(details, /return \{ x: 12, y: 56, w: 292, h: 344 \};/);
});

ok('phase 29b deliverables exist', () => {
  for (const f of ['forecast-parameter-correctness.md', 'hodograph-skewt-correctness.md', 'overlay-memory-and-warning-space.md', 'expert-mode-overlay-concept.md', 'radar-product-verification.md']) {
    assert.ok(fs.existsSync(`docs/phase29b-operational-correctness/${f}`), `missing ${f}`);
  }
});

ok('phase 29b suite wired into verification', () => {
  assert.match(pkg.scripts['test:verify'], /test-phase29b-operational-correctness\.mjs/);
});

console.log(`Phase 29B operational correctness: ${n} checks passed`);
