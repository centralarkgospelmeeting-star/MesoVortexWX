/**
 * Phase 24B — operational workflow corrections.
 *
 * Each assertion maps to a measured Phase 24A finding:
 *   - auto radar changed the site on 23 of 24 drags → policy with hysteresis
 *   - no explicit lock → radar lock control + badge
 *   - imported palettes were previewed only → stops ride with the tile request
 *   - the sounding point was fixed on open → pick-point re-aims the panel
 *   - the ingest chip always said "First scan fetch" → distinguish an update
 */
import fs from 'node:fs';
import assert from 'node:assert/strict';

const load = (path) => fs.readFileSync(path, 'utf8');
const page = load('app/page.tsx');
const radarMap = load('components/RadarMap.tsx');
const workspace = load('components/RadarWorkspace.tsx');
const card = load('components/WeatherWiseRadarCard.tsx');
const panel = load('components/sounding/AtmosphericAnalysisPanel.tsx');
const tileRoute = load('app/api/radar/level2-tile/route.ts');
const framesRoute = load('app/api/nexrad/frames/route.ts');
const transfer = load('lib/radar/palette-transfer.ts');
const policy = load('lib/radar/auto-radar-policy.ts');
const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8'));

let checks = 0;
const check = (name, fn) => { fn(); checks += 1; };
const has = (source, literal, why) => assert.ok(source.includes(literal), `${why} (missing: ${literal})`);

/* --------------------------------------------------------------- auto radar */
check('auto-radar switching is gated by a policy, not by raw nearest-site', () => {
  has(policy, 'AUTO_SWITCH_MIN_GAIN_KM = 30', 'a metro-stability distance threshold must exist');
  has(policy, 'AUTO_SWITCH_MIN_INTERVAL_MS = 2000', 'a camera-settle interval must exist');
  has(policy, 'AUTO_SWITCH_OWNERSHIP_GAIN_KM = 45', 'comfortable-coverage ownership needs a larger gain (metro thrash guard)');
  has(policy, 'AUTO_SWITCH_OWNERSHIP_RADIUS_KM = 180', 'ownership radius must be explicit');
  has(policy, "'metro-stability'", 'a marginal neighbour must not steal the site');
  has(policy, "reason: 'switch'", 'a real gain still switches');
  has(policy, "if (nowMs - lastSwitchAtMs < AUTO_SWITCH_MIN_INTERVAL_MS)", 'the settle window is enforced');
  has(policy, "locked", 'lock must be part of the policy');
  assert.match(policy, /currentDistanceKm - nearest\.distanceKm < gainNeeded/, 'the gain test is a distance comparison');
  has(page, 'decideAutoRadarSite({', 'the map must route auto-radar through the policy');
  has(page, "nearestRadarSite(lat, lon, { network: 'NEXRAD' })", 'auto-handoff should own NEXRAD (TDWR manual only)');
  has(page, 'currentDistanceKm: currentSite ? haversineKm(', 'the gain test needs the distance to the current site');
  has(page, 'lastAutoSwitchAtRef.current = Date.now();', 'the settle clock starts at each switch');
});

