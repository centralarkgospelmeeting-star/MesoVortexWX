#!/usr/bin/env node
/** Phase 15 observation restoration contracts: real inventory, no synthetic stations. */
import assert from 'node:assert/strict';
import fs from 'node:fs';

const feed = fs.readFileSync('lib/metar/surface-feed.ts', 'utf8');
const stationModel = fs.readFileSync('lib/surface/station-model.ts', 'utf8');
const radarMap = fs.readFileSync('components/RadarMap.tsx', 'utf8');
const page = fs.readFileSync('app/page.tsx', 'utf8');
const pwsRoute = fs.readFileSync('app/api/surface/pws/route.ts', 'utf8');
const pwsResponse = fs.readFileSync('lib/surface/pws-response.ts', 'utf8');
const atmowx = fs.readFileSync('lib/surface/atmowx.ts', 'utf8');

// METAR ingestion must not flatten station density to a fixed upstream zoom.
assert.match(feed, /export function upstreamBboxZoom/, 'METAR feed derives upstream bbox zoom');
assert.match(feed, /url\.searchParams\.set\('zoom', String\(upstreamBboxZoom\(bbox\)\)\)/, 'METAR bbox requests use the derived AWC zoom');
assert.doesNotMatch(feed, /set\('zoom', '6'\)/, 'METAR feed must not hard-code a low-density AWC zoom');
assert.match(feed, /set\('density', '1'\)/, 'METAR bbox requests keep an explicit AWC density');
assert.match(feed, /bbox\.map\(\(n\) => Number\(n\.toFixed\(3\)\)\)/, 'METAR bbox stays rounded to avoid AWC float-noise failures');

// Inventory remains real: one latest report per real upstream station id.
assert.match(feed, /normalizeCollection/, 'METAR normalization preserves real station inventory');
assert.match(feed, /latest\.set\(id, feature\)/, 'METAR dedupe keeps the newest report per real station');
assert.doesNotMatch(feed, /Math\.random|push\(\{[\s\S]*stationId: 'Z/, 'METAR feed must not fabricate stations');

// Rendering/classification: every feature keeps its fetched layer/network.
assert.match(stationModel, /text\(p\.surfaceLayer\)/, 'station plots honor the fetched surface layer');
assert.match(stationModel, /text\(p\.surfaceNetwork\)/, 'station plots honor the fetched network classification');
assert.match(stationModel, /dedupeStationPlots/, 'duplicate stations resolve by real source priority');
assert.match(stationModel, /DECLUSTER_OFF_ZOOM/, 'station declustering remains zoom-aware');
assert.match(radarMap, /declusterStationPlots\(plots, zoom\)/, 'canvas station rendering declusters by map zoom');
assert.match(radarMap, /normalizeStationPlots\(visible/, 'map renders the canonical station plot model');

// PWS ingestion is the verified keyless atmowx feed and remains sparse/honest.
assert.match(pwsRoute, /getPwsResponse/, 'PWS route delegates to the shared PWS response');
assert.match(pwsResponse, /atmowx\.net\/xrpc\/net\.atmowx\.queryStations/, 'PWS route uses the verified atmowx source');
assert.match(pwsResponse, /DATA UNAVAILABLE - /, 'PWS failures stay DATA UNAVAILABLE');
assert.match(atmowx, /sparse coverage/i, 'PWS adapter discloses sparse coverage');
assert.doesNotMatch(atmowx, /fetch\(|Math\.random/, 'PWS adapter must not fetch unverified sources or invent readings');
assert.match(atmowx, /stationType: station\?\.kind \? /, 'PWS stations are classified from real upstream station kind');
assert.match(page, /surfaceNetwork: query\.network/, 'combined observation feed tags the real network');
assert.match(page, /observationBbox\(mapCenter\.lat/, 'observation requests scale with map camera');

console.log('PASS: Phase 15 observation restoration');