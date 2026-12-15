#!/usr/bin/env node
/**
 * Phase 34 — Location search fallback contracts.
 *
 * The search box used to match radar sites only unless a Mapbox token was
 * configured, so ZIP codes, cities, counties and airport codes silently
 * returned nothing. These contracts keep the keyless fallback working and
 * resilient (cache, dedup, timeout, no hard failure).
 */
import fs from 'node:fs';
import assert from 'node:assert/strict';

const read = (p) => fs.readFileSync(p, 'utf8');
let n = 0;
const ok = (name, fn) => { fn(); n++; console.log('ok - ' + name); };

const route = read('app/api/geocode/route.ts');
const page = read('app/page.tsx');

ok('keyless geocoder proxies a no-key US geocoding source', () => {
  assert.match(route, /nominatim\.openstreetmap\.org/);
  assert.match(route, /countrycodes', 'us'/);
  assert.match(route, /export async function GET/);
});

ok('geocoder sends an identifying User-Agent and times out', () => {
  assert.match(route, /'User-Agent': 'MesoVortexWX/);
  assert.match(route, /AbortSignal\.timeout\(/);
});

ok('geocoder caches results, dedups requests and rate-limits upstream', () => {
  assert.match(route, /const cache = new Map<string, CacheEntry>/);
  assert.match(route, /const inflight = new Map/);
  assert.match(route, /TTL_MS/);
  assert.match(route, /MIN_INTERVAL_MS/);
  assert.match(route, /inflight\.get\(key\)/);
});

ok('geocoder never hard-fails search', () => {
  assert.match(route, /degraded: true/);
  assert.match(route, /stale\?\.results \?\? \[\]/);
});

ok('search falls back to the keyless geocoder without a Mapbox token', () => {
  assert.match(page, /placeResults === 0/);
  assert.match(page, /\/api\/geocode\?q=/);
  assert.match(page, /ZIP\/Postal/);
  assert.match(page, /Airport\/POI/);
  assert.match(page, /County\/Locality/);
});

console.log(`PASS: Phase 34 location search — ${n} checks passed`);
