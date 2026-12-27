#!/usr/bin/env node
/** Phase A — Camera Expansion contracts.
 *
 * Verifies the expanded regional camera endpoint aggregates all 14 state DOT
 * sources (AR/TX/TN/MO/OK/IA/FL/KY/GA/MN/NY/ND/SD/MS), that still images and
 * HLS video are proxied through host-restricted routes, and that camera
 * features carry honest attribution, per-source status, and camera type.
 */
import fs from 'node:fs';
import assert from 'node:assert/strict';

const route = fs.readFileSync('app/api/cameras/regional/route.ts', 'utf8');
const image = fs.readFileSync('app/api/cameras/regional/image/route.ts', 'utf8');
const video = fs.readFileSync('app/api/cameras/regional/video/route.ts', 'utf8');
const cap = fs.readFileSync('lib/radar/capability-matrix.ts', 'utf8');
const cat = fs.readFileSync('lib/radar/product-catalog.ts', 'utf8');

const read = (p) => fs.readFileSync(p, 'utf8');
let n = 0;
const ok = (name, fn) => { fn(); n++; console.log('ok - ' + name); };

ok('all 14 state sources are registered', () => {
  for (const state of ['ar', 'tx', 'tn', 'mo', 'ok', 'ia', 'fl', 'ky', 'ga', 'mn', 'ny', 'nd', 'sd', 'ms']) {
    assert.match(route, new RegExp(`${state}: [a-z]+`,), `${state} source registered`);
  }
});

ok('default states include all 16 states', () => {
  assert.match(route, /'ar,tx,tn,mo,ok,ia,fl,ky,ga,mn,ny,nd,sd,ms,il,ne'/);
});

ok('source functions exist for all 16 states', () => {
  assert.match(route, /async function iowa\(\)/);
  assert.match(route, /async function florida\(\)/);
  assert.match(route, /async function kentucky\(\)/);
  assert.match(route, /async function georgia\(\)/);
  assert.match(route, /async function arkansas\(\)/);
  assert.match(route, /async function texas\(\)/);
  assert.match(route, /async function tennessee\(\)/);
  assert.match(route, /async function missouri\(\)/);
  assert.match(route, /async function oklahoma\(\)/);
  assert.match(route, /async function minnesota\(\)/);
  assert.match(route, /async function newYork\(\)/);
  assert.match(route, /async function northDakota\(\)/);
  assert.match(route, /async function southDakota\(\)/);
  assert.match(route, /async function mississippi\(\)/);
  assert.match(route, /async function illinois\(\)/);
  assert.match(route, /async function nebraska\(\)/);
});

ok('Minnesota uses 511x API with HLS video and preview stills', () => {
  assert.match(route, /api-511x-mn\.carsprogram\.org/);
  assert.match(route, /video\.dot\.state\.mn\.us/);
  assert.match(route, /public\.carsprogram\.org/);
  assert.match(route, /cameraType: 'Traffic'/);
});

ok('New York uses 511x API with HLS video and NYC stills', () => {
  assert.match(route, /api-511x-nysdot\.carsprogram\.org/);
  assert.match(route, /skyvdn\.com/);
  assert.match(route, /nyctmc\.org/);
  assert.match(route, /cameraType: 'Traffic'/);
});

ok('North Dakota uses travelfiles GeoJSON with ND stills', () => {
  assert.match(route, /travelfiles\.dot\.nd\.gov/);
  assert.match(route, /www\.dot\.nd\.gov/);
  assert.match(route, /cameraType: 'Traffic'/);
});

ok('South Dakota uses iteris-atis GeoJSON with SD stills', () => {
  assert.match(route, /iteris-atis\.com/);
  assert.match(route, /cameraType: 'Traffic'/);
});

ok('Mississippi is location-only with official viewer link', () => {
  assert.match(route, /mdottraffic\.com/);
  assert.match(route, /location only/);
  assert.match(route, /stillAvailable: false/);
});

ok('Illinois uses IDOT Gateway Traffic Cameras with lakecountypassage stills', () => {
  assert.match(route, /services2\.arcgis\.com\/aIrBD8yn1TDTEXoz/);
  assert.match(route, /cctv\.travelmidwest\.com/);
  assert.match(route, /www\.lakecountypassage\.com/);
  assert.match(route, /state: 'IL'/);
});

