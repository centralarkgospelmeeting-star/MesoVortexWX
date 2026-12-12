#!/usr/bin/env node
/**
 * Phase 18C — radar workstation restoration contracts.
 *
 * One section per P0 finding from the Phase 18B audit. Every fix is asserted
 * against source and, where a pure function exists, against behavior. Nothing
 * here enables a product that has no verified source.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';

const load = (path) => fs.readFileSync(path, 'utf8');

const frames = load('app/api/nexrad/frames/route.ts');
const iem = load('lib/radar/iem-scan-time.ts');
const tileRoute = load('app/api/radar/tile/route.ts');
const level2Route = load('app/api/radar/level2-tile/route.ts');
const renderConfig = load('lib/radar/render-config.ts');
const polar = load('lib/radar/level2-polar.ts');
const radarMap = load('components/RadarMap.tsx');
const page = load('app/page.tsx');
const card = load('components/WeatherWiseRadarCard.tsx');
const tiltRoute = load('app/api/radar/tilt-availability/route.ts');

/* -------------------------------------------------------------------------
 * P0-1  Tilt availability validation
 * ----------------------------------------------------------------------- */
assert.match(iem, /export async function fetchIemScanList/, 'the IEM scan list helper must exist');
assert.match(tiltRoute, /export async function GET/, 'a tilt availability route must exist');
assert.match(tiltRoute, /export const dynamic/, 'the route must be dynamic');
assert.match(tiltRoute, /magic !== '89504e47'/, 'the probe must require a real PNG header, not just HTTP 200');
assert.match(tiltRoute, /liveTilts/, 'the route must report which tilts are live');
assert.match(tiltRoute, /unavailableTilts/, 'the route must report which supported tilts are not serving');
assert.match(tiltRoute, /CACHE_TTL_MS = 90_000/, 'the probe must be cached to avoid hammering the upstream');
// The UI must consume it, never silently drop or blindly offer tilts.
assert.match(card, /api\/radar\/tilt-availability/, 'the radar card must ask the server which tilts serve');
assert.match(card, /tiltUnavailable/, 'unsupported-by-upstream tilts must be tracked');
assert.match(card, /tiltProbe\.live/, 'the live tilt list must gate the selector');
assert.match(card, /A failed probe must not hide the capability list/, 'a failed probe must fall back to the capability matrix');
assert.match(card, /not serving at this site right now/, 'the operator must be told why a tilt is unavailable');
assert.match(card, /line-through/, 'an unavailable tilt must render as visibly disabled');
// Capability metadata must not be rewritten to make the check pass.
assert.doesNotMatch(load('lib/radar/capability-matrix.ts'), /tiltSupport: \[\] \}/, 'the matrix must keep its tilt metadata intact');

/* -------------------------------------------------------------------------
 * P0-2  Playback restoration
 * ----------------------------------------------------------------------- */
