/**
 * Phase 21B — Level II performance and responsiveness contracts.
 *
 * Each assertion corresponds to a measured finding in
 * docs/phase21b-*.md. These are source-level contracts for the behaviour that
 * was measured, not a benchmark: the timings live in the reports.
 */
import fs from 'node:fs';
import assert from 'node:assert/strict';

const load = (path) => fs.readFileSync(path, 'utf8');
const polar = load('lib/radar/level2-polar.ts');
const iem = load('lib/radar/iem-scan-time.ts');
const radarMap = load('components/RadarMap.tsx');
const page = load('app/page.tsx');
const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8'));

let checks = 0;
const check = (name, fn) => { fn(); checks += 1; };

/* ------------------------------------------------------------------------- *
 * Part 1 — Level II cache
 * ------------------------------------------------------------------------- */
check('the volume cache is process-wide, so no route downloads twice', () => {
  assert.match(polar, /globalThis as Record<string, unknown>/, 'the cache must live on the process, not on one module instance');
  assert.match(polar, /__mesovortex_level2_volume_cache/, 'the global key must be explicit');
});

check('the volume TTL is minutes, not the 45 s that caused re-fetches', () => {
  assert.match(polar, /VOLUME_TTL_MS = 300_000/, 'the 45 s TTL was the measured cause of a 5.98 s stall every 45 s');
});

check('the volume cache is bounded (LRU) so it cannot grow forever', () => {
  assert.match(polar, /VOLUME_CACHE_MAX = 4/, 'a decoded volume is large; an unbounded map is a leak');
  assert.match(polar, /while \(cache\.size > VOLUME_CACHE_MAX\)/, 'eviction must actually run');
  // LRU touch: a hit must not evict the site in use.
  assert.match(polar, /cache\.delete\(site\.id\);\s*\n\s*cache\.set\(site\.id, cached\);/, 'a cache hit must refresh recency');
});

check('the S3 key listing is cached separately from the volume', () => {
  assert.match(polar, /INDEX_TTL_MS = 120_000/, 'the 1000-key listing must not repeat on every cold load');
  assert.match(polar, /INDEX_CACHE\.set\(site\.id, \{ at: Date\.now\(\), promise \}\);/, 'the listing result must be cached');
});

/* ------------------------------------------------------------------------- *
 * Part 4 — index reuse across product / tilt / palette changes
 * ------------------------------------------------------------------------- */
check('the derived tile index is reused, not rebuilt per tile', () => {
  assert.match(polar, /TILE_INDEXES = new WeakMap<Level2Volume, Map<string, TileIndex>>\(\)/, 'the index must be keyed by the decoded volume');
  assert.match(polar, /const key = `\$\{product\}\|\$\{tilt\}`/, 'the index must be per product and tilt');
  assert.match(polar, /TILE_INDEX_MAX = 8/, 'the index cache must be bounded too');
  // The renderer must read the index instead of re-deriving.
  assert.match(polar, /const index = tileIndex\(frame, product, tilt\);/, 'the tile renderer must use the derived index');
  assert.match(polar, /const samples = index\.samples;/, 'gate arrays must come from the index');
  assert.match(polar, /const moment = moments\.get\(radial\);/, 'moment resolution must come from the index');
  // No per-pixel re-derivation left in the hot loop.
  assert.doesNotMatch(polar, /values = product === 'kdp' \? deriveKdp\(/, 'KDP must not be re-derived per tile');
  assert.doesNotMatch(polar, /Float32Array\.from\(moment\.moment_data, \(value\) => value == null \? Number\.NaN : value\);\s*\n\s*samples\.set/, 'sample arrays must not be rebuilt per tile');
});

check('min-CC sweeps are built once per volume', () => {
  assert.match(polar, /MIN_CC_SWEEPS = new WeakMap<Level2Volume/, 'the min-CC sweeps must be volume-keyed');
  assert.match(polar, /function minCcSweeps\(frame: PolarTileFrame\)/, 'the sweep builder must exist');
  assert.match(polar, /const sweeps = minCcSweeps\(frame\);/, 'the min-CC renderer must use the cached sweeps');
});

/* ------------------------------------------------------------------------- *
 * Part 2 — IEM scan index
 * ------------------------------------------------------------------------- */
check('the IEM scan index is cached, not fetched per frames request', () => {
  assert.match(iem, /IEM_SCAN_TTL_MS = 90_000/, 'the uncached IEM call measured 11.34 s on a cold process');
  assert.match(iem, /IEM_LATEST_CACHE/, 'the latest-scan reply must be cached');
  assert.match(iem, /IEM_LIST_CACHE/, 'the scan list must be cached');
  // A failure must not be cached as if it were data.
  assert.match(iem, /if \(value === null\) IEM_LATEST_CACHE\.delete\(key\);/, 'a null scan must be retried, not remembered');
});

/* ------------------------------------------------------------------------- *
 * Part 3 — warm on intent
 * ------------------------------------------------------------------------- */
check('hovering a warning warms the radar that will be activated', () => {
  assert.match(page, /const warmRadarForLocation = useCallback/, 'a warm-only helper must exist');
  assert.match(page, /if \(nearest\.distanceKm > rangeKm \* 2\) return;\s*\n\s*warmRadarSite\(nearest\.site\.id\);\s*\n\s*\}, \[warmRadarSite\]\);/, 'warm-only must apply the same range guard');
  assert.match(page, /onHoverAlert=\{\(a\) => \{/, 'alert rows must warm on hover');
  assert.match(page, /if \(r\.siteId\) warmRadarSite\(r\.siteId\);/, 'search results must warm on hover');
});

/* ------------------------------------------------------------------------- *
 * Part 6 — FastScan completes on real arrival
 * ------------------------------------------------------------------------- */
check('FastScan ends on tile arrival, with the timer as a ceiling only', () => {
  assert.match(radarMap, /const \[radarIngestLoading, setRadarIngestLoading\] = useState\(false\);/, 'ingest state must exist');
  assert.match(radarMap, /revealArrivedRef/, 'the reveal must track real arrival');
  assert.match(radarMap, /if \(progress < 1 && !revealArrivedRef\.current\)/, 'arrival must be able to end the reveal');
  assert.match(radarMap, /if \(revealFrameRef\.current !== null\) revealArrivedRef\.current = true;/, 'a loaded tile must signal the reveal');
  // The early completion must restore full opacity, not leave the sweep value.
  assert.match(radarMap, /revealFloorOpacityRef\.current \?\? radarOpacity/, 'an early completion must restore full opacity');
});

check('the suite is registered in the verification chain', () => {
  assert.match(pkg.scripts['test:verify'], /test-phase21b-performance\.mjs/, 'Phase 21B suite must run with the others');
});

console.log(`Phase 21B performance contract: ${checks} checks passed`);