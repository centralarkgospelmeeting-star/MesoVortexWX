import fs from 'node:fs';
import assert from 'node:assert/strict';
const read = (p) => fs.readFileSync(p, 'utf8');
const details = read('components/AlertDetailsPanel.tsx');
const pkg = JSON.parse(read('package.json'));
let n = 0;
const ok = (name, fn) => { fn(); n++; console.log('ok - ' + name); };
ok('permanent DATA UNAVAILABLE rows removed from alert details', () => {
  assert.doesNotMatch(details, /<Row label="Schools" value="DATA UNAVAILABLE" \/>/);
  assert.doesNotMatch(details, /<Row label="Hospitals" value="DATA UNAVAILABLE" \/>/);
  assert.doesNotMatch(details, /<Row label="Storm track" value="DATA UNAVAILABLE" \/>/);
  assert.match(details, /Storm motion/);
});
ok('details panel cannot scroll sideways', () => {
  assert.match(details, /overflow-y-auto overflow-x-hidden/);
  assert.match(details, /min-w-0 text-right font-medium/);
});
ok('phase 29d session4 suite wired into verification', () => {
  assert.match(pkg.scripts['test:verify'], /test-phase29d-session4\.mjs/);
});
console.log(`Phase 29D session 4: ${n} checks passed`);