assert.match(iem, /operation=list/, 'the scan list must come from the IEM published index');
assert.match(iem, /return \[\];/, 'an unreachable list must return no scans, never fabricated ones');
assert.match(frames, /const wantsLoop = /, 'frames must support building a loop');
assert.match(frames, /fetchIemScanList\(/, 'the loop must be built from the published scan list');
assert.match(frames, /MAX_LOOP_FRAMES = 12/, 'the loop must be capped');
assert.match(frames, /loopAvailable = frames\.length > 1/, 'a loop may only be advertised when more than one real scan exists');
// No interpolated or synthetic frames.
assert.doesNotMatch(frames, /Math\.random/, 'frames must be deterministic');
assert.doesMatchOmittingComment = true;
assert.ok(!/fakeFrame|syntheticFrame|interpolatedFrame/.test(frames), 'no fabricated frames');
assert.doesNotMatch(frames, /loopAvailable: false/, 'loopAvailable must not be hard-coded false');
// The loop is only built for products whose capability matrix records archive.
assert.match(frames, /cap\.archiveSupport !== 'NONE'/, 'only products with verified archive may build a loop');

/* -------------------------------------------------------------------------
 * P0-3  Color table restoration
 * ----------------------------------------------------------------------- */
assert.match(level2Route, /resolvePaletteForProduct\(/, 'the Level II tile route must resolve the selected palette for the product family');
assert.match(level2Route, /params\.get\('palette'\)/, 'the Level II tile route must accept a palette parameter');
assert.match(level2Route, /decodePaletteStops\(params\.get\('paletteStops'\)\)/, 'the Level II tile route must accept imported palette stops');
assert.match(level2Route, /level2RgbaTile\(frame, product, tilt, z, x, y, 256, palette/, 'the route must pass the palette into the renderer');
// Phase 18D forwarded the clutter floor alongside the palette.
assert.match(level2Route, /clutterFloorDbz\)/, 'the route must pass the clutter floor into the renderer');
assert.match(polar, /resolvePaletteForProduct/, 'the renderer must resolve a palette per moment family');
assert.match(frames, /paletteParam/, 'the frames route must forward the palette to Level II tile URLs');
assert.match(polar, /A reflectivity table is never applied to velocity/, 'a mismatched table must fall back, not blank the layer');

/* The IEM raster path cannot be re-colored without inventing dBZ values. */
assert.match(tileRoute, /X-MesoVortex-Palette': 'upstream-fixed'/, 'the IEM raster route must disclose its fixed palette');
assert.ok(!/recolorReflectivityPng/.test(tileRoute), 'no fabricated recoloring of terrain-shaded upstream tiles');
assert.match(card, /data-palette-owner-status="true"/, 'Phase 27A: card shows palette status only (Radar Workspace owns palettes)');
assert.match(card, /paletteApplies/, 'the UI must state when the palette applies');
assert.match(card, /only the \{activePaletteFamily\} palette available/, 'an off-family palette must be explained, not offered');
assert.match(card, /onOpenWorkspaceSection\?\.\('color-tables'\)/, 'card palette deep-links to the owning workspace section');

/* Palette tables themselves. */
const paletteMod = ts.transpileModule(load('lib/radar/tile-palettes.ts'), {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2020 },
}).outputText;
const palettes = await import(`data:text/javascript;base64,${Buffer.from(paletteMod).toString('base64')}`);
assert.deepEqual(palettes.TILE_PALETTES.map((p) => [p.id, p.appliesTo]), [
  ['nws', 'reflectivity'],
  ['br', 'reflectivity'],
  ['vel', 'velocity'],
  ['cc', 'polarimetric'],
], 'the palette set must be the four real tables with their families');
assert.equal(palettes.resolvePalette('nope').id, 'nws', 'an unknown palette falls back to NWS');
const br = palettes.resolvePalette('br');
assert.equal(palettes.resolvePaletteForProduct('br', 'reflectivity').id, 'br', 'a matching family resolves to the requested table');
assert.equal(palettes.resolvePaletteForProduct('br', 'velocity').id, 'vel', 'a mismatched reflectivity table falls back to the velocity table');
assert.equal(palettes.resolvePaletteForProduct('nws', 'polarimetric').id, 'cc', 'a mismatched reflectivity table falls back to the polarimetric table');
// Every table is a fixed value ladder, ascending.
for (const table of palettes.TILE_PALETTES) {
  assert.ok(table.stops.length >= 8, `${table.id} needs a usable ladder`);
  for (let i = 1; i < table.stops.length; i++) {
    assert.ok(table.stops[i].value > table.stops[i - 1].value, `${table.id} stops must ascend`);
  }
  for (const stop of table.stops) {
    for (const channel of [stop.r, stop.g, stop.b]) {
      assert.ok(channel >= 0 && channel <= 255, `${table.id} colors must be 0-255`);
    }
  }
}
// Quantized coloring: 0 dBZ in the BR table is below its lowest stop.
assert.deepEqual(palettes.colorFromPalette(br, 4), [0, 0, 0, 0], 'a value below the table is transparent');
assert.deepEqual(palettes.colorFromPalette(br, 45), [250, 170, 20, 210], 'the table quantizes to the stop at or below the value');
assert.deepEqual(palettes.colorFromPalette(br, 75), [255, 255, 255, 240], 'the top value takes the top stop');
assert.deepEqual(palettes.colorFromPalette(br, Number.NaN), [0, 0, 0, 0], 'a non-finite value is transparent');

/* -------------------------------------------------------------------------
 * P0-4  Smoothing restoration
 * ----------------------------------------------------------------------- */
assert.match(renderConfig, /smoothing\?: boolean \| null/, 'render config must accept the smoothing preference');
const renderMod = ts.transpileModule(renderConfig, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2020 },
}).outputText;
const render = await import(`data:text/javascript;base64,${Buffer.from(renderMod).toString('base64')}`);
assert.equal(render.getRadarRasterRenderConfig({ mode: 'Radar', product: 'ref' }).rasterResampling, 'nearest',
  'the default must stay nearest so the existing appearance is unchanged');
