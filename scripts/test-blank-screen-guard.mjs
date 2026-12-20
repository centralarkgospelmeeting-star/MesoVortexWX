import fs from 'node:fs';
import assert from 'node:assert/strict';

const read = (p) => fs.readFileSync(p, 'utf8');
const page = read('app/page.tsx');
const pkg = JSON.parse(read('package.json'));

let n = 0;
const ok = (name, fn) => { fn(); n++; console.log('ok - ' + name); };

ok('mounted gate: first client render matches the server shell', () => {
  assert.match(page, /const \[hydrated, setHydrated\] = useState\(false\);/);
  assert.match(page, /useEffect\(\(\) => \{ setHydrated\(true\); \}, \[\]\);/);
  // Phase 37C P0: the gate may carry an explanatory comment before the return,
  // but it must still return the static shell markup directly (no component
  // that lives inside the failing bundle — the inline watchdog in layout.tsx
  // is what watches this shell when chunks never load).
  assert.match(page, /if \(!hydrated\) \{[\s\S]{0,900}?return \(/);
  assert.match(page, /data-hydration-shell="true"/);
  assert.match(page, /bg-\[#0b1220\]/);
});

ok('hydration watchdog is inlined in the SSR HTML, not inside a chunk', () => {
  const layout = read('app/layout.tsx');
  assert.match(layout, /mesovortex-hydration-watchdog/);
  assert.match(layout, /data-hydration-shell/);
  assert.match(layout, /api\/build-info/);
  assert.match(layout, /caches\.delete|caches\.keys/);
  assert.match(layout, /serviceWorker/);
});

ok('gate sits after all hooks, immediately before the workspace return', () => {
  const gate = page.indexOf('if (!hydrated)');
  const mainReturn = page.indexOf('data-broadcast=');
  assert.ok(gate > 0 && mainReturn > gate, 'hydration shell must precede the workspace JSX');
  assert.match(page, /const bannerProduct = activeProduct;\s*if \(!hydrated\)/);
});

ok('persisted-prefs loader still guards the server (defaults server-side)', () => {
  assert.match(page, /function loadUserPrefs\(\).*typeof window === 'undefined'\) return DEFAULT_PREFS;/s);
});

ok('root error boundary exists so a render crash is not a blank white page', () => {
  const err = read('app/error.tsx');
  assert.match(err, /'use client';/);
  assert.match(err, /error\.message/);
  assert.match(err, /window\.location\.reload\(\)/);
  assert.match(err, /MesoVortexWX failed to load/);
});

ok('blank-screen guard suite is wired into verification', () => {
  assert.match(pkg.scripts['test:verify'], /test-blank-screen-guard\.mjs/);
});

console.log(`Blank-white-screen guard: ${n} checks passed`);
