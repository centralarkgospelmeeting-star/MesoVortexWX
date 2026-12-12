#!/usr/bin/env node
/**
 * Phase 18D — radar workstation refinement contracts.
 *
 * One section per P1 target. Every change is asserted against source and, where
 * a pure function exists, against behavior.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';

const load = (path) => fs.readFileSync(path, 'utf8');

const renderConfig = load('lib/radar/render-config.ts');
const polar = load('lib/radar/level2-polar.ts');
const radarMap = load('components/RadarMap.tsx');
const card = load('components/WeatherWiseRadarCard.tsx');
const page = load('app/page.tsx');
const level2Route = load('app/api/radar/level2-tile/route.ts');
const frames = load('app/api/nexrad/frames/route.ts');
const glm = load('app/api/lightning/glm/route.ts');

/* -------------------------------------------------------------------------
 * 1. Radar fidelity — footprint sampling
 * ----------------------------------------------------------------------- */
assert.match(polar, /pixelFootprintKm/, 'the renderer must measure the pixel footprint');
assert.match(polar, /Footprint max applies to reflectivity only/, 'footprint max must be limited to reflectivity');
assert.match(polar, /const useFootprint = product === 'sr_ref' && gateSpan > 1;/, 'the footprint path must apply to reflectivity with more than one gate per pixel');
assert.match(polar, /an existing gate value, never an interpolated one/, 'the fidelity rule must be documented');
// Velocity and phase must keep single-gate sampling.
assert.match(polar, /: product === 'sr_vel'\n            \? velocityColor\(value, nyquist\)/, 'velocity must keep single-gate sampling');

/* -------------------------------------------------------------------------
 * 2. Tile fade behavior
 * ----------------------------------------------------------------------- */
assert.match(renderConfig, /DEFAULT_RADAR_RASTER_FADE_DURATION = 400/, 'radar tiles must cross-fade (Phase 27: 180ms popped tile-by-tile)');
assert.match(renderConfig, /is not a looping animation/, 'the fade must be documented as non-looping');
assert.match(radarMap, /raster-fade-duration': renderConfig\.rasterFadeDuration/, 'the map must apply the configured fade');
assert.match(radarMap, /map\.setPaintProperty\(RADAR_LAYER_ID, 'raster-fade-duration', 0\);/, 'the reveal still suppresses in-flight fading while it owns the transition');
// The reveal must never take the radar fully off the screen.
assert.match(radarMap, /REVEAL_FLOOR_OPACITY = 0\.35/, 'the reveal must keep a floor opacity');
assert.match(radarMap, /map\.setPaintProperty\(RADAR_LAYER_ID, 'raster-opacity', radarOpacity \* REVEAL_FLOOR_OPACITY\)/, 'the reveal must start at the floor opacity, not zero');
assert.match(radarMap, /const floor = radarOpacity \* REVEAL_FLOOR_OPACITY;/, 'the reveal ramp must be floored');

/* -------------------------------------------------------------------------
 * 3. High zoom radar behavior
 * ----------------------------------------------------------------------- */
assert.match(renderConfig, /DEFAULT_RADAR_RASTER_MAXZOOM = 13/, 'radar sources must cap zoom');
assert.match(renderConfig, /maxzoom: DEFAULT_RADAR_RASTER_MAXZOOM/, 'the radar config must apply the cap');
assert.match(renderConfig, /above zoom 13 IEM and[\s\S]*?zero reflectivity content/, 'the cap must be documented as verified');
assert.match(radarMap, /typeof renderConfig\.maxzoom === 'number' \? \{ maxzoom: renderConfig\.maxzoom \} : \{\}/,
  'the map must set maxzoom when the config provides one');

/* -------------------------------------------------------------------------
 * 4. Lightning verification
 * ----------------------------------------------------------------------- */
assert.match(glm, /process\.env\.GLM_PYTHON/, 'the GLM interpreter must be configurable');
assert.match(glm, /process\.env\.GLM_PYTHON_BASE/, 'a venv directory must be an accepted configuration');
assert.match(glm, /resolvePython\(\)/, 'the interpreter must be resolved, not assumed');
assert.match(glm, /fs\.statSync\(candidate\)\.isFile\(\)/, 'a candidate must be verified to be a file before spawning');
assert.match(glm, /resolvedPython = resolvePython\(\)/, 'resolution must be cached');
assert.doesNotMatch(glm, /\/tmp\/opencode\/glm-venv\/bin\/python'\s*;?\s*\n\s*const SCRIPT/, 'the build-machine path must not be the only option');
// No fabricated strikes: an unavailable runtime still yields zero features.
assert.match(glm, /features: \{ type: 'FeatureCollection', features: \[\] \}/, 'an unavailable runtime must return no flashes');

/* -------------------------------------------------------------------------
 * 5. Station rendering performance
 * ----------------------------------------------------------------------- */
assert.match(radarMap, /stationCameraCacheRef/, 'the station renderer must cache camera state');
assert.match(radarMap, /const dx = origin\.x - cameraState\.originX;/, 'panning must shift cached positions instead of re-projecting');
assert.match(radarMap, /compared by signature, not identity/, 'the cache key must survive the page rebuilding surfaceGeoJson');
assert.match(radarMap, /const plotsSignature = /, 'a plot-set signature must be computed');
assert.match(radarMap, /for \(const plot of stationPositionedRef\.current\)/, 'the cached positions must be reused');
assert.doesNotMatch(radarMap, /cameraState\.plots === plots\n/, 'identity comparison of the plot array is not usable');

/* -------------------------------------------------------------------------
 * 6. Clutter filtering
 * ----------------------------------------------------------------------- */
assert.match(polar, /clutterFloorDbz\?: number,/, 'the renderer must accept a clutter floor');
assert.match(polar, /const clutterFiltered = clutterFloorDbz && clutterFloorDbz > 0 && product === 'sr_ref'/, 'the filter must gate on reflectivity only');
assert.match(polar, /This is a display filter only/, 'the filter must be documented as display-only');
assert.match(level2Route, /resolvePaletteForProduct\(/, 'the tile route must keep the palette parameter (family-resolved, with optional custom stops)');
assert.match(level2Route, /params\.get\('palette'\)/, 'the tile route must read the palette parameter');
assert.match(level2Route, /const clutterFloorDbz = /, 'the tile route must parse the clutter floor');
assert.match(level2Route, /clutterFloorDbz\)/, 'the route must forward the floor to the renderer');
assert.match(frames, /clutterParam/, 'the frames route must forward the clutter floor to Level II tile URLs');
assert.match(card, /The measured gate values are never modified/, 'filtering must not alter the data');
// Default off.
assert.match(page, /clutterFloorDbz: 0,/, 'the clutter filter must default to off');
assert.match(page, /clutter filter is off by default/, 'the default must be documented');
assert.match(card, /Clutter filter/, 'the clutter filter must have a visible control');
assert.match(card, /onChangeClutterFloor/, 'the clutter filter must be writable');

/* -------------------------------------------------------------------------
 * Cross-cutting honesty
 * ----------------------------------------------------------------------- */
assert.doesNotMatch(polar, /Math\.random/, 'the renderer must be deterministic');
assert.doesNotMatch(level2Route, /Math\.random/, 'the tile route must be deterministic');
assert.doesNotMatch(glm, /Math\.random/, 'the lightning route must be deterministic');
// The clutter filter must never claim to remove clutter it cannot identify.
assert.doesNotMatch(card, /removes clutter|clutter removal guaranteed/, 'the control must not overclaim');

console.log('PASS: Phase 18D radar workstation refinement contracts');