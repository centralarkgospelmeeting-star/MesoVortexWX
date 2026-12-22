/**
 * Phase 37B P0 — Service worker with build-aware cache invalidation.
 *
 * The CACHE_NAME includes the build ID (injected at build time). A new
 * deployment gets a fresh cache; old caches are purged on activate. This
 * guarantees that a user never runs a stale application shell after a
 * verified new deployment, while preserving user preferences (stored in
 * localStorage, not in the cache).
 *
 * API requests (/api/*) are never cached by this worker — they go straight to
 * the network with their own per-route cache headers.
 */

const CACHE_NAME = "mesovortexwx-shell-v5-29ae0d1";
const APP_SHELL = ['/'];

const LOG_PREFIX = '[mesovortexwx-sw]';

function log(...args) {
  // Keep SW logging minimal; only errors and cache swaps.
  console.log(LOG_PREFIX, ...args);
}

/**
 * Returns true if the response is safe to cache (basic, GET, ok).
 */
function isCacheableResponse(response) {
  return response.ok && response.type === 'basic' && response.status === 200;
}

self.addEventListener('install', (event) => {
  log('install', { cache: CACHE_NAME });
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(APP_SHELL))
      .then(() => {
        log('install complete, claiming immediately');
        return self.skipWaiting();
      })
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => {
        // Delete every cache that isn't the current build's cache. This
        // purges stale shells, old assets, and any cache from a previous
        // deployment so the user never runs outdated code.
        const toDelete = keys.filter((key) => key !== CACHE_NAME);
        return Promise.all(toDelete.map((key) => {
          log('deleting old cache', { key });
          return caches.delete(key);
        }));
      })
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  const url = new URL(request.url);

  // Never proxy API requests through the service worker cache. API routes
  // manage their own freshness/stale-while-revalidate headers and the client
  // handles retries/backoff. Caching API responses here would risk serving
  // stale weather data during an outage.
  if (request.method !== 'GET' || url.origin !== self.location.origin || url.pathname.startsWith('/api/')) return;

  if (request.mode === 'navigate') {
    // Network-first (like navigations) so the latest HTML shell is always
    // served. A hung or unreachable server must not leave the navigation
    // pending forever, so the network attempt is bounded: after 3 seconds the
    // cached shell is served instead and the page's own hydration watchdog
    // explains what happened and offers recovery.
    event.respondWith(
      (async () => {
        try {
          const response = await fetch(request, { signal: AbortSignal.timeout(3000) });
          if (isCacheableResponse(response)) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put('/', copy));
          }
          return response;
        } catch {
          return (await caches.match('/')) || Response.error();
        }
      })()
    );
    return;
  }

  // Network-first for static assets. Hashed prod chunks hit the HTTP cache;
  // dev/stable URLs never serve stale bundles. Offline falls back to cache.
  event.respondWith(
    fetch(request)
      .then((response) => {
        if (isCacheableResponse(response)) {
          const copy = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
        }
        return response;
      })
      .catch(async () => (await caches.match(request)) || Response.error())
  );
});

/**
 * Diagnostic endpoint for the service worker. Exposes cache name and build
 * info so operators can verify which version is running.
 */
self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'GET_SW_INFO') {
    event.ports[0].postMessage({
      cacheName: CACHE_NAME,
      buildTime: '"2026-12-22T00:15:44.019Z"',
    });
  }
});
