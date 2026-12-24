#!/usr/bin/env node
/** Phase 16 GOES satellite recovery: GeoColor, True Color, GLM, history/playback honesty. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';

const satelliteSrc = fs.readFileSync(path.resolve('lib/satellite.ts'), 'utf8');
const compiled = ts.transpileModule(satelliteSrc, {
  compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.ESNext },
}).outputText;
const satellite = await import(`data:text/javascript;base64,${Buffer.from(compiled).toString('base64')}`);

// True Color now maps to verified NOAA GIBS GeoColor (same source).
const trueColor = satellite.SATELLITE_PRODUCTS.find((p) => p.id === 'true-color');
assert.ok(trueColor, 'true color product exists');
assert.equal(trueColor.available, true, 'True Color maps to verified NOAA GIBS GeoColor');
assert.equal(String(trueColor.unavailableReason || ''), '', 'true color has no unavailable reason');
const tcUrl = satellite.getSatelliteTileUrl({ bird: 'goes-east', sector: 'conus', productId: 'true-color' }).url;
assert.match(String(tcUrl), /GOES-East_ABI_GeoColor\/default\/default\/GoogleMapsCompatible_Level7\/\{z\}\/\{y\}\/\{x\}\.png/, 'True Color must use NASA GIBS Level7 XYZ order like GeoColor');

// GeoColor remains the verified GOES product and is capped at GIBS Level 7.
const geoColor = satellite.SATELLITE_PRODUCTS.find((p) => p.id === 'geocolor');
assert.equal(geoColor.available, true, 'GeoColor stays available');
const geocolorUrl = satellite.getSatelliteTileUrl({ bird: 'goes-east', sector: 'conus', productId: 'geocolor' }).url;
assert.match(String(geocolorUrl), /GOES-East_ABI_GeoColor\/default\/default\/GoogleMapsCompatible_Level7\/\{z\}\/\{y\}\/\{x\}\.png/, 'GeoColor must use NASA GIBS Level7 XYZ order');
assert.equal(satellite.getSatelliteTileUrl({ bird: 'goes-west', sector: 'fulldisk', productId: 'geocolor' }).url?.includes('GOES-West_ABI_GeoColor'), true, 'GOES-West GeoColor uses its GIBS layer');
assert.equal(satellite.getSatelliteTileMaxzoom('conus', 'geocolor'), 7, 'GeoColor maxzoom must match GIBS Level 7');
const gibsProbe = satellite.applySatelliteProbeTile(String(geocolorUrl), '4/3/6');
assert.equal(gibsProbe, 'https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/GOES-East_ABI_GeoColor/default/default/GoogleMapsCompatible_Level7/4/6/3.png', 'GIBS probe must swap z/x/y into z/row/column');
assert.equal(satellite.getSatelliteTileMaxzoom('conus', 'ch13'), 8, 'IEM sector maxzoom remains unchanged for verified channels');

const matrix = fs.readFileSync(path.resolve('lib/satellite/capability-matrix.ts'), 'utf8');
assert.match(matrix, /\{ id: 'true_color'[\s\S]*?availability: 'WORKING'/, 'capability matrix marks True Color WORKING (GeoColor)');
assert.match(matrix, /\{ id: 'geocolor'[\s\S]*?GoogleMapsCompatible_Level7/, 'GeoColor evidence records GIBS Level 7');
assert.match(matrix, /\{ id: 'glm_lightning'[\s\S]*?availability: 'WORKING'/, 'GLM map product is WORKING after the h5wasm decoder');
assert.match(matrix, /\{ id: 'glm_flash_points'[\s\S]*?availability: 'WORKING'/, 'GLM flash points are WORKING after the h5wasm decoder');
assert.match(matrix, /\{ id: 'glm_density_descriptor'[\s\S]*?availability: 'WORKING'/, 'GLM density descriptor is WORKING after the h5wasm decoder');
assert.match(matrix, /\{ id: 'glm_extent_density'[\s\S]*?availability: 'UNAVAILABLE'/, 'Official FED remains UNAVAILABLE');
assert.match(matrix, /\{ id: 'sat_history'[\s\S]*?On-map satellite frame playback remains UNAVAILABLE/, 'history/playback scope is honest');

// Map wiring must pass the product id when choosing maxzoom.
const radarMap = fs.readFileSync(path.resolve('components/RadarMap.tsx'), 'utf8');
assert.match(radarMap, /getSatelliteTileMaxzoom\(satSel\.sector, satSel\.productId\)/, 'RadarMap main satellite layer honors GeoColor maxzoom');
assert.match(radarMap, /getSatelliteTileMaxzoom\(sel\.sector, sel\.productId\)/, 'RadarMap satellite overlay honors GeoColor maxzoom');

// Archive inventory must default to latest UTC day, not the oldest lexicographic S3 keys.
const history = fs.readFileSync(path.resolve('lib/satellite/satellite-history.ts'), 'utf8');
assert.match(history, /dayPrefix\(opts\.start\) \|\| dayPrefix\(new Date\(\)\.toISOString\(\)\)/, 'history defaults to current UTC day when no start is supplied');
assert.match(history, /Array\.from\(xml\.matchAll\(\/<Contents>/, 'history pairs Key/Size from the same S3 Contents entry');
assert.doesNotMatch(history, /const sizes = Array\.from/, 'old unpaired S3 Size scan must be removed');

console.log('PASS: Phase 16 satellite recovery S3');