/**
 * Phase 21A — live workflow correction contracts.
 *
 * Every assertion corresponds to a measured finding in
 * docs/phase21a-*.md: the alert→radar chain, the cold Level II fetch, the
 * honest loading state, and the tilt upgrade path.
 */
import fs from 'node:fs';
import assert from 'node:assert/strict';

const load = (path) => fs.readFileSync(path, 'utf8');
const page = load('app/page.tsx');
const card = load('components/WeatherWiseRadarCard.tsx');
const radarMap = load('components/RadarMap.tsx');
const level2 = load('lib/radar/level2-polar.ts');
const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8'));

let checks = 0;
const check = (name, fn) => { fn(); checks += 1; };

/* ------------------------------------------------------------------------- *
 * Part 1 — alert → radar workflow
 * ------------------------------------------------------------------------- */
check('clicking a warning activates the nearest radar', () => {
  assert.match(page, /const activateRadarForLocation = useCallback\(/, 'the helper is missing');
  assert.match(page, /activateRadarForLocation\(target\.center\[1\], target\.center\[0\]\)/, 'the alert focus must activate the radar');
  assert.match(page, /const nearest = nearestRadarSite\(lat, lon\);/, 'must use the shared nearest-site math');
});

check('a polygon no radar can see never switches the site', () => {
  assert.match(page, /RADAR_RANGE_KM\[nearest\.site\.network\]/, 'range must come from the network table');
  assert.match(page, /nearest\.distanceKm > rangeKm \* 2/, 'out-of-range polygons must leave the site alone');
});

check('auto radar keeps its job, and only the addressed pane follows', () => {
  assert.match(page, /if \(autoRadar\) return;/, 'auto radar must not be double-driven');
  assert.match(page, /updateExpertPane\(activeExpertPane, \{ radarSite: nearest\.site\.id \}\)/, 'expert mode must write only the addressed pane');
});

check('the cold Level II fetch is warmed at click time, not after the camera lands', () => {
  assert.match(page, /const warmRadarSite = useCallback\(/, 'warm-up helper missing');
  assert.match(page, /void fetch\(url, \{ cache: 'no-store' \}\)\.catch\(\(\) => \{\}\);/, 'warm-up must be fire-and-forget');
  // Slippy-map tile math must be present, not a guessed coordinate.
  assert.match(page, /Math\.log\(Math\.tan\(latRad\) \+ 1 \/ Math\.cos\(latRad\)\)/, 'the warm-up tile must be computed from the site position');
  assert.match(page, /warmRadarSite\(nearest\.site\.id\);/, 'warm-up must run before the site is switched');
});

check('stale radar is labelled instead of silently shown', () => {
  assert.match(radarMap, /const \[radarIngestLoading, setRadarIngestLoading\] = useState\(false\);/, 'loading state missing');
  assert.match(radarMap, /data-radar-ingest-loading=/, 'the state must be observable in the DOM');
  assert.match(radarMap, /LOADING \$\{site\.radarId\} RADAR/, 'the chip must name the radar being fetched on first load');
  assert.match(radarMap, /UPDATING \$\{site\.radarId\} RADAR/, 'refreshes must be distinguished from a first fetch (Phase 24B/24C)');
  // It must only arm when the tiles actually change.
  assert.match(radarMap, /if \(!isSatelliteMode && tileUrl !== prevTileUrlRef\.current\) \{[\s\S]*?setRadarIngestLoading\(true\);/, 'must not flash on a cached re-render');
  assert.match(radarMap, /if \(sourceId !== activeRasterSourceIdRef\.current\) return;[\s\S]{0,120}?setRadarIngestLoading\(false\);/, 'must clear on real tile arrival from the active source');
});

/* ------------------------------------------------------------------------- *
 * Part 2 — tilt reality
 * ------------------------------------------------------------------------- */
check('a struck-through tilt offers the Level II product that serves all of them', () => {
  assert.match(card, /const LEVEL_II_PRODUCTS = useMemo\(/, 'the Level II candidate list is missing');
  assert.match(card, /data-tilt-upgrade-product="true"/, 'the upgrade affordance is missing');
  assert.match(card, /onSelectProduct\(LEVEL_II_PRODUCTS\[0\]\)/, 'the affordance must actually switch the product');
  assert.match(card, /!LEVEL_II_PRODUCTS\.includes\(product/, 'it must not appear on a Level II product');
});

check('the honest tilt probe contract is unchanged', () => {
  // The strikethrough labels, the amber count and the reason tooltip stay.
  assert.match(card, /line-through/, 'unavailable tilts must stay visible and struck');
  assert.match(card, /Verified live check: IEM is not serving this tilt right now/, 'the reason must stay on the control');
  assert.match(card, /capabilityTilts/, 'tilt options must still come from the capability matrix');
  assert.match(card, /getRadarCapability\(product\)\?\.tiltSupport/, 'tilt support must come from the matrix, not a hardcoded list');
  assert.doesNotMatch(card, /const TILTS\s*=/, 'no hardcoded tilt list may come back');
});

/* ------------------------------------------------------------------------- *
 * Part 4 — responsiveness evidence must stay reproducible
 * ------------------------------------------------------------------------- */
check('the cold-volume cost and its TTL are the documented cause', () => {
  // Phase 21B measured the recurring 6 s re-fetch down to a cache hit.
  assert.match(level2, /VOLUME_TTL_MS = 300_000/, 'the TTL raises must keep the same measured cause visible in source');
  assert.match(level2, /VOLUME_CACHE_MAX = 4/, 'the cache must stay bounded: a decoded volume is large');
  assert.match(level2, /VOLUME_CACHE/, 'the per-site cache must remain the single place to fix');
  assert.match(level2, /Level II scan download returned/, 'the download failure path must stay explicit');
});

check('the suite is registered in the verification chain', () => {
  assert.match(pkg.scripts['test:verify'], /test-phase21a-workflow\.mjs/, 'Phase 21A suite must run with the others');
});

console.log(`Phase 21A workflow contract: ${checks} checks passed`);