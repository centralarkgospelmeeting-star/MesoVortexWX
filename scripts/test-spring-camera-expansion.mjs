#!/usr/bin/env node
/** Phase A — Camera Expansion contracts.
 *
 * Verifies the expanded regional camera endpoint aggregates all 9 state DOT
 * sources (AR/TX/TN/MO/OK/IA/FL/KY/GA), that still images are proxied through
 * the host-restricted image route, and that camera features carry honest
 * attribution and per-source status.
 */
import fs from 'node:fs';
import assert from 'node:assert/strict';

const route = fs.readFileSync('app/api/cameras/regional/route.ts', 'utf8');
const image = fs.readFileSync('app/api/cameras/regional/image/route.ts', 'utf8');

let n = 0;
const ok = (name, fn) => { fn(); n++; console.log('ok - ' + name); };

ok('all 9 state sources are registered', () => {
  for (const state of ['ar', 'tx', 'tn', 'mo', 'ok', 'ia', 'fl', 'ky', 'ga']) {
    assert.match(route, new RegExp(`${state}: [a-z]+`,), `${state} source registered`);
  }
});

ok('default states include all 9 states', () => {
  assert.match(route, /'ar,tx,tn,mo,ok,ia,fl,ky,ga'/);
});

ok('source functions exist for all 9 states', () => {
  assert.match(route, /async function iowa\(\)/);
  assert.match(route, /async function florida\(\)/);
  assert.match(route, /async function kentucky\(\)/);
  assert.match(route, /async function georgia\(\)/);
  assert.match(route, /async function arkansas\(\)/);
  assert.match(route, /async function texas\(\)/);
  assert.match(route, /async function tennessee\(\)/);
  assert.match(route, /async function missouri\(\)/);
  assert.match(route, /async function oklahoma\(\)/);
});

ok('Iowa source uses ImageURL field and atmsqf host filter', () => {
  assert.match(route, /p\.ImageURL/);
  assert.match(route, /atmsqf\.iowadot\.gov/);
});

ok('Florida source uses IMAGE field and divas host filter', () => {
  assert.match(route, /p\.IMAGE/);
  assert.match(route, /images-dis\.divas\.cloud/);
});

ok('Kentucky source marks no still and includes lastUpdated', () => {
  assert.match(route, /stillAvailable: false/);
  assert.match(route, /isoFromMs\(p\.updateTS\)/);
});

ok('Georgia source uses URL field and navigator host filter', () => {
  assert.match(route, /p\.URL/);
  assert.match(route, /snapshot\.navigator\.dot\.ga\.gov/);
});

ok('image proxy allowlist includes all 7 hosts', () => {
  assert.match(image, /'layers\.idrivearkansas\.com'/);
  assert.match(image, /'images-webcams\.windy\.com'/);
  assert.match(image, /'tnsnapshots\.com'/);
  assert.match(image, /'images-dis\.divas\.cloud'/);
  assert.match(image, /'pws\.trafficwise\.org'/);
  assert.match(image, /'511in\.org'/);
  assert.match(image, /'www\.trimarc\.org'/);
  assert.match(image, /'snapshot\.navigator\.dot\.ga\.gov'/);
  assert.match(image, /'atmsqf\.iowadot\.gov'/);
});

ok('image proxy rejects non-allowlisted hosts', () => {
  assert.match(image, /camera image host not allowed/);
  assert.match(image, /status: 403/);
});

ok('camera features carry attribution and lastUpdated', () => {
  assert.match(route, /attribution: source,/);
  assert.match(route, /lastUpdated:/);
});

ok('no fabricated cameras — sources never invent image URLs', () => {
  assert.match(route, /if \(!coords \|\| !image\) continue;/);
  assert.match(route, /host !==/);
});

ok('MO/OK/KY are location-only with external viewer links', () => {
  assert.match(route, /stillAvailable: false/);
  assert.match(route, /externalUrl:/);
});

console.log(`PASS: Phase A camera expansion — ${n} checks passed`);
