import fs from 'node:fs';
import assert from 'node:assert/strict';

const read = (p) => fs.readFileSync(p, 'utf8');
const mping = read('app/api/mping/route.ts');
const sources = read('lib/data-sources.ts');
const page = read('app/page.tsx');
const pkg = JSON.parse(read('package.json'));

let n = 0;
const ok = (name, fn) => { fn(); n++; console.log('ok - ' + name); };

ok('M1: mping supports MPING_API_KEY with honest key-required 503', () => {
  assert.match(mping, /MPING_API_KEY/);
  assert.match(mping, /Authorization.*Token/);
  assert.match(mping, /requires a license token/);
});

ok('M1: registry corrections for verified capabilities', () => {
  assert.match(sources, /id: 'radar-hrrr-future-reflectivity',[\s\S]{0,300}status: 'PARTIAL'/);
  assert.match(sources, /id: 'spc-convective-outlooks',[\s\S]{0,300}status: 'IMPLEMENTED'/);
  assert.match(sources, /id: 'soundings-raob-iem',[\s\S]{0,300}status: 'IMPLEMENTED'/);
  assert.match(sources, /id: 'afd-api-weather-gov',[\s\S]{0,300}status: 'PARTIAL'/);
});

ok('M2: expert preset layers satellite overlay on radar pane', () => {
  assert.match(page, /setShowSatelliteOverlay\(true\)/);
});

ok('M3 cameras: midwest proxy routes host-restricted, layer zoom-gated', () => {
  const route = read('app/api/cameras/midwest/route.ts');
  const img = read('app/api/cameras/midwest/image/route.ts');
  assert.match(route, /TrafficCamerasTM_Public/);
  assert.match(route, /cctv\.travelmidwest\.com/);
  assert.match(img, /cctv\.travelmidwest\.com/);
  assert.match(img, /camera image host not allowed/);
  assert.match(read('components/RadarMap.tsx'), /mv-cameras-layer/);
  assert.match(read('components/RadarMap.tsx'), /minzoom: 5\.5/);
  assert.match(read('lib/data-sources.ts'), /Travel Midwest traffic cameras \(pilot/);
});

ok('phase 30 suite wired into verification', () => {
  assert.match(pkg.scripts['test:verify'], /test-phase30-spring-readiness\.mjs/);
});

console.log(`Phase 30 spring readiness: ${n} checks passed`);
