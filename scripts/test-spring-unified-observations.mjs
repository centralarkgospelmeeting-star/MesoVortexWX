#!/usr/bin/env node
/** Spring Readiness — Unified Observations contracts.
 *
 * GET /api/surface/observations fans out to AWOS/METAR, Mesonet, PWS,
 * Buoy and Marine, deduplicates stations, and reports honest network
 * availability. No fabricated observations.
 */
import fs from 'node:fs';
import assert from 'node:assert/strict';

const route = fs.readFileSync('app/api/surface/observations/route.ts', 'utf8');
const awosFeed = fs.readFileSync('lib/surface/awos-feed.ts', 'utf8');

let n = 0;
const ok = (name, fn) => { fn(); n++; console.log('ok - ' + name); };

ok('route exists', () => {
  assert.ok(fs.existsSync('app/api/surface/observations/route.ts'));
});

ok('route is dynamic (no stale cache)', () => {
  assert.match(route, /export const dynamic = 'force-dynamic'/);
});

ok('accepts lat/lon/radiusKm parameters', () => {
  assert.match(route, /params\.get\('lat'/);
  assert.match(route, /params\.get\('lon'/);
  assert.match(route, /params\.get\('radiusKm'/);
});

ok('rejects missing or invalid parameters with 400', () => {
  assert.match(route, /status: 400/);
  assert.match(route, /radiusKm \(1–1000 km\)/);
});

ok('converts lat/lon/radiusKm to a bbox', () => {
  assert.match(route, /function bboxFromRadius/);
  assert.match(route, /Math\.cos/);
  assert.match(route, /111\.0/);
});

ok('fans out to AWOS/METAR', () => {
  assert.match(route, /fetchAwosObservations/);
  assert.match(awosFeed, /fetchIemNetwork/);
  assert.match(awosFeed, /aviationweather\.gov\/api\/data\/metar/);
});

ok('fans out to Mesonet', () => {
  assert.match(route, /getIemResponse/);
});

ok('fans out to PWS', () => {
  assert.match(route, /getPwsResponse/);
});

ok('fans out to Buoy', () => {
  assert.match(route, /getNdbcResponse.*'buoy'/);
});

ok('fans out to Marine', () => {
  assert.match(route, /getNdbcResponse.*'marine'/);
});

ok('runs all five networks concurrently', () => {
  assert.match(route, /Promise\.all\(\[/);
});

ok('canonicalizes every feature to a common schema', () => {
  assert.match(route, /function canonicalFeature/);
  assert.match(route, /stationId/);
  assert.match(route, /stationName/);
  assert.match(route, /temperatureC/);
  assert.match(route, /dewpointC/);
  assert.match(route, /windSpeedKt/);
  assert.match(route, /windDirectionDeg/);
  assert.match(route, /pressure/);
  assert.match(route, /observationTime/);
});

ok('deduplicates stations by stationId', () => {
  assert.match(route, /byStation/);
  assert.match(route, /toUpperCase\(\)/);
  assert.match(route, /most recent observation time|newTime > oldTime/);
});

ok('reports honest network availability', () => {
  assert.match(route, /availability/);
  assert.match(route, /'available' \| 'unavailable'/);
  assert.match(route, /allResults/);
  assert.match(route, /r\.ok \? 'available' : 'unavailable'/);
  assert.match(route, /sourceType: 'awos'/);
  assert.match(route, /sourceType: 'mesonet'/);
  assert.match(route, /sourceType: 'pws'/);
  assert.match(route, /sourceType: 'buoy'/);
  assert.match(route, /sourceType: 'marine'/);
});

ok('does not fabricate observations', () => {
  assert.match(route, /pressure !== null && pressure > 0/);
  assert.doesNotMatch(route, /Math\.random/);
  assert.doesNotMatch(route, /stationId: 'Z/);
  assert.doesNotMatch(route, /fabricat/);
});

ok('AWOS feed extracted to lib (shared by route and unified endpoint)', () => {
  assert.ok(fs.existsSync('lib/surface/awos-feed.ts'));
  assert.match(awosFeed, /export async function fetchAwosObservations/);
});

ok('AWOS route still delegates to lib (no behavior change)', () => {
  const awosRoute = fs.readFileSync('app/api/surface/awos/route.ts', 'utf8');
  assert.match(awosRoute, /fetchAwosObservations/);
  assert.match(awosRoute, /status: 400/);
  assert.match(awosRoute, /status: 502/);
});

console.log(`PASS: Unified observations — ${n} checks passed`);
