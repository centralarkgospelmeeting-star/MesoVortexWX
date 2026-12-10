/**
 * Phase 22 — last-mile performance contracts.
 *
 * Every assertion maps to a measured finding in docs/phase22-*.md:
 *   - the cold-site cost is now shared between tiles and MesoAI,
 *   - the sweep is chosen without materialising the whole volume,
 *   - the storm analysis yields and is cached per scan,
 *   - failures are cached so an outage cannot become a request storm.
 */
import fs from 'node:fs';
import assert from 'node:assert/strict';

const load = (path) => fs.readFileSync(path, 'utf8');
const worker = load('lib/radar/level2-worker.ts');
const polar = load('lib/radar/level2-polar.ts');
const storm = load('lib/radar/storm-analysis.ts');
const analyzeRoute = load('app/api/mesoai/analyze/route.ts');
const tileRoute = load('app/api/radar/level2-tile/route.ts');
const availabilityRoute = load('app/api/radar/availability/route.ts');
const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8'));

let checks = 0;
const check = (name, fn) => { fn(); checks += 1; };

/* ------------------------------------------------------------------------- *
 * Part 1 — cold-site latency
 * ------------------------------------------------------------------------- */
check('the worker emits per-sweep elevation and moment counts', () => {
  assert.match(worker, /sweepMeanElevation\[s\] = inSweep \? elevationSum \/ inSweep : Number\.NaN;/, 'mean elevation must be computed where the radials are already walked');
  assert.match(worker, /sweepMeanElevation,/, 'the summary must be packed');
  assert.match(worker, /sweepMeanElevation\.buffer/, 'the summary must be transferred, not copied');
  assert.match(worker, /nyquistRaw\[radialIndex\]/, 'raw RAD Nyquist must be packed for dealiasing');
  assert.match(worker, /nyquistRaw\.buffer/, 'raw Nyquist must be transferred too');
});

check('the renderer chooses a sweep without materialising every radial', () => {
  assert.match(polar, /if \(meta\?\.meanElevation\) \{/, 'bestElevation must use the packed summary when present');
  assert.match(polar, /meta\.momentPresent\[code\]\?\.\[order\]/, 'the moment count must come from the summary');
  assert.match(polar, /return \(volume\.data\[elevations\[bestIndex\]\] \|\| \[\]\)/, 'only the chosen sweep is materialised');
  // The synchronous fallback must still exist for runtimes without workers.
  assert.match(polar, /Synchronous fallback volume \(no packed summary\)/, 'the fallback must be documented');
});

check('a radial wrapper is built once and reused', () => {
  assert.match(worker, /const radialCache = new Map<number, PackedRadial>\(\)/, 'radials must be cached by index');
  assert.match(worker, /const cached = radialCache\.get\(radialIndex\);/, 'a repeat access must reuse the object');
  assert.match(worker, /radialCache\.set\(radialIndex, radial\);/, 'the built radial must be stored');
});

check('the worker volume keeps the nested RAD Nyquist that dealiasing reads', () => {
  assert.match(worker, /radial\.radial = \{ nyquist_velocity: rawNyquist \};/, 'storm-analysis reads radial.radial.nyquist_velocity');
});

/* ------------------------------------------------------------------------- *
 * Part 2 — MesoAI CPU path
 * ------------------------------------------------------------------------- */
check('storm analysis shares the decoded volume instead of re-fetching it', () => {
  assert.match(storm, /const frame = await fetchLevel2Frame\(site\.id\);/, 'the analysis must use the shared volume loader');
  assert.doesNotMatch(storm, /new Level2Radar\(/, 'the analysis must not decode a second copy');
  assert.doesNotMatch(storm, /unidata-nexrad-level2\.s3\.amazonaws\.com/, 'the analysis must not list S3 itself');
});

check('the analysis yields between sweeps so the server keeps serving', () => {
  assert.match(storm, /function yieldToEventLoop\(\): Promise<void>/, 'an explicit yield helper must exist');
  assert.match(storm, /await yieldToEventLoop\(\);/, 'each sweep must let the event loop run');
  assert.match(storm, /async function sweepRecordsYielding/, 'sweep materialisation must yield too');
});

check('analysis is cached by site + scan time, never by site alone', () => {
  assert.match(storm, /const key = `\$\{site\.id\}\|\$\{frame\.time\}`;/, 'a new scan must produce a new key');
  assert.match(storm, /hit\.value\.quality\.scanAgeMinutes =/, 'a cached result must still report an honest age');
  assert.match(storm, /__mesovortex_storm_analysis_cache/, 'one process-wide cache');
});

check('MesoAI calls the analysis directly, not over HTTP', () => {
  assert.match(analyzeRoute, /import \{ buildStormAnalysis \} from '@\/lib\/radar\/storm-analysis';/, 'the route must import the analysis');
  assert.match(analyzeRoute, /\? buildStormAnalysis\(site\.id\)/, 'and call it in the settled fan-out');
  assert.doesNotMatch(analyzeRoute, /storm-analysis\?site=/, 'the self-fetch must be gone');
});

/* ------------------------------------------------------------------------- *
 * Failure cost — negative cache and timing
 * ------------------------------------------------------------------------- */
check('a failing site is not re-requested by every tile', () => {
  assert.match(polar, /const FAILURE_TTL_MS = 8_000;/, 'failures must be remembered briefly');
  assert.match(polar, /function rememberFailure\(/, 'a failure must be recorded');
  assert.match(polar, /const failure = cachedFailure\(failureKey\);/, 'both lookups must consult it');
});

check('the tile response reports its own cold/warm cost', () => {
  assert.match(tileRoute, /'Server-Timing': timingParts\.join\(', '\)/, 'Server-Timing must be assembled from the measured parts');
  assert.match(tileRoute, /level2-index;dur=\$\{timings\.indexMs\}/, 'the S3 key listing must be attributed');
  assert.match(tileRoute, /level2-download;dur=\$\{timings\.downloadMs\}/, 'the scan download must be attributed');
  assert.match(tileRoute, /level2-decode;dur=\$\{timings\.decodeMs\}/, 'the worker decode must be attributed');
  assert.match(tileRoute, /const frameMs = Date\.now\(\) - startedAt;/, 'the fetch window must be measured');
  assert.match(tileRoute, /'X-MesoVortex-Cache': hitPng \? 'hit' : 'miss'/, 'a cache hit must be visible');
});

check('the availability route can warm on visible intent without rendering', () => {
  assert.match(availabilityRoute, /if \(warm\) \{/, 'a warm mode must exist');
  assert.match(availabilityRoute, /const frame = await fetchLevel2Frame\(siteId\);/, 'warming resolves the real volume');
  assert.match(availabilityRoute, /warmed: true/, 'the response must state that it warmed');
});

check('the suite is registered in the verification chain', () => {
  assert.match(pkg.scripts['test:verify'], /test-phase22-performance\.mjs/, 'Phase 22 performance suite must run');
});

console.log(`Phase 22 performance contract: ${checks} checks passed`);
