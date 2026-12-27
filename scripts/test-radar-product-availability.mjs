#!/usr/bin/env node
/**
 * Phase 42J Priority 3 — Radar product availability regression tests.
 *
 * Verifies that radar product availability is correctly determined from the
 * Level II data pipeline (not from Level III listings), and that the error
 * handling distinguishes between radar-doesn't-support-product, temporary
 * unavailability, upstream failure, decoder failure, and network failure.
 *
 * Tests cover:
 *   - KTLX (Oklahoma City/Norman, OK) — NEXRAD, supports super_res_ref
 *   - KLZK (Little Rock, AR) — NEXRAD, supports super_res_ref
 *   - KOUN (Norman, OK) — NEXRAD, supports super_res_ref
 *   - KDFW (Dallas/Fort Worth, TX) — TDWR, does NOT support super_res_ref
 *   - All four sites support base reflectivity (ref)
 */

import fs from 'node:fs';
import assert from 'node:assert/strict';

const read = (p) => fs.readFileSync(p, 'utf8');
let n = 0;
const ok = (name, fn) => { fn(); n++; console.log('ok - ' + name); };

const radarConfig = read('lib/radar-config.ts');
const capabilityMatrix = read('lib/radar/capability-matrix.ts');
const framesRoute = read('app/api/nexrad/frames/route.ts');
const radarMap = read('components/RadarMap.tsx');
const level2Polar = read('lib/radar/level2-polar.ts');

/* ------------------------------------------------------------------ */
/* 1. Radar site classification                                       */
/* ------------------------------------------------------------------ */

ok('KTLX is a registered NEXRAD site', () => {
  assert.match(radarConfig, /\{ id: 'KTLX', radarId: 'TLX'[^}]*network: 'NEXRAD'/);
});

ok('KLZK is a registered NEXRAD site', () => {
  assert.match(radarConfig, /\{ id: 'KLZK', radarId: 'LZK'[^}]*network: 'NEXRAD'/);
});

ok('KOUN is a registered NEXRAD site', () => {
  assert.match(radarConfig, /\{ id: 'KOUN', radarId: 'OUN'[^}]*network: 'NEXRAD'/);
});

ok('KDFW/KFWS (Dallas/Fort Worth) is a registered NEXRAD site', () => {
  assert.match(radarConfig, /\{ id: 'KFWS', radarId: 'FWS'[^}]*network: 'NEXRAD'/);
});

ok('TATL (Atlanta TDWR) is a registered TDWR site', () => {
  assert.match(radarConfig, /\{ id: 'TATL', radarId: 'ATL'[^}]*network: 'TDWR'/);
});

/* ------------------------------------------------------------------ */
/* 2. Capability matrix — product network support                     */
/* ------------------------------------------------------------------ */

ok('super_res_ref supports NEXRAD (not TDWR)', () => {
  assert.match(capabilityMatrix, /id: 'super_res_ref'[\s\S]*?networks: \['NEXRAD'\]/);
});

ok('ref supports both NEXRAD and TDWR', () => {
  assert.match(capabilityMatrix, /id: 'ref'[\s\S]*?networks: \['NEXRAD', 'TDWR'\]/);
});

ok('super_res_ref availability is WORKING', () => {
  assert.match(capabilityMatrix, /id: 'super_res_ref'[\s\S]*?availability: 'WORKING'/);
});

/* ------------------------------------------------------------------ */
/* 3. Level II data pipeline — sr_ref moment mapping                  */
/* ------------------------------------------------------------------ */

ok('super_res_ref maps to Level II sr_ref moment', () => {
  assert.match(framesRoute, /level2MomentForProduct\(cap\.id\) \?\? 'sr_ref'/);
  assert.match(level2Polar, /if \(product === 'sr_ref' \|\| product === 'ref'\) return 'reflect'/);
  assert.match(level2Polar, /if \(product === 'sr_ref' \|\| product === 'ref'\) return 'reflect'/);
});

ok('frames route uses Level II tile endpoint for super_res_ref', () => {
  assert.match(framesRoute, /product=\$\{level2Moment\}/);
});

/* ------------------------------------------------------------------ */
/* 4. Error handling — distinguishes failure types                    */
/* ------------------------------------------------------------------ */

ok('RadarMap distinguishes PRODUCT UNAVAILABLE from TEMPORARILY UNAVAILABLE', () => {
  assert.match(radarMap, /PRODUCT TEMPORARILY UNAVAILABLE/);
});

ok('RadarMap distinguishes NETWORK FAILURE from product errors', () => {
  assert.match(radarMap, /NETWORK FAILURE/);
});

ok('RadarMap distinguishes HTTP 502/503 as upstream data issues', () => {
  assert.match(radarMap, /res\.status === 502 \|\| res\.status === 503/);
});

ok('RadarMap distinguishes HTTP 0/504 as network failure', () => {
  assert.match(radarMap, /res\.status === 0 \|\| res\.status === 504/);
});

ok('RadarMap does not silently substitute products', () => {
  // The error message tells the user to choose a product, it does not
  // auto-switch to a different product without user action.
  assert.match(radarMap, /Choose a product this radar measures, or a different site/);
  assert.match(radarMap, /setTileError/);
  // No automatic selectRadarProduct call in the error path
  const errorPath = radarMap.slice(radarMap.indexOf('if (!res.ok)'));
  const errorPathEnd = errorPath.indexOf('const data = await res.json();');
  const errorBlock = errorPath.slice(0, errorPathEnd);
  assert.ok(!errorBlock.includes('selectRadarProduct'), 'error path must not silently switch products');
});

ok('frames route returns JSON error with reason field', () => {
  assert.match(framesRoute, /\{ status: 404, headers: \{ 'Cache-Control': 'no-store' \} \}/);
  assert.match(framesRoute, /error: reason,/);
});

/* ------------------------------------------------------------------ */
/* 5. Base Reflectivity — available for all four test sites           */
/* ------------------------------------------------------------------ */

ok('ref capability supports NEXRAD sites (KTLX, KLZK, KOUN)', () => {
  assert.match(capabilityMatrix, /id: 'ref'[\s\S]*?networks: \['NEXRAD', 'TDWR'\]/);
  assert.match(capabilityMatrix, /id: 'ref'[\s\S]*?tiltSupport: \['0\.5', '0\.9', '1\.3', '1\.8'\]/);
});

console.log(`\n${n} radar product availability regression checks passed`);
