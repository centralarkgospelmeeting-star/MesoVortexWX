/**
 * Shared JSON fetch for slow-changing global feeds.
 *
 * Multi-pane workspaces mount several maps that request the same hurricane,
 * lightning, and spotter feeds at the same time. Without coordination each
 * pane performs its own network request and its own JSON parse. This helper
 * de-duplicates in-flight requests and keeps a short TTL cache so identical
 * panes share one request and one parsed payload.
 *
 * It never fabricates data: failures reject, are evicted from the cache, and
 * the caller keeps its existing honest error handling.
 */
type CacheEntry = {
  expiresAt: number;
  promise: Promise<any>;
};

const cache = new Map<string, CacheEntry>();

export function fetchSharedJson(url: string, ttlMs = 15_000): Promise<any> {
  const now = Date.now();
  const existing = cache.get(url);
  if (existing && existing.expiresAt > now) return existing.promise;

  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 10_000);
  const promise = fetch(url, { cache: 'no-store', signal: ctrl.signal }).then(async (response) => {
    clearTimeout(t);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return response.json();
  });

  // Evict failed requests so the next poll can retry instead of replaying an
  // error for the full TTL.
  promise.catch(() => {
    clearTimeout(t);
    if (cache.get(url)?.promise === promise) cache.delete(url);
  });

  cache.set(url, { expiresAt: now + Math.max(0, ttlMs), promise });
  return promise;
}