check('an explicit radar lock exists, is visible, and is respected', () => {
  has(workspace, 'data-radar-lock="true"', 'the workspace must expose a lock control');
  has(workspace, 'Never change the addressed radar while you pan', 'the control must say what it does');
  has(workspace, 'Radar locked on {site.radarId}', 'the locked state must be explained in place');
  has(page, 'if (!autoRadarRef.current || radarLockedRef.current) return;', 'auto-radar must stop while locked');
  assert.match(page, /onLockRadar=\{[\s\S]{0,220}?setAutoRadar\(false\)/, 'locking turns following off immediately');
  has(card, 'data-radar-lock-badge="true"', 'the compact card must show why the site will not follow');
  has(page, "radarLocked: typeof p.radarLocked === 'boolean'", 'the lock persists');
});

/* ------------------------------------------------------------------ palette */
check('imported palettes are transferred and strictly validated', () => {
  has(transfer, 'MAX_TRANSFERRED_STOPS = 64', 'the transfer is bounded');
  has(transfer, 'if (!FAMILIES.includes(family as PaletteFamily)) return null;', 'the family is validated');
  has(transfer, '[r, g, b, a].some((n) => n < 0 || n > 255)', 'colours are validated');
  has(transfer, 'if (fields.length !== 5) return null;', 'the row shape is validated');
  has(transfer, 'export function paletteQueryFor', 'a client helper builds the query suffix');
});

check('the tile route renders from imported stops and never outside their family', () => {
  has(tileRoute, "decodePaletteStops(params.get('paletteStops'))", 'the route reads the transferred stops');
  has(tileRoute, "paletteApplied = decoded.family === momentFamily ? 'custom' : 'family-fallback';", 'a foreign family falls back');
  has(tileRoute, 'const fallback = resolvePaletteForProduct(null, momentFamily);', 'the fallback is the family default');
  has(tileRoute, "'X-MesoVortex-Palette-Applied': paletteApplied,", 'what was applied is reported');
  has(tileRoute, '${paletteApplied}', 'the PNG cache key distinguishes applied palettes');
});

check('the custom palette reaches the request from every entry point', () => {
  has(framesRoute, 'paletteStops=${encodeURIComponent(rawStops)}', 'the frames route carries the stops into the tile URL');
  has(framesRoute, 'rawStops.split(\'|\').length <= MAX_TRANSFERRED_STOPS', 'the frames route caps the payload');
  has(page, 'paletteQueryFor(custom.id, custom.stops, custom.family)', 'warming carries the stops too');
  has(radarMap, 'encodePaletteStops(paletteFamily, paletteStops)', 'the map carries the stops into the frames request');
  has(page, 'paletteStops: selectedCustomPalette?.stops ?? null,', 'the map receives the selected stops');
  has(workspace, 'customPalettes.map((entry) => {', 'imported tables are listed with the built-ins');
  has(workspace, 'onForgetPalette', 'an imported table can be removed again');
  has(workspace, 'Imported for ${entry.family}', 'family mismatch is explained, not silently ignored');
});

/* ------------------------------------------------------------ point sounding */
check('the sounding panel can be re-pointed without leaving the workspace', () => {
  has(panel, 'data-sounding-pick-point="true"', 'the panel exposes Pick point');
  has(panel, 'the observed profile and the hodograph will rebuild for that point', 'the expectation is stated in the panel');
  has(page, "setToolMode('sounding'); setSoundingPickArmed(true);", 'arming the button activates the map click tool');
  has(page, 'setSoundingPickArmed(false);', 'a click re-points and disarms');
  has(radarMap, "toolMode === 'sounding') ? 'crosshair' : 'default'", 'the map shows a crosshair while picking');
});

/* ------------------------------------------------------------------ FastScan */
check('the ingest chip distinguishes a first fetch from a scan refresh', () => {
  has(radarMap, 'drawnSitesRef = useRef<Set<string>>(new Set());', 'the map remembers drawn sites');
  has(radarMap, 'setRadarIngestFirst(!drawnSitesRef.current.has(site.radarId));', 'the first/refresh flag is set from that memory');
  has(radarMap, 'drawnSitesRef.current.add(selectedRadarSiteRef.current);', 'a real tile arrival marks the site drawn');
  has(radarMap, 'UPDATING ${site.radarId} RADAR', 'a refresh no longer claims to be the first fetch');
  has(radarMap, 'Newer scan loading', 'the copy states what the operator still sees');
});

check('the suite is registered in the verification chain', () => {
  assert.match(pkg.scripts['test:verify'], /test-phase24b-workflow-corrections\.mjs/, 'Phase 24B suite must run');
});

console.log(`Phase 24B workflow correction contract: ${checks} checks passed`);