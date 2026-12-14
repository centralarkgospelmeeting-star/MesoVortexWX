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

ok('1: header does not wrap/grow at narrow widths', () => {
  assert.match(page, /data-top-nav="true" className="pointer-events-none absolute inset-x-0 top-\[38px\] z-40 flex flex-nowrap/);
  assert.match(page, /hidden min-\[800px\]:inline"> Basemap<\/span>/);
  assert.match(page, /hidden sm:inline">MesoVortex/);
  assert.match(page, /\[scrollbar-width:none\]/);
});

ok('2: overlays fade by zoom instead of hard disappearance', () => {
  assert.match(radarMap, /ctx\.globalAlpha = Math\.min\(1, Math\.max\(0, zoom - 3\.5\)\)/);
  assert.match(radarMap, /'circle-opacity': \['interpolate', \['linear'\], \['zoom'\], 3\.5, 0\.1, 5\.5, 0\.7, 7, 1\]/);
  assert.match(radarMap, /pillZoom < 5/);
});

ok('3: sounding freshness — freshest cycle first + age chip', () => {
  assert.match(read('app/api/sounding/nearest/route.ts'), /for \(const ts of candidateTimestamps\(\)\) \{\n      for \(const station of ranked\)/);
  assert.match(read('app/api/sounding/nearest/route.ts'), /ageHours:/);
  assert.match(panel, /data-sounding-freshness=/);
  assert.match(panel, /STALE — /);
});

ok('4: right-click inspection wired map -> card', () => {
  assert.match(radarMap, /map\.on\('contextmenu', handler\)/);
  assert.match(radarMap, /onWeatherInspectRef/);
  assert.match(page, /data-weather-inspect="true"/);
  assert.match(page, /Open sounding here/);
  assert.match(page, /pointInGeometry/);
});

ok('5: expert toggle = layering; model overlay in radar mode', () => {
  assert.match(page, /data-layered-expert=\{layeredMode \? 'true' : 'false'\}/);
  assert.match(page, /setLayeredMode\(next\)/);
  assert.match(workspace, /label="Model overlay \(CAPE\/dewpoint…\)"/);
  assert.match(radarMap, /mode !== 'Models' && !modelOverlay/);
  assert.match(radarMap, /overlayActive \? Math\.min\(1, Math\.max\(0\.05, modelOverlayOpacity\)\) : 0\.75/);
});

ok('6: model panel simplified (hour hidden when unwired, matrix below selectors)', () => {
  assert.match(page, /Latest run \(F0\) — hour not wired for this layer/);
  const panelIdx = page.indexOf("openPanel === 'Models'");
  const wsIdx = page.indexOf('<ForecastWorkspace vtxInputs=', panelIdx);
  const licenseIdx = page.indexOf('License:', panelIdx);
  assert.ok(wsIdx > licenseIdx, 'ForecastWorkspace must render below working selectors');
});

ok('phase 29e suite wired into verification', () => {
  assert.match(pkg.scripts['test:verify'], /test-phase29e-live-polish\.mjs/);
});

console.log(`Phase 29E live operations polish: ${n} checks passed`);
