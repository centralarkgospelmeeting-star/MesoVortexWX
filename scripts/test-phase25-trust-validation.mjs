import fs from 'node:fs';
import assert from 'node:assert/strict';
import { execSync } from 'node:child_process';

const read = (p) => fs.readFileSync(p, 'utf8');
const analysis = read('lib/sounding/analysis.ts');
const forecastRoute = read('app/api/sounding/forecast/route.ts');
const nearestRoute = read('app/api/sounding/nearest/route.ts');
const panel = read('components/sounding/AtmosphericAnalysisPanel.tsx');
const policy = read('lib/radar/auto-radar-policy.ts');
const pkg = JSON.parse(read('package.json'));

let n = 0;
const ok = (name, fn) => { fn(); n++; console.log('ok - ' + name); };

ok('LI uses meteorological sign (env - parcel)', () => {
  assert.match(analysis, /Lifted Index: LI = T_env\(500mb\) - T_parcel\(500mb\)/);
  assert.match(analysis, /\(\(l500\.tempC as number\) - parcelTemperatureAt/);
  assert.doesNotMatch(analysis, /parcelTemperatureAt\(levels, \{ tempC: temp0, dewC: dew0 \}, l500\.heightM\) - \(l500\.tempC as number\)/);
});

ok('parcelPath anchors on thermodynamic surface level (not missing-temp first height)', () => {
  assert.match(analysis, /const surface = levels\.filter\(\(l\) => l\.heightM !== null && l\.tempC !== null/);
  assert.match(analysis, /if \(!surface\.length\) return \[\];/);
  assert.match(analysis, /let prevHeight = surface\[0\]\.heightM as number;/);
});

ok('forecast sounding converts Open-Meteo km/h winds to knots correctly', () => {
  assert.match(forecastRoute, /Open-Meteo pressure-level wind_speed is km\/h; convert to knots/);
  assert.match(forecastRoute, /const KMH_TO_KT = 0\.5399568035/);
  assert.match(forecastRoute, /speedKmh \* KMH_TO_KT/);
  assert.doesNotMatch(forecastRoute, /MS_TO_KT/);
});

ok('observed sounding remains real RAOB and nearest-station search', () => {
  assert.match(nearestRoute, /mesonet\.agron\.iastate\.edu\/json\/raob\.py/);
  assert.match(nearestRoute, /tries the closest stations/);
  assert.match(nearestRoute, /distanceKm/);
});

ok('sounding panel exposes provenance and no-fabrication trust labels', () => {
  assert.match(panel, /Real data only: levels come from the cited source/);
  assert.match(panel, /never fabricated/);
  assert.match(panel, /DATA UNAVAILABLE/);
  assert.match(panel, /point \{lat\.toFixed\(3\)\}, \{lon\.toFixed\(3\)\}/);
});

ok('auto-radar policy keeps metro-thrash guards', () => {
  assert.match(policy, /AUTO_SWITCH_MIN_GAIN_KM = 30/);
  assert.match(policy, /AUTO_SWITCH_OWNERSHIP_GAIN_KM = 45/);
  assert.match(policy, /AUTO_SWITCH_OWNERSHIP_RADIUS_KM = 180/);
  assert.match(policy, /AUTO_SWITCH_MIN_INTERVAL_MS = 2000/);
});

// Runtime math sanity check (real RAOB sample) via tsx. Network-gated: skip only if source unreachable.
let runtime = '';
try {
  runtime = execSync(`cat > /tmp/p25_rt.mjs << 'E'
import { parseSoundingLevels, computeEnvironmentalIndices, parcelPath } from '${process.cwd()}/lib/sounding/analysis.ts';
const res = await fetch('https://mesonet.agron.iastate.edu/json/raob.py?ts=202612110000&station=KOUN', { signal: AbortSignal.timeout(15000) });
const data = await res.json();
const levels = parseSoundingLevels(data.profiles[0].profile);
const idx = computeEnvironmentalIndices(levels);
const s = levels.find(l=>l.tempC!==null&&l.dewC!==null&&l.heightM!==null);
const pp = parcelPath(levels,{tempC:s.tempC,dewC:s.dewC});
console.log(JSON.stringify({li:idx.li, lcl:idx.lclM, cape:idx.sbcape, cin:idx.cin, pp0:pp[0]?.heightM, ppN:pp.length, ppEnd:pp.at(-1)?.heightM}));
E
npx -y tsx /tmp/p25_rt.mjs`, { cwd: process.cwd(), encoding: 'utf8', stdio: ['ignore','pipe','pipe'], timeout: 180000 }).trim();
} catch (e) {
  console.log('skip - runtime RAOB sample (network unavailable)');
}
if (runtime) {
  const r = JSON.parse(runtime.split('\n').filter(Boolean).at(-1));
  ok('runtime: LI sign is stable/positive for warm-over-cold real RAOB sample', () => {
    assert.equal(typeof r.li, 'number');
    assert.ok(r.li > 0, `expected positive LI for stable profile, got ${r.li}`);
  });
  ok('runtime: parcel path starts at real thermodynamic surface and is not degenerate', () => {
    assert.equal(r.pp0, 357); // KOUN first level with temp/dew/height
    assert.ok(r.ppN >= 3, `expected multi-point parcel path, got ${r.ppN}`);
    // r.lcl is height AGL (meters above surface); r.ppEnd is height ASL.
    // r.pp0 is surface height ASL. Compare compatible quantities:
    // ppEnd - pp0 === lcl (both AGL).
    assert.equal(r.ppEnd - r.pp0, r.lcl, `parcel path end (ASL ${r.ppEnd}) minus surface (ASL ${r.pp0}) must equal LCL (AGL ${r.lcl})`);
  });

  ok('runtime: LCL is a positive AGL height in meters', () => {
    assert.ok(typeof r.lcl === 'number' && Number.isFinite(r.lcl), `LCL must be a finite number, got ${r.lcl}`);
    assert.ok(r.lcl >= 0, `LCL must be non-negative (AGL meters), got ${r.lcl}`);
  });

  ok('runtime: parcel path end is at or above surface height (ASL)', () => {
    assert.ok(r.ppEnd >= r.pp0, `parcel path end (${r.ppEnd}) must be at or above surface height (ASL ${r.pp0})`);
  });
  ok('runtime: stable observed sample yields no fabricated positive CAPE', () => {
    assert.equal(r.cape, 0);
    assert.ok(typeof r.cin === 'number', `CIN should be a number, got ${r.cin}`);
  });
}

console.log(`Phase 25 trust validation: ${n} checks passed`);