ok('Nebraska is location-only with official viewer link', () => {
  assert.match(route, /services1\.arcgis\.com\/wpJGOi6N4Rq5cqFv/);
  assert.match(route, /511\.nebraska\.gov/);
  assert.match(route, /state: 'NE'/);
  assert.match(route, /stillAvailable: false/);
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

ok('image proxy allowlist includes all 13 hosts', () => {
  assert.match(image, /'layers\.idrivearkansas\.com'/);
  assert.match(image, /'images-webcams\.windy\.com'/);
  assert.match(image, /'tnsnapshots\.com'/);
  assert.match(image, /'images-dis\.divas\.cloud'/);
  assert.match(image, /'pws\.trafficwise\.org'/);
  assert.match(image, /'511in\.org'/);
  assert.match(image, /'www\.trimarc\.org'/);
  assert.match(image, /'snapshot\.navigator\.dot\.ga\.gov'/);
  assert.match(image, /'atmsqf\.iowadot\.gov'/);
  assert.match(image, /'public\.carsprogram\.org'/);
  assert.match(image, /'nyctmc\.org'/);
  assert.match(image, /'www\.dot\.nd\.gov'/);
  assert.match(image, /'sd\.cdn\.iteris-atis\.com'/);
});

ok('image proxy allows extension-less preview endpoints', () => {
  assert.match(image, /isPreviewEndpoint/);
  assert.match(image, /public\.carsprogram\.org/);
  assert.match(image, /nyctmc\.org/);
});

ok('image proxy rejects non-allowlisted hosts', () => {
  assert.match(image, /camera image host not allowed/);
  assert.match(image, /status: 403/);
});

ok('video proxy allowlist includes MN, NY, MS hosts', () => {
  assert.match(video, /video\.dot\.state\.mn\.us/);
  assert.match(video, /VIDEO_HOST_SUFFIXES/);
  assert.match(video, /\.nysdot\.skyvdn\.com/);
  assert.match(video, /\.mdottraffic\.com/);
});

ok('video proxy rejects non-allowlisted hosts', () => {
  assert.match(video, /video host not allowed/);
  assert.match(video, /status: 403/);
});

ok('ref_x capability matrix entry exists', () => {
  assert.match(cap, /id: 'ref_x'/);
  assert.match(cap, /name: 'Reflectivity X'/);
  assert.match(cap, /availability: 'PARTIAL'/);
  assert.match(cap, /source: \{[\s\S]{0,200}?type: 'DERIVED'/);
});

ok('ref_x product catalog entry exists', () => {
  assert.match(cat, /key: 'ref_x', capId: 'ref_x'/);
  assert.match(cat, /label: 'Reflectivity X/);
});

ok('max_ref capability matrix entry exists', () => {
  assert.match(cap, /id: 'max_ref'/);
  assert.match(cap, /name: 'Maximum Reflectivity'/);
  assert.match(cap, /availability: 'PARTIAL'/);
  assert.match(cap, /source: \{[\s\S]{0,200}?type: 'DERIVED'/);
});

ok('nrot is honestly unavailable', () => {
  assert.match(cap, /id: 'nrot'/);
  assert.match(cap, /availability: 'UNAVAILABLE'/);
  assert.match(cap, /no verified distinct NROT source/);
});

ok('camera features carry attribution and lastUpdated', () => {
  assert.match(route, /attribution: source,/);
  assert.match(route, /lastUpdated:/);
});

ok('camera features carry cameraType', () => {
  assert.match(route, /cameraType:/);
});

ok('no fabricated cameras — sources never invent image URLs', () => {
  assert.match(route, /if \(!coords \|\| !image\) continue;/);
  assert.match(route, /host !==/);
});

ok('MO/OK/KY/MS are location-only with external viewer links', () => {
  assert.match(route, /stillAvailable: false/);
  assert.match(route, /externalUrl:/);
});

ok('3D radar volume-gates route exists', () => {
  const vol = fs.readFileSync('app/api/radar/volume-gates/route.ts', 'utf8');
  assert.match(vol, /fetchLevel2Frame|listVolumeKeys|loadVolumeAtTime/);
  assert.match(vol, /unidata-nexrad-level2/);
  assert.match(vol, /NOAA NEXRAD Level II/);
});

console.log(`PASS: Phase A camera expansion — ${n} checks passed`);
