#!/usr/bin/env node
/**
 * Phase 18A — radar product restoration contracts.
 *
 * Three layers are checked:
 *   1. the audit itself: every product named in the brief has an explicit
 *      WORKING / PARTIAL / UNAVAILABLE status in the capability matrix (or an
 *      explicit, honest UNAVAILABLE when no verified source exists);
 *   2. the preferred defaults are the verified Level II super-resolution
 *      products, not the legacy base rasters;
 *   3. the alert navigation and auto-radar contracts.
 *
 * No product may be claimed as WORKING unless a real renderer and tile route
 * exist for it, and nothing may be estimated to fill a gap.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';

const load = (path) => fs.readFileSync(path, 'utf8');

const matrix = load('lib/radar/capability-matrix.ts');
const catalog = load('lib/radar/product-catalog.ts');
const page = load('app/page.tsx');
const workspace = load('components/RadarWorkspace.tsx');
const framesRoute = load('app/api/nexrad/frames/route.ts');
const level2Route = load('app/api/radar/level2-tile/route.ts');
const mrmsRoute = load('app/api/radar/mrms-tile/route.ts');
const grib = load('lib/radar/mrms-grib2.ts');
const radarMap = load('components/RadarMap.tsx');

/* -------------------------------------------------------------------------
 * 1. The audit: every named product has a status.
 * ----------------------------------------------------------------------- */
const audit = [
  // [requested name, capId, expected status]
  ['Reflectivity', 'ref', 'PARTIAL'],
  ['Velocity', 'vel', 'PARTIAL'],
  ['Storm Relative Velocity', 'srvel', 'PARTIAL'],
  ['Normalized Rotation', 'nrot', 'UNAVAILABLE'],
  ['Correlation Coefficient', 'cc', 'WORKING'],
  ['Min Correlation Coefficient', 'min_cc', 'PARTIAL'],
  ['ZDR', 'zdr', 'WORKING'],
  ['KDP', 'kdp', 'WORKING'],
  ['Differential Phase', 'phi', 'WORKING'],
  ['Hydrometeor Classification', 'hhc', 'PARTIAL'],
  ['Enhanced Echo Tops', 'tops', 'WORKING'],
  ['VIL', 'vil', 'WORKING'],
  ['1h Accumulation', 'qpe', 'WORKING'],
  ['3h Accumulation', 'qpe_3h', 'WORKING'],
  ['Storm Total Accumulation', 'storm_total_qpe', 'UNAVAILABLE'],
  ['Composite Reflectivity', 'composite_n0q', 'PARTIAL'],
  ['Maximum Reflectivity', 'max_ref', 'PARTIAL'],
  ['Super-Resolution Reflectivity', 'super_res_ref', 'WORKING'],
  ['Super-Resolution Velocity', 'super_res_vel', 'WORKING'],
];

const statusFor = (id) => {
  const block = matrix.match(new RegExp(`id: '${id}'[\\s\\S]*?\\n  \\},`));
  if (!block) return null;
  return block[0].match(/availability:\s*'([^']+)'/)?.[1] ?? null;
};

for (const [name, id, expected] of audit) {
  const status = statusFor(id);
  assert.ok(status !== null, `audit: "${name}" (${id}) must exist in the capability matrix`);
  assert.equal(status, expected, `audit: "${name}" (${id}) must be ${expected}`);
}

// An UNAVAILABLE product must say why, and must never be faked.
const stormTotal = matrix.match(/id: 'storm_total_qpe'[\s\S]*?\n  \},/)?.[0];
assert.match(stormTotal, /unavailableReason:\s*'[^']+'/, 'storm total accumulation must state why it is unavailable');
assert.match(stormTotal, /realData: false/, 'an unavailable product must not claim real data');
// NROT keeps its own honest unavailable reason.
assert.match(matrix, /id: 'nrot'[\s\S]*?availability: 'UNAVAILABLE'/, 'official NROT must remain unclaimed');

