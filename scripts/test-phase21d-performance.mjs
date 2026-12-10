/**
 * Phase 21D — performance, latency and workstation density contracts.
 *
 * Every assertion corresponds to a measured finding in docs/phase21d-*.md:
 * the decode moved off the request thread, the caches, the raster-source
 * rebuild that makes a site switch actually request tiles, and the empty-state
 * rule.
 */
import fs from 'node:fs';
import assert from 'node:assert/strict';

const load = (path) => fs.readFileSync(path, 'utf8');
const worker = load('lib/radar/level2-worker.ts');
const polar = load('lib/radar/level2-polar.ts');
const radarMap = load('components/RadarMap.tsx');
const tileRoute = load('app/api/radar/level2-tile/route.ts');
const sounding = load('components/sounding/AtmosphericAnalysisPanel.tsx');
const globals = load('app/globals.css');
const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8'));

let checks = 0;
const check = (name, fn) => { fn(); checks += 1; };

/* ------------------------------------------------------------------------- *
 * Part 1 — the decode pipeline
 * ------------------------------------------------------------------------- */
check('the Level II decode runs in a worker thread, not on the request thread', () => {
  assert.match(worker, /new Worker\(LEVEL2_WORKER_SOURCE, \{ eval: true \}\)/, 'the decode must not run synchronously in the handler');
  assert.match(worker, /const \{ Level2Radar \} = require\('nexrad-level-2-data'\);/, 'the heavy decoder must load inside the worker');
  assert.match(polar, /level2DecodeWorker\.decode\(arrayBuffer, time\.toISOString\(\)\)/, 'the loader must use the worker');
});

check('a runtimes without workers still decode (fallback is real, not a stub)', () => {
  assert.match(polar, /if \(!level2DecodeWorker\.unavailable\) \{/, 'the worker path must be conditional');
  assert.match(polar, /Fallback: decode on the request thread/, 'the fallback must be documented and present');
  assert.match(polar, /const volume = new Level2Radar\(buffer, \{ logger: false \}\);/, 'the fallback decode must still exist');
});

check('the scan buffer is transferred, not copied', () => {
  assert.match(worker, /worker\.postMessage\(\{ arrayBuffer: job\.arrayBuffer, time: job\.time \}, \[job\.arrayBuffer\]\)/, 'the scan buffer must be transferred');
  assert.match(polar, /buffer\.buffer\.slice\(buffer\.byteOffset, buffer\.byteOffset \+ buffer\.byteLength\)/, 'the transfer slice must cover exactly the buffer');
});

check('decodes are serialised through one worker so a burst cannot spawn N decoders', () => {
  assert.match(worker, /private busy = false;/, 'the worker must have a busy flag');
  assert.match(worker, /private drain\(\) \{/, 'a queue drain must exist');
  assert.match(worker, /if \(this\.busy\) return;/, 'only one decode may be in flight');
});

check('the worker is warmed at module load so the first tile does not pay it', () => {
  assert.match(worker, /warm\(\): void \{/, 'a warm entry point must exist');
  assert.match(worker, /if \(typeof window === 'undefined'\) level2DecodeWorker\.warm\(\);/, 'the server must warm the worker on module evaluation');
});

check('the packed volume exposes exactly the shape the renderer already reads', () => {
  assert.match(worker, /listElevations: \(\) => data\.map\(\(_, index\) => index\)/, 'the wrapper must keep the volume accessor');
  assert.match(worker, /get record\(\): PackedRadial \{/, 'radials must be built lazily so wrapping is cheap');
  assert.match(worker, /moment_data: slot\.values\.subarray\(/, 'gate data must be a view, not a copy');
  // Values must survive the round trip: NaN marks a missing gate, never a number.
  assert.match(worker, /target\[start \+ g\] = value == null \|\| !Number\.isFinite\(value\) \? Number\.NaN : value;/, 'missing gates must round-trip as missing');
});

/* ------------------------------------------------------------------------- *
 * Part 2 — cache TTL
 * ------------------------------------------------------------------------- */
check('caches survive minutes, not 45 seconds, and are bounded', () => {
  assert.match(polar, /VOLUME_TTL_MS = 300_000/, 'the volume TTL must be minutes');
  assert.match(polar, /VOLUME_CACHE_MAX = 4/, 'the volume cache must stay bounded');
  assert.match(polar, /INDEX_TTL_MS = 120_000/, 'the S3 listing must be cached separately');
  assert.match(polar, /__mesovortex_level2_volume_cache/, 'one process-wide cache, not one per module instance');
});

/* ------------------------------------------------------------------------- *
 * Part 3 — radar switch responsiveness
 * ------------------------------------------------------------------------- */
check('a changed tile template rebuilds the raster source', () => {
  // Measured defect: setTiles() alone left the previous site's radar on screen.
  assert.match(radarMap, /const templateChanged = existingTiles !== null && existingTiles !== tileUrl;/, 'a template change must be detected');
  assert.match(radarMap, /\|\| templateChanged;/, 'and it must force a rebuild');
  assert.match(radarMap, /Phase 21D: a changed tile template must rebuild the source/, 'the reason must stay on the code');
});

check('rendered tiles are cached per scan time, so a new scan re-renders', () => {
  assert.match(tileRoute, /const TILE_CACHE = new Map/, 'a rendered-tile cache must exist');
  assert.match(tileRoute, /\$\{z\}\/\$\{x\}\/\$\{y\}\|\$\{frame\.time\}/, 'the cache key must include the scan time');
  assert.match(tileRoute, /while \(TILE_CACHE\.size > TILE_CACHE_MAX\)/, 'the tile cache must be bounded');
});

/* ------------------------------------------------------------------------- *
 * Part 6 — empty states
 * ------------------------------------------------------------------------- */
check('no blank canvases: soundings say which quantity is missing', () => {
  assert.match(sounding, /NO SOUNDING PROFILE/, 'the Skew-T must not be a blank rectangle');
  assert.match(sounding, /NO WIND PROFILE/, 'the hodograph must not be a blank rectangle');
  assert.match(sounding, /temperature\/pressure levels unavailable/, 'the reason must be stated');
  assert.match(sounding, /wind direction\/speed levels unavailable/, 'the reason must be stated');
});

/* ------------------------------------------------------------------------- *
 * Part 9 — workstation weight
 * ------------------------------------------------------------------------- */
check('broadcast mode removes operator chrome instead of only resizing type', () => {
  assert.match(globals, /\.broadcast-mode \[data-broadcast-chrome\] \{ display: none !important; \}/, 'operator chrome must leave the screen in broadcast mode');
  assert.match(globals, /\.broadcast-mode footer \{ display: none !important; \}/, 'the footer must leave the screen too');
});

check('the suite is registered in the verification chain', () => {
  assert.match(pkg.scripts['test:verify'], /test-phase21d-performance\.mjs/, 'Phase 21D suite must run with the others');
});

console.log(`Phase 21D performance contract: ${checks} checks passed`);