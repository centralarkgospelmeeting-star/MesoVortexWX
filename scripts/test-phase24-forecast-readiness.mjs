/**
 * Phase 24 — forecast readiness contracts.
 *
 * Enforces the two rules of this phase: (1) the vertical-profile path is
 * restored on a real source and reports its source, and (2) nothing is
 * fabricated — a parameter the profile cannot support stays DATA UNAVAILABLE,
 * and the panel says why instead of drawing an empty chart.
 */
import fs from 'node:fs';
import assert from 'node:assert/strict';

const load = (path) => fs.readFileSync(path, 'utf8');
const forecastRoute = load('app/api/sounding/forecast/route.ts');
const nearestRoute = load('app/api/sounding/nearest/route.ts');
const soundingRoute = load('app/api/sounding/route.ts');
const analysis = load('lib/sounding/analysis.ts');
const panel = load('components/sounding/AtmosphericAnalysisPanel.tsx');
const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8'));

let checks = 0;
const check = (name, fn) => { fn(); checks += 1; };

/* --------------------------------------------------------------------- *
 * Sounding data audit
 * --------------------------------------------------------------------- */
check('the observed path uses a key-free public source, not the gated one', () => {
  assert.match(nearestRoute, /mesonet\.agron\.iastate\.edu/, 'observed profiles come from IEM RAOB');
  assert.match(nearestRoute, /STATION_TRY_COUNT = 6/, 'the closest stations are tried in order, not just the nearest');
  assert.match(nearestRoute, /distanceKm: Math\.round\(distanceKm\(lat, lon, station\)\)/, 'the search reports how far the answering station is');
  assert.match(panel, /\/api\/sounding\/nearest\?lat=/, 'the panel reads the observed route');
});

check('the gated route still refuses honestly instead of serving nothing', () => {
  assert.match(soundingRoute, /WEATHERPOWER_API_KEY is not configured on the server/, 'the missing key is stated');
  assert.match(soundingRoute, /status: 503/, 'and it is a 503, not a blank 200');
  assert.doesNotMatch(panel, /\/api\/sounding\?lat=/, 'the panel no longer depends on it');
});

check('the forecast profile comes from a real model API and names it', () => {
  assert.match(forecastRoute, /api\.open-meteo\.com\/v1\/forecast/, 'a real public model profile source');
  assert.match(forecastRoute, /source: `Model forecast profile — \$\{MODEL_LABEL\[model\]\}`/, 'the model is named in the response');
  assert.match(forecastRoute, /MODELS = \['gfs_seamless'/, 'an explicit allow-listed model selection');
  assert.match(forecastRoute, /search\.searchParams\.set\('models', model\)/, 'the model is passed to the source');
  assert.match(forecastRoute, /sknt: speedKmh === null \? null : Math\.round\(speedKmh \* KMH_TO_KT\)/, 'model wind speeds are converted from km/h to knots, not copied as-is');
  assert.doesNotMatch(forecastRoute, /MS_TO_KT/, 'Open-Meteo wind speed is km/h (not m/s); do not use m/s conversion');
  assert.doesNotMatch(forecastRoute, /synthetic|sample|placeholder|mock/, 'no fabricated profile');
  assert.match(panel, /\/api\/sounding\/forecast\?lat=/, 'the panel reads the forecast route');
});

/* --------------------------------------------------------------------- *
 * Parameter computation
 * --------------------------------------------------------------------- */
check('every requested parameter is computed or explicitly unavailable', () => {
  for (const key of ['sbcape', 'mlcape', 'mucape', 'cin', 'li', 'srh01', 'srh03', 'srh06', 'shear06', 'ehi', 'stp', 'dcape', 'pwat', 'lclM', 'lfcM', 'elM']) {
    assert.match(analysis, new RegExp(`${key}:`), `${key} must be present in the index object`);
  }
  // MLCAPE/MUCAPE/DCAPE/PWAT are computed by Phase 24, not nulled by stub.
  assert.match(analysis, /const mixed = meanLowestLayer\(/, 'a mixed layer parcel is built from real levels');
  assert.match(analysis, /if \(muEnergy\.cape > 0\) mucape = Math\.round\(muEnergy\.cape\);/, 'MUCAPE comes from the most-unstable real level');
  assert.match(analysis, /dcape: downdraftCape\(/, 'DCAPE comes from the real profile');
  assert.match(analysis, /pwat: precipitableWater\(/, 'PWAT comes from the real dew-point column');
  assert.doesNotMatch(analysis, /Source-provided derived fields are not invented here\./, 'the stub comment must be gone');
});

check('no defaults: an unsupported term stays null', () => {
  assert.match(analysis, /const empty: SoundingIndices = \{[\s\S]*?sbcape: null/s, 'the empty object nulls everything');
  assert.match(analysis, /if \(!surface\.length\) return \{ cape: 0, cin: 0, lfcM: null, elM: null \};/, 'no levels means zero numbers, not defaults');
  assert.match(analysis, /if \(!surface\) return \{ \.\.\.empty, freezingLevelM/, 'no surface parcel returns the null object, not defaults');
  assert.match(analysis, /l\.pressureMb as number\) <= 500/, 'the ceiling gate only applies above 500 hPa');
  assert.match(analysis, /if \(rate < 2\) return far\.heightM as number;/, 'the ceiling uses the measured lapse rate');
  assert.match(analysis, /return 18200|return 12000/, 'a fallback ceiling exists when the profile has no pressure axis');
});

check('parcel integration is physically ordered (LFC, EL, ceiling)', () => {
  assert.match(analysis, /if \(rate < 2\) return far\.heightM as number;/, 'the tropopause gate uses the real lapse rate');
  assert.match(analysis, /elM = prevHeight;/, 'the EL ends the integration, so the stratosphere cannot become CAPE');
  assert.match(analysis, /if \(lfcM === null\) lfcM = prevHeight;/, 'CAPE starts at the LFC, not at the ground');
  assert.match(analysis, /return \(9\.81 \/ cp\) \* 1000 \* \(numerator \/ denominator\);/, 'the moist lapse rate is per kilometre, matching the height steps');
});

check('the panel draws the same path it computes with', () => {
  assert.match(panel, /parcelPath\(levels, \{ tempC: temp0, dewC: dew0 \}\)/, 'the Skew-T draws the integrated path');
  assert.match(panel, /parcelPath\(levels, \{ tempC: mlLayer\.tempC, dewC: mlLayer\.dewC \}\)/, 'and the mixed-layer path');
  assert.doesNotMatch(panel, /9\.8 \* \(Math\.min\(h, lclM\)\/1000\)/, 'the panel no longer carries its own private lapse-rate formula');
});

check('no blank charts: the reason is drawn on the canvas', () => {
  assert.match(panel, /NO SOUNDING PROFILE/, 'temperature/pressure gap is stated on the chart');
  assert.match(panel, /NO WIND PROFILE/, 'wind gap is stated on the chart');
  assert.match(panel, /Model profile density: \{levels\.length\} pressure levels/, 'the forecast density is stated so sparse indices are not over-read');
});

check('the suite is registered in the verification chain', () => {
  assert.match(pkg.scripts['test:verify'], /test-phase24-forecast-readiness\.mjs/, 'Phase 24 suite must run');
});

console.log(`Phase 24 forecast readiness contract: ${checks} checks passed`);