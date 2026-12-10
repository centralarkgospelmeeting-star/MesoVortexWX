#!/usr/bin/env node
import assert from 'node:assert/strict';
import fs from 'node:fs';

const src = fs.readFileSync('lib/radar/render-config.ts', 'utf8');

// Static contract checks: this module must stay display-only and conservative.
assert.match(src, /getRadarRasterRenderConfig/, 'missing render config export');
assert.match(src, /rasterResampling:\s*'nearest'/, 'radar should default to nearest');
assert.match(src, /rasterResampling:\s*'linear'/, 'satellite should use linear');
assert.match(src, /does not enable unverified products/i, 'must document no unverified enablement');
assert.doesNotMatch(src, /availability:\s*'WORKING'/, 'render config must not alter capability availability');
assert.match(src, /does not claim raw super-resolution Level II/i, 'render config must disclaim super-resolution decoding');
// Phase 18D: overzoom is still preserved, but it is now bounded by a verified
// cap instead of being unbounded — see DEFAULT_RADAR_RASTER_MAXZOOM.
assert.match(src, /DEFAULT_RADAR_RASTER_MAXZOOM = 13/, 'render config must cap radar zoom at the verified limit');
assert.doesNotMatch(src, /no maxzoom cap/i, 'an unbounded radar maxzoom is no longer accurate');

const radarMap = fs.readFileSync('components/RadarMap.tsx', 'utf8');
// Phase 18C: the render config now also carries the smoothing preference,
// so the call site must pass it through. Phase 21 adds the operator's tile-fade
// preference to the same call; both are read from refs so a preference change
// never restarts the tile pipeline.
assert.match(
  radarMap,
  /getRadarRasterRenderConfig\(\{ mode, product, smoothing: smoothingRef\.current, radarFade: radarFadeRef\.current \}\)/,
  'RadarMap must use render config with both display preferences'
);
assert.match(radarMap, /tileSize:\s*renderConfig\.tileSize/, 'RadarMap must use configured tile size');
assert.match(radarMap, /'raster-fade-duration':\s*renderConfig\.rasterFadeDuration/, 'RadarMap must apply the configured fade duration');
assert.match(radarMap, /'raster-resampling':\s*renderConfig\.rasterResampling/, 'RadarMap must use configured resampling');

// Phase 4A map-integrity contracts. These are static guards for defects that
// passed the original render-config check: font/glyph mismatch, per-source
// tile-error suppression, warning/watch coupling, stale layer ids, satellite
// source-option reuse, and React state updates inside the reveal rAF loop.
const basemapStyles = fs.readFileSync('lib/map/basemap-styles.ts', 'utf8');
assert.match(basemapStyles, /Noto Sans Bold/, 'OpenFreeMap basemap must declare available Noto Sans glyphs');
assert.doesNotMatch(radarMap, /Open Sans Bold|Arial Unicode MS Bold/, 'map overlays must use the glyphs served by the basemap style');
assert.doesNotMatch(radarMap, /radarSourceHealthyRef/, 'tile errors must not be suppressed by a global healthy flag');
assert.match(radarMap, /rasterTileErrorsRef/, 'tile errors must be tracked per raster source');
assert.match(radarMap, /tile\?\.state === 'errored'/, 'sourcedata must recognize errored tiles');
assert.match(radarMap, /showWatchesRef/, 'warning and watch toggles must be independent');
assert.match(radarMap, /category === 'warning'.*showWarningsRef\.current/s, 'warning features must follow showWarnings');
assert.match(radarMap, /category === 'watch'.*showWatchesRef\.current/s, 'watch features must follow showWatches');
assert.doesNotMatch(radarMap, /if \(showWarningsRef\.current\) updateWarnings/, 'watch-only view must not be gated by showWarnings');
assert.doesNotMatch(radarMap, /getLayer\('radar-layer'\)/, 'layer ordering must use the canonical RADAR_LAYER_ID');
assert.match(radarMap, /satelliteSourceConfigRef/, 'satellite bounds/maxzoom changes must rebuild the source');
assert.match(radarMap, /\[mode, product, compositeSource, tilt/, 'composite source selection must rebuild the raster source');
assert.doesNotMatch(radarMap, /getSatelliteProbeTile\(satSel\)\s*\|\|\s*'0\/0\/0'/, 'unstable satellite probes must not fall back to a blank world tile');
assert.doesNotMatch(radarMap, /setSweepAngle/, 'reveal animation must not set React state per frame');
assert.doesNotMatch(radarMap, /map\.setPaintProperty\(SPOTTER_PULSE_LAYER_ID/, 'no per-frame spotter pulse painting');
assert.doesNotMatch(radarMap, /map\.on\('render', scheduleStationPaint\)/, 'no station repaint on every map render');
assert.match(radarMap, /map\.on\('move', scheduleStationPaint\)/, 'camera-only station repaint');

// Phase 4B: active product labels must not claim super-resolution unless the
// capability matrix verifies it. Phase 18A decoded and renders the raw Level II
// gates, so super_res_ref/super_res_vel are WORKING with
// superResolutionSupport 'YES' and the product names are legitimate UI text.
// The guard below therefore permits the product names while still forbidding a
// claim for any product whose matrix entry does not verify it.
const capabilityMatrixSource = fs.readFileSync('lib/radar/capability-matrix.ts', 'utf8');
for (const id of ['super_res_ref', 'super_res_vel']) {
  const entry = capabilityMatrixSource.match(new RegExp(`id: '${id}'[\\s\\S]*?\\n  \\},`));
  assert.ok(entry, `${id} must exist in the capability matrix`);
  assert.match(entry[0], /superResolutionSupport: 'YES'/, `${id} must verify super-resolution support`);
  assert.match(entry[0], /availability: 'WORKING'/, `${id} must be WORKING before its name may appear in UI text`);
}
for (const file of ['components/WeatherWiseRadarCard.tsx', 'components/FloatingProductPanel.tsx', 'components/SynchronizedQuadView.tsx', 'lib/data-sources.ts']) {
  const text = fs.readFileSync(file, 'utf8');
  // No super-resolution claim for the IEM raster path: those product labels are
  // the legacy base names and must stay that way.
  assert.doesNotMatch(text, /Super[- ]Res(?:olution)?\s+(?:Reflectivity|Velocity)\s*\(N0[ABU]/i,
    `${file} must not call the legacy IEM raster products super-resolution`);
}

console.log('PASS: radar render config and map integrity contract');
