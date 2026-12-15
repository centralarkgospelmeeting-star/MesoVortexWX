import fs from 'node:fs';
import assert from 'node:assert/strict';

const read = (p) => fs.readFileSync(p, 'utf8');
const pkg = JSON.parse(read('package.json'));

let n = 0;
const ok = (name, fn) => { fn(); n++; console.log('ok - ' + name); };

ok('GLM decoder is self-contained Node + h5wasm', () => {
  assert.ok(fs.existsSync('scripts/glm_fetch.mjs'));
  assert.strictEqual(pkg.dependencies.h5wasm, '^0.11.1');
  const route = read('app/api/lightning/glm/route.ts');
  assert.match(route, /spawn\(process\.execPath/);
  assert.match(route, /glm_fetch\.mjs/);
});

ok('GLM decoder reads netCDF4 scale/offset and filters CONUS', () => {
  const src = read('scripts/glm_fetch.mjs');
  assert.match(src, /function unpack\(dataset\)/);
  assert.match(src, /'_Unsigned'/);
  assert.match(src, /CONUS\.minLat/);
  assert.match(src, /area_km2: a === null \? null : a \/ 1e6/);
});

ok('Level II reliability metrics route and counters exist', () => {
  assert.ok(fs.existsSync('app/api/radar/level2/metrics/route.ts'));
  const lib = read('lib/radar/level2-polar.ts');
  assert.match(lib, /function level2ReliabilitySnapshot\(\)/);
  assert.match(lib, /negativeCacheHits/);
  assert.match(lib, /recordRetry\(site\)/);
  assert.match(read('components/RadarWorkspace.tsx'), /data-level2-feed-health="true"/);
});

ok('RadarWorkspace polls the Level II metrics route', () => {
  assert.match(read('components/RadarWorkspace.tsx'), /fetch\('\/api\/radar\/level2\/metrics'/);
});

ok('SPC Skew-T comparison proxy and panel integration', () => {
  const route = read('app/api/sounding/spc/route.ts');
  assert.match(route, /function parseIndex\(html: string\): Cycle\[\]/);
  assert.match(route, /\(\\d\{8\}\)_OBS/);
  assert.match(route, /normalizeStation/);
  assert.match(route, /image: `\/api\/sounding\/spc\?meta=0&station=\$\{station\}&cycle=\$\{candidate\.cycle\}`/);
  const panel = read('components/sounding/AtmosphericAnalysisPanel.tsx');
  assert.match(panel, /\/api\/sounding\/spc\?meta=1/);
  assert.match(panel, /data-spc-skewt="true"/);
  assert.match(panel, /<img[\s\S]*spc\.image/);
});

ok('Regional cameras expand AR/TX/TN/MO/OK with image proxy host allowlist', () => {
  const route = read('app/api/cameras/regional/route.ts');
  assert.match(route, /const SOURCES: Record<string, \(\) => Promise<SourceResult>> = \{/);
  assert.match(route, /ar: arkansas/);
  assert.match(route, /tx: texas/);
  assert.match(route, /tn: tennessee/);
  assert.match(route, /mo: missouri/);
  assert.match(route, /ok: oklahoma/);
  const image = read('app/api/cameras/regional/image/route.ts');
  assert.match(image, /const IMAGE_HOSTS = new Set\(\[/);
  assert.match(image, /'layers\.idrivearkansas\.com'/);
  assert.match(image, /'images-webcams\.windy\.com'/);
  assert.match(image, /'tnsnapshots\.com'/);
  const page = read('app/page.tsx');
  assert.match(page, /fetch\('\/api\/cameras\/regional'/);
});

ok('National overlay presentation stays visible but simplified', () => {
  const radarMap = read('components/RadarMap.tsx');
  // Phase 34: national layers start at minzoom 0 so globe/continental zoom
  // never hides cameras, reports, spotters or radar sites.
  assert.match(radarMap, /minzoom: 0/);
  assert.match(radarMap, /'circle-opacity': \['interpolate', \['linear'\], \['zoom'\], 3\.5, 0\.6, 5\.5, 0\.8, 7, 0\.95/);
  assert.match(radarMap, /minzoom: 5\.5[\s\S]{0,400}?'text-opacity': \['interpolate'[\s\S]{0,120}/);
  assert.match(radarMap, /sampleSitesByGrid/);
  assert.doesNotMatch(radarMap, /nationalOnly = pillZoom < 5;/);
  assert.match(radarMap, /sampleByGrid|sampleCameras/);
  assert.doesNotMatch(radarMap, /cluster: true/);
  assert.doesNotMatch(radarMap, /point_count/);
});

ok('Expert-mode meteorological layering is per pane', () => {
  const page = read('app/page.tsx');
  assert.match(page, /satelliteOverlay\?: boolean;/);
  assert.match(page, /modelOverlay\?: boolean;/);
  assert.match(page, /satelliteOverlay: paneState\.satelliteOverlay,/);
  assert.match(page, /modelOverlay: paneState\.modelOverlay,/);
  assert.match(page, /showSatelliteOverlay=\{paneSatelliteOverlay\}/);
  assert.match(page, /modelOverlay=\{paneModelOverlay\}/);
  assert.match(page, /data-pane-layer="satellite"/);
  assert.match(page, /data-pane-layer="model"/);
});

ok('Radar workspace size limits are explicit', () => {
  const ws = read('components/RadarWorkspace.tsx');
  assert.match(ws, /max-h-\[100dvh\]/);
  assert.match(ws, /w-\[min\(22rem,calc\(100vw-0\.5rem\)\)\]/);
  assert.match(ws, /lg:w-\[min\(26rem,calc\(42vw-1rem\)\)\]/);
});

ok('Control hierarchy cleanup (Basemap / Radar / Sounding moved out of header)', () => {
  const page = read('app/page.tsx');
  // Basemap, Radar chip, Sounding moved out of top header into menu/workspace
  assert.doesNotMatch(page, /RADAR · /);
  assert.doesNotMatch(page, /data-sounding-quick/);
  // Basemap and Sounding still accessible via menu
  assert.match(page, /handleSelectBasemap/);
  assert.match(page, /Point Sounding/);
});

console.log(`Phase 30B operational readiness: ${n} checks passed`);
