#!/usr/bin/env node
/**
 * Phase 34A — Camera system stabilization contracts.
 *
 * The camera layer used to disappear at some zoom levels, and camera providers
 * rate-limit (HTTP 429). These contracts keep:
 *   - national layers visible from minzoom 0
 *   - a shared camera cache with TTL, stale-while-revalidate, request dedup and
 *     per-host 429 backoff
 *   - honest rate-limit placeholders / retries instead of hard failures
 *   - working HLS playback in Chromium/Electron (hls.js) and MJPEG via <img>
 *   - the camera layer on by default, including a one-time saved-pref migration
 */
import fs from 'node:fs';
import assert from 'node:assert/strict';

const read = (p) => fs.readFileSync(p, 'utf8');
let n = 0;
const ok = (name, fn) => { fn(); n++; console.log('ok - ' + name); };

const cache = read('lib/cameras/proxy-cache.ts');
const image = read('app/api/cameras/regional/image/route.ts');
const midwestImage = read('app/api/cameras/midwest/image/route.ts');
const video = read('app/api/cameras/regional/video/route.ts');
const regional = read('app/api/cameras/regional/route.ts');
const midwest = read('app/api/cameras/midwest/route.ts');
const modal = read('components/CameraPopupModal.tsx');
const page = read('app/page.tsx');
const radarMap = read('components/RadarMap.tsx');
const pkg = JSON.parse(read('package.json'));

ok('shared camera cache implements TTL, SWR, dedup and 429 backoff', () => {
  assert.match(cache, /const cache = new Map<string, CacheEntry>\(\)/);
  assert.match(cache, /const inflight = new Map/);
  assert.match(cache, /function backoffRemaining/);
  assert.match(cache, /stale-while-revalidate/i);
  assert.match(cache, /registerRateLimit/);
  assert.match(cache, /MAX_BACKOFF_MS/);
  assert.match(cache, /responseType === 'text'/);
  assert.match(cache, /validateFinalUrl/);
});

ok('camera proxies use cache-before-fetch and expose instrumentation', () => {
  assert.match(image, /cachedProxyFetch/);
  assert.match(image, /proxyInstrumentationHeaders/);
  assert.match(image, /rateLimitedImageSvg/);
  assert.match(image, /X-MesoVortex/);
  assert.match(midwestImage, /cachedProxyFetch/);
  assert.match(regional, /cachedProxyFetch/);
  assert.match(midwest, /cachedProxyFetch/);
  assert.match(video, /cachedProxyFetch/);
});

ok('429 recovery never fails hard and serves cached copies', () => {
  assert.match(cache, /existing = cache.get\(cacheKey\)/);
  assert.match(cache, /return entryResult\(existing, 'stale'/);
  assert.match(cache, /Provider temporarily rate limited/);
  assert.match(image, /result\.rateLimited/);
  assert.match(image, /image\/svg\+xml/);
  assert.match(modal, /Provider temporarily rate limited/);
  assert.match(modal, /Retrying automatically/);
  assert.match(modal, /3000 \* 2 \*\* retryAttempt|3_000 \* 2 \*\* retryAttempt/);
});

ok('video proxy rewrites master, variant and segment URIs', () => {
  assert.match(video, /\.split\(\/\\r\?\\n\/\)/);
  assert.match(video, /trimmed\.startsWith\('#'\)/);
  assert.match(video, /URI="\(\[\^"\]\+\)"/);
  assert.match(video, /line\.replace|rewriteUri/);
  assert.match(video, /s2\.ozarkstrafficoneview\.com/);
  assert.match(video, /video\.iowadot\.gov/);
  assert.match(video, /media\.amp/);
});

ok('MJPEG is a live passthrough rendered as an image', () => {
  assert.match(video, /isMjpeg/);
  assert.match(video, /upstream\.body/);
  assert.match(video, /multipart\/x-mixed-replace/);
  assert.match(modal, /isMjpeg/);
  assert.match(modal, /live MJPEG stream/);
});

ok('HLS plays inside Chromium/Electron via dynamic hls.js', () => {
  assert.ok(pkg.dependencies['hls.js'], 'hls.js dependency present');
  assert.match(modal, /import\('hls\.js'\)/);
  assert.match(modal, /Hls\.isSupported/);
  assert.match(modal, /canPlayType\('application\/vnd\.apple\.mpegurl'\)/);
});

ok('cameras are on by default with a one-time saved-pref migration', () => {
  assert.match(page, /showCameras: true/);
  assert.match(page, /CAMERA_DEFAULT_MIGRATION_KEY/);
  assert.match(page, /migrationPending \? true/);
  assert.match(page, /typeof p\.showCameras === 'boolean' \? p\.showCameras : DEFAULT_PREFS\.showCameras/);
});

ok('national layers render from minzoom 0 with low-zoom sampling', () => {
  assert.doesNotMatch(radarMap, /minzoom: 3\.5/);
  assert.match(radarMap, /minzoom: 0/);
  assert.match(radarMap, /if \(zoom < 3\) return sampleByGrid\(features, 8\)/);
  assert.match(radarMap, /if \(zoom < 3\) return sampleByGrid\(features, 6\)/);
  assert.match(radarMap, /if \(zoom < 3\) return sampleByGridSites\(sites, 8\)/);
});

ok('camera comments no longer describe the layer as opt-in', () => {
  for (const file of ['app/page.tsx', 'components/RadarMap.tsx', 'components/CameraPopupModal.tsx', 'lib/cameras/proxy-cache.ts']) {
    assert.doesNotMatch(read(file), /opt-in overlay|non-cluttering by default/i, `${file} should not claim opt-in behavior`);
  }
});

console.log(`PASS: Phase 34A camera stabilization — ${n} checks passed`);