// Every audited product must be discoverable in the catalog.
for (const [name, id] of audit) {
  const keys = {
    ref: 'ref', vel: 'vel', srvel: 'srvel', nrot: 'norm_vel', cc: 'cc', min_cc: 'min_cc',
    zdr: 'zdr', kdp: 'kdp', phi: 'phi', hhc: 'hhc', tops: 'tops', vil: 'vil',
    qpe: 'qpe', qpe_3h: 'qpe_3h', storm_total_qpe: 'storm_total', composite_n0q: 'comp_ref',
    max_ref: 'max_ref', super_res_ref: 'super_res_ref', super_res_vel: 'super_res_vel',
  };
  const key = keys[id];
  if (!key) continue;
  assert.ok(catalog.includes(`key: '${key}'`), `catalog must list "${name}" under key '${key}'`);
}

/* -------------------------------------------------------------------------
 * 2. Preferred defaults: super resolution, not legacy base products.
 * ----------------------------------------------------------------------- */
assert.match(page, /product: 'super_res_ref'/, 'the radar default must be verified super-resolution reflectivity');
assert.doesNotMatch(page, /product: 'ref'\n/, 'the legacy base reflectivity must not be the radar default');
assert.match(page, /favorites: \['super_res_ref', 'super_res_vel'/, 'favorites must prioritize super-resolution products over legacy base products');

// The preferred default must be servable: the renderer, route and frames path.
const polar = load('lib/radar/level2-polar.ts');
for (const moment of ['sr_ref', 'sr_vel', 'phi']) {
  assert.ok(polar.includes(`product === '${moment}'`), `the Level II renderer must decode ${moment}`);
  assert.ok(level2Route.includes(`'${moment}'`), `the Level II tile route must serve ${moment}`);
}
assert.match(framesRoute, /'sr_ref'/, 'the map tile path must resolve super-resolution reflectivity');
assert.match(framesRoute, /'sr_vel'/, 'the map tile path must resolve super-resolution velocity');
assert.match(framesRoute, /'phi'/, 'the map tile path must resolve differential phase');

// Super-resolution must be recorded as verified, not merely requested.
assert.match(matrix, /id: 'super_res_ref'[\s\S]*?superResolutionSupport: 'YES'/, 'super-resolution reflectivity must record verified super-resolution support');
assert.match(matrix, /id: 'super_res_vel'[\s\S]*?superResolutionSupport: 'YES'/, 'super-resolution velocity must record verified super-resolution support');

// 3h accumulation must be a real, separate MRMS grid — never the 1h rescaled.
assert.match(grib, /MultiSensor_QPE_03H_Pass1/, 'the MRMS pipeline must load the real 3-hour accumulation grid');
assert.match(mrmsRoute, /qpe_3h: \{ id: 'qpe_3h', grid: 'MultiSensor_QPE_03H_Pass1' \}/, 'the 3-hour accumulation must map to its own grid');
assert.ok((grib.match(/MultiSensor_QPE_/g) || []).length >= 2, 'the 1-hour and 3-hour accumulations must be distinct grids');
// The 3h staleness rule must be at least as permissive as the 1h rule.
assert.match(mrmsRoute, /MultiSensor_QPE_01H_Pass1' \|\| gridProduct === 'MultiSensor_QPE_03H_Pass1'[\s\S]{0,80}3 \* 60 \* 60_000/, 'the 3-hour accumulation must keep the accumulation staleness rule');

/* -------------------------------------------------------------------------
 * 3. Alert navigation: 4 steps.
 * ----------------------------------------------------------------------- */
const geo = load('lib/map-tools/geo.ts');
assert.match(geo, /export function geometryBounds/, 'a geometry bounds helper must exist');
assert.match(geo, /export function alertFocusTarget/, 'an alert focus target helper must exist');

assert.match(page, /const openAlertOnMap = useCallback/, 'alert clicks must go through one navigation helper');
assert.match(page, /setFocusTarget\(\{ lat: target\.center\[1\], lon: target\.center\[0\], zoom: target\.zoom, ts: target\.ts \}\)/, 'the helper must center and zoom the map on the alert');
assert.match(page, /setSelectedAlertId\(alertId\)/, 'the helper must select the warning');
assert.match(page, /setAlertsOpen\(true\)/, 'the helper must open the warning details');
// Every entry point must use the helper, not an inline partial sequence.
assert.equal((page.match(/openAlertOnMap\(/g) || []).length >= 4, true, 'the helper, list, banner and details card must all navigate');
assert.match(page, /onSelectAlert=\{\(a\) => openAlertOnMap\(a\.id\)\}/, 'the alert list must navigate');
assert.match(page, /onClick=\{\(\) => openAlertOnMap\(styledBanner\.id\)\}/, 'the warning banner must navigate');
assert.match(radarMap, /map\.on\('click', \[WARNINGS_FILL_ID, WARNINGS_LINE_OUTER_ID, WARNINGS_LINE_INNER_ID\]/, 'clicking a warning outline must also select the warning');

// Alert navigation must never fabricate geometry.
const { geometryBounds, geometryCenter, alertFocusTarget } = await loadModule(geo);
assert.equal(alertFocusTarget(null), null, 'an alert with no geometry produces no camera move');
assert.equal(alertFocusTarget({ id: 'x' }), null, 'an alert without coordinates produces no camera move');
const polyTarget = alertFocusTarget({
  id: 'x',
  geometry: { type: 'Polygon', coordinates: [[[-93, 34.5], [-92, 34.5], [-92, 35], [-93, 35], [-93, 34.5]]] },
});
assert.ok(polyTarget && Math.abs(polyTarget.center[0] - -92.5) < 0.001 && Math.abs(polyTarget.center[1] - 34.75) < 0.001,
  'the alert focus target must center on the polygon');
assert.ok(polyTarget.zoom >= 5 && polyTarget.zoom <= 12, 'the alert zoom must be a sane map zoom');
const multiTarget = alertFocusTarget({
  id: 'x',
  geometry: { type: 'MultiPolygon', coordinates: [[[[-95, 40], [-94, 40], [-94, 41], [-95, 41], [-95, 40]]], [[[-93, 40], [-92, 40], [-92, 41], [-93, 41], [-93, 40]]]] },
});
assert.ok(multiTarget && multiTarget.center[0] > -95 && multiTarget.center[0] < -92, 'MultiPolygon bounds must span all parts');
// A degenerate geometry must not produce a NaN camera target.
assert.equal(geometryBounds({ type: 'Polygon', coordinates: [] }), null, 'an empty coordinate array has no bounds');
assert.equal(geometryCenter(null), null, 'a null bounds box has no center');

/* -------------------------------------------------------------------------
 * 4. Auto radar selection.
 * ----------------------------------------------------------------------- */
assert.match(page, /autoRadar: boolean/, 'UserPrefs must declare autoRadar');
assert.match(page, /autoRadar: false/, 'auto radar must default to off');
assert.match(page, /autoRadar: typeof p\.autoRadar === 'boolean'/, 'auto radar must be validated when prefs load');
assert.match(page, /const \[autoRadar, setAutoRadar\] = useState\(initialPrefs\.autoRadar\)/, 'auto radar must be state');
assert.match(page, /onAutoRadarSelection: \(lat: number, lon: number\) => \{/, 'the map must report the viewport center for auto selection');
assert.match(
  page,
  /if \(!autoRadarRef\.current \|\| radarLockedRef\.current\) return;/,
  'auto selection must be a no-op when the setting is off or the radar is locked'
);
assert.match(page, /const nearest = nearestRadarSite\(lat, lon\);/, 'auto selection must use the nearest-radar helper');
assert.match(page, /nearest: nearest \? \{ siteId: nearest\.site\.id, distanceKm: nearest\.distanceKm \} : null,/, 'auto selection must pass nearest (or null) to the policy');
assert.match(page, /if \(decision\.action !== 'switch' \|\| !nearest\) return;/, 'auto selection must only switch when the policy says switch (unchanged / locked / metro-stability / settle)');
assert.match(radarMap, /onAutoRadarSelectionRef\.current\?\.\(center\.lat, center\.lng\)/, 'the map must offer the viewport center on moveend');
// Phase 18A made this setting visible; Phase 21C moved it to its owner, the
// Radar Workspace Site section. The contract is unchanged: the toggle must be
// reachable from a persistent surface and observable in the source.
assert.match(workspace, /data-auto-radar="true"/, 'the Radar Workspace Site section must expose the Auto radar selection toggle');
assert.match(page, /setRadarWorkspaceSection\('site'\)/, 'Settings must link to the surface that owns the toggle');
assert.match(page, /nearestAutoSite/, 'auto selection must show which site it would pick');

/* Pure-function check of the nearest-site helper. lib/radar-utils.ts imports
   RADAR_SITES, which a data-URL module cannot resolve, so the import is
   replaced with the real site fixture for this check. */
const radarSource = load('lib/radar-utils.ts').replace(
  /^import .*?from '\.\/radar-config';?$/m,
  `const KLZK = { id: 'KLZK', radarId: 'LZK', name: 'Little Rock, AR', lat: 34.8365, lon: -92.2615, elevation: 130, network: 'NEXRAD' };
   const KSHV = { id: 'KSHV', radarId: 'SHV', name: 'Shreveport, LA', lat: 32.4508, lon: -93.8413, elevation: 80, network: 'NEXRAD' };
   const TDWRKLZK = { id: 'TLZK', radarId: 'LZ', name: 'TDWR demo', lat: 34.9, lon: -92.2, elevation: 100, network: 'TDWR' };
   const RADAR_SITES = [KLZK, KSHV, TDWRKLZK];`
);
const radarUtils = await loadModule(radarSource);
const nearest = radarUtils.nearestRadarSite(34.7465, -92.2896, { network: 'NEXRAD' });
assert.ok(nearest && nearest.site.id === 'KLZK', 'the nearest-radar helper must find KLZK from Little Rock');
assert.ok(nearest.distanceKm < 30, 'the nearest-radar helper must report a plausible distance');
const shreveport = radarUtils.nearestRadarSite(32.50, -93.80, { network: 'NEXRAD' });
assert.equal(shreveport.site.id, 'KSHV', 'the nearest-radar helper must pick the closest NEXRAD site');
assert.equal(radarUtils.nearestRadarSite(34.9, -92.2, { network: 'TDWR' }).site.id, 'TLZK', 'the nearest-radar helper must honor a network filter');
assert.equal(radarUtils.nearestRadarSite(-90, 179, { network: 'NEXRAD', sites: [] }), null, 'an empty site list has no nearest radar');

/* Alert navigation must not silently regress to location-only: the map click
   handler must resolve the polygon to a real alert before falling back to a
   location summary. */
assert.match(page, /openAlertOnMap\(id\);\s*\n\s*return;/, 'a resolvable warning polygon must select and open the alert');
assert.match(page, /if \(Number\.isFinite\(lat\) && Number\.isFinite\(lon\)\) \{\s*\n\s*setSelectedAlertId\(null\);/, 'an unresolvable polygon still falls back to the location summary');

console.log('PASS: Phase 18A radar product restoration, alert navigation, and auto radar contracts');

/** Load a TypeScript module through the repository's data-URL harness. */
async function loadModule(source) {
  const js = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2020 },
  }).outputText;
  return import(`data:text/javascript;base64,${Buffer.from(js).toString('base64')}`);
}