assert.equal(render.getRadarRasterRenderConfig({ mode: 'Radar', product: 'ref', smoothing: true }).rasterResampling, 'linear',
  'smoothing on must switch radar resampling to linear');
assert.equal(render.getRadarRasterRenderConfig({ mode: 'Satellite', product: 'ref', smoothing: false }).rasterResampling, 'linear',
  'satellite must keep linear resampling regardless of the radar preference');
assert.equal(render.getRadarRasterRenderConfig({ mode: 'Radar', product: 'ref', smoothing: false }).tileSize, 256,
  'smoothing must not change tile size');
assert.match(radarMap, /smoothing: smoothingRef\.current/, 'the map must feed the preference into the render config');
assert.match(radarMap, /'raster-resampling', resampling/, 'the map must apply resampling as a paint property');

/* -------------------------------------------------------------------------
 * P0-5  Invisible settings restoration
 * ----------------------------------------------------------------------- */
// The preferences must be visible and live in the radar card.
assert.match(card, /Radar opacity/, 'radar opacity must have a visible control');
assert.match(card, /onChangeRadarOpacity/, 'radar opacity must be writable');
assert.match(card, /Smoothing \(linear resampling\)/, 'smoothing must have a visible control');
assert.match(card, /onToggleSmoothing/, 'smoothing must be writable');
assert.match(page, /onChangeRadarOpacity=\{[\s\S]*?setRadarOpacity\(value\)[\s\S]*?\}/, 'the page must wire radar opacity');
assert.match(page, /onToggleSmoothing=\{\(value: boolean\) => setSmoothing\(value\)\}/, 'the page must wire smoothing');
assert.match(page, /smoothing,\n    clutterFloorDbz,\n    radarFade,[\s\S]{0,300}colorTable: effectiveColorTable,/, 'the page must pass the restored preferences (effective per-product palette, Phase 25B) to the map');
// Opacity must never rebuild the radar source: it is a paint property only.
assert.match(radarMap, /map\.setPaintProperty\(layerId, 'raster-opacity', value\)/, 'opacity must be applied as a paint property');
assert.match(radarMap, /radarOpacityRef/, 'the map must keep the opacity in a ref so the source is not rebuilt');

/* -------------------------------------------------------------------------
 * P0-6  Master timeline accuracy
 * ----------------------------------------------------------------------- */
assert.match(page, /timelineProduct = isCompositeProduct\(activeProduct\) \? 'ref' : activeProduct/, 'the timeline must use the selected product');
assert.match(page, /product=\$\{encodeURIComponent\(timelineProduct\)\}&tilt=\$\{encodeURIComponent\(tilt\)\}/, 'the timeline must use the selected tilt');
assert.match(page, /\}, \[currentSite\.radarId, activeProduct, tilt\]\);/, 'the timeline must reload when the selection changes');
assert.ok(!/product=ref&tilt=0\.5`,/.test(page), 'the fixed ref/0.5 timeline request must be gone');

/* -------------------------------------------------------------------------
 * Cross-cutting honesty
 * ----------------------------------------------------------------------- */
for (const file of ['app/api/radar/tilt-availability/route.ts', 'app/api/nexrad/frames/route.ts', 'lib/radar/iem-scan-time.ts']) {
  const source = load(file);
  assert.doesNotMatch(source, /Math\.random/, `${file} must be deterministic`);
}
assert.match(level2Route, /resolvePaletteForProduct\(/, 'the palette must resolve through the shared table module');
assert.match(frames, /IEM published only one scan/, 'a one-scan product must say so instead of claiming a loop');
assert.match(frames, /No verified archive for/, 'a product without archive must stay LIVE ONLY');

console.log('PASS: Phase 18C radar workstation restoration contracts');