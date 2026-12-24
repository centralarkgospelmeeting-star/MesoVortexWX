/**
 * Phase 42D P0 — Shared resilience cache core.
 *
 * Extracted from `lib/cameras/proxy-cache.ts` and `lib/recovery/resilience.ts`
 * which both implemented identical TTL caching, stale-while-revalidate,
 * request deduplication, per-host 429 exponential backoff, and cache pruning.
 *
 * This module owns the shared data structures and algorithms. Consumers
 * (camera proxy, resilience module) provide their own fetch/parse logic and
 * result shaping.
 *
 * Never invents data. Only re-serves bytes an upstream actually sent.
 */

export type CacheEntry<V> = {
  value: V;
  storedAt: number;
  ttlMs: number;
  staleTtlMs: number;
  upstreamStatus: number | null;
};

export type BackoffState = {
  until: number;
  failures: number;
};

export type CacheState = 'fresh' | 'stale' | 'miss' | 'revalidated' | 'rate-limited';

export const DEFAULT_TTL_MS = 60_000;
export const DEFAULT_STALE_TTL_MS = 300_000;
export const DEFAULT_TIMEOUT_MS = 15_000;
export const MAX_ENTRIES = 500;
export const MAX_BACKOFF_MS = 5 * 60_000;
export const BASE_BACKOFF_MS = 15_000;

export function safeHost(target: string): string {
  try {
    return new URL(target).host;
  } catch {
    return 'unknown';
  }
}

export function backoffRemaining(backoff: Map<string, BackoffState>, host: string, now: number): number {
  const state = backoff.get(host);
  if (!state) return 0;
  return Math.max(0, state.until - now);
}

export function registerRateLimit(
  backoff: Map<string, BackoffState>,
  host: string,
  retryAfterSeconds: number,
): { retryAfterMs: number; retryCount: number } {
  const now = Date.now();
  const prev = backoff.get(host);
  const failures = (prev?.failures ?? 0) + 1;
  const retryAfter = Number.isFinite(retryAfterSeconds) && retryAfterSeconds > 0
    ? retryAfterSeconds * 1000
    : Math.min(MAX_BACKOFF_MS, BASE_BACKOFF_MS * 2 ** (failures - 1));
  const until = now + retryAfter;
  backoff.set(host, { until, failures });
  return { retryAfterMs: retryAfter, retryCount: failures };
}

export function resetBackoff(backoff: Map<string, BackoffState>, host: string): void {
  backoff.delete(host);
}

export function prune(
  cache: Map<string, CacheEntry<any>>,
  now: number,
  maxEntries: number,
): void {
  cache.forEach((entry, key) => {
    if (now - entry.storedAt > entry.ttlMs + entry.staleTtlMs) cache.delete(key);
  });
  if (cache.size <= maxEntries) return;
  const oldest = Array.from(cache.entries()).sort((a, b) => a[1].storedAt - b[1].storedAt);
  for (let i = 0; i < oldest.length - maxEntries; i++) cache.delete(oldest[i][0]);
}

/**
 * Shared revalidate logic: fetch upstream, handle 429/non-2xx/parse errors,
 * serve stale copies when available, and store successful results.
 *
 * `fetchAndParse` receives the upstream Response and must return the cached
 * value (raw body for proxy-cache, parsed data for resilience). It may throw.
 *
 * `onSuccess` is called with the parsed value and upstream status before
 * storage, allowing consumers to transform or validate.
 *
 * `makeEntryResult` and `makeFailureResult` shape the consumer-specific
 * result object.
 */
export async function revalidate<V, R>(
  target: string,
  cacheKey: string,
  host: string,
  cache: Map<string, CacheEntry<V>>,
  inflight: Map<string, Promise<R>>,
  backoff: Map<string, BackoffState>,
  opts: {
    provider: string;
    timeoutMs?: number;
    ttlMs?: number;
    staleTtlMs?: number;
    headers?: Record<string, string>;
    validateFinalUrl?: (url: URL) => boolean;
    fetchAndParse: (response: Response) => Promise<V>;
    /** Optionally validate that a stored entry is still usable (e.g. not expired).
     * Called when the fresh fetch fails or returns unusable data. Return false
     * to treat the stale copy as unusable too. */
    validateStored?: (entry: CacheEntry<V>) => boolean | Promise<boolean>;
    log: (event: string, fields: Record<string, unknown>) => void;
    makeEntryResult: (
      entry: CacheEntry<V>,
      state: CacheState,
      provider: string,
      host: string,
      upstreamStatus: number | null,
      retryAfterMs: number,
      retryCount: number,
      rateLimited?: boolean,
      error?: string | null,
    ) => R;
    makeFailureResult: (
      provider: string,
      host: string,
      options?: {
        upstreamStatus?: number | null;
        rateLimited?: boolean;
        retryAfterMs?: number;
        error?: string | null;
      },
    ) => R;
  },
): Promise<R> {
  const provider = opts.provider;
  const timeoutMs = opts.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const ttlMs = opts.ttlMs ?? DEFAULT_TTL_MS;
  const staleTtlMs = opts.staleTtlMs ?? DEFAULT_STALE_TTL_MS;

  const serveStaleOrFail = async (existing: CacheEntry<V>, errorMessage: string, upstreamStatus: number | null): Promise<R> => {
    if (opts.validateStored) {
      const usable = await opts.validateStored(existing);
      if (!usable) {
        return opts.makeFailureResult(provider, host, {
          upstreamStatus,
          error: errorMessage,
        });
      }
    }
    return opts.makeEntryResult(existing, 'stale', provider, host, upstreamStatus, 0, 0, false, errorMessage);
  };

  try {
    const upstream = await fetch(target, {
      headers: {
        'User-Agent': 'MesoVortexWX/1.0',
        ...(opts.headers ?? {}),
      },
      redirect: 'follow',
      cache: 'no-store',
      signal: AbortSignal.timeout(timeoutMs),
    });

    // 429 — rate limited
    if (upstream.status === 429) {
      const retryAfterHeader = Number(upstream.headers.get('retry-after') || '0');
      const { retryAfterMs, retryCount } = registerRateLimit(backoff, host, retryAfterHeader);
      opts.log('rate-limited', { provider, host, cacheKey, retryCount, retryAfterMs });
      const existing = cache.get(cacheKey);
      if (existing) {
        return opts.makeEntryResult(existing, 'stale', provider, host, 429, retryAfterMs, retryCount, true, 'upstream 429');
      }
      return opts.makeFailureResult(provider, host, {
        upstreamStatus: 429,
        rateLimited: true,
        retryAfterMs,
        error: 'Provider temporarily rate limited',
      });
    }

    // Non-2xx upstream error
    if (!upstream.ok) {
      opts.log('upstream-error', { provider, host, status: upstream.status, cacheKey });
      const existing = cache.get(cacheKey);
      if (existing) {
        return serveStaleOrFail(existing, `upstream ${upstream.status}`, upstream.status);
      }
      return opts.makeFailureResult(provider, host, { upstreamStatus: upstream.status, error: `upstream ${upstream.status}` });
    }

    // Validate final URL after redirects
    if (opts.validateFinalUrl) {
      let finalUrl: URL | null = null;
      try { finalUrl = new URL(upstream.url); } catch { finalUrl = null; }
      if (!finalUrl || !opts.validateFinalUrl(finalUrl)) {
        opts.log('upstream-error', { provider, host, status: upstream.status, cacheKey, error: 'final-url-rejected' });
        const existing = cache.get(cacheKey);
        if (existing) {
          return serveStaleOrFail(existing, 'final-url-rejected', upstream.status);
        }
        return opts.makeFailureResult(provider, host, { upstreamStatus: upstream.status, error: 'final-url-rejected' });
      }
    }

    // Fetch and parse the body
    const value: V = await opts.fetchAndParse(upstream);

    const entry: CacheEntry<V> = {
      value,
      storedAt: Date.now(),
      ttlMs,
      staleTtlMs,
      upstreamStatus: upstream.status,
    };
    cache.set(cacheKey, entry);
    resetBackoff(backoff, host);
    prune(cache, entry.storedAt, MAX_ENTRIES);
    opts.log('fetched', { provider, host, cacheKey, status: upstream.status });
    return opts.makeEntryResult(entry, 'revalidated', provider, host, upstream.status, 0, 0);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    opts.log('upstream-error', { provider, host, cacheKey, error: message });
    const existing = cache.get(cacheKey);
    if (existing) {
      return serveStaleOrFail(existing, message, null);
    }
    return opts.makeFailureResult(provider, host, { error: message });
  }
}

/**
 * Shared entry-point logic: fresh cache, dedup, backoff, SWR, cold miss.
 *
 * `tryParseExisting` lets consumers attempt to parse/validate a cached entry
 * before serving it (e.g., expiration checks for resilience, content-type
 * checks for proxy-cache). Returns null if the cached entry should not be
 * served as-is.
 */
export function cachedFetch<V, R>(
  target: string,
  cache: Map<string, CacheEntry<V>>,
  inflight: Map<string, Promise<R>>,
  backoff: Map<string, BackoffState>,
  opts: {
    provider: string;
    cacheKey?: string;
    ttlMs?: number;
    staleTtlMs?: number;
    log: (event: string, fields: Record<string, unknown>) => void;
    /** Try to use the cached entry as-is; return null to fall through. */
    tryUseExisting: (entry: CacheEntry<V>, now: number, age: number) => R | null;
    /** Serve a stale entry (for backoff or SWR paths). */
    serveStale: (entry: CacheEntry<V>, state: CacheState, provider: string, host: string, upstreamStatus: number | null, retryAfterMs: number, retryCount: number, rateLimited?: boolean, error?: string | null) => R;
    /** Make a failure result. */
    makeFailureResult: (provider: string, host: string, options?: {
      upstreamStatus?: number | null;
      rateLimited?: boolean;
      retryAfterMs?: number;
      error?: string | null;
    }) => R;
    /** Perform the revalidation (shared core). */
    revalidate: (target: string, cacheKey: string, host: string) => Promise<R>;
  },
): Promise<R> {
  const now = Date.now();
  const cacheKey = opts.cacheKey || target;
  const host = safeHost(target);
  const provider = opts.provider;
  const entry = cache.get(cacheKey);
  const age = entry ? now - entry.storedAt : Number.POSITIVE_INFINITY;

  // 1. Fresh cache — never touch the provider.
  if (entry && age < entry.ttlMs) {
    const used = opts.tryUseExisting(entry, now, age);
    if (used !== null) return Promise.resolve(used);
  }

  // 2. De-duplicate concurrent requests for the same upstream URL.
  const pending = inflight.get(cacheKey);
  if (pending) return pending;

  // 3. Provider is cooling down after a 429.
  const remaining = backoffRemaining(backoff, host, now);
  if (remaining > 0) {
    if (entry && age < entry.ttlMs + entry.staleTtlMs) {
      return Promise.resolve(opts.serveStale(entry, 'stale', provider, host, entry.upstreamStatus, remaining, backoff.get(host)?.failures ?? 0, true));
    }
    return Promise.resolve(opts.makeFailureResult(provider, host, {
      rateLimited: true,
      retryAfterMs: remaining,
      error: 'Provider temporarily rate limited',
    }));
  }

  // 4. Stale-while-revalidate — serve the cached copy, refresh in background.
  if (entry && age < entry.ttlMs + entry.staleTtlMs) {
    const used = opts.tryUseExisting(entry, now, age);
    if (used !== null) {
      const promise = opts.revalidate(target, cacheKey, host).finally(() => {
        if (inflight.get(cacheKey) === promise) inflight.delete(cacheKey);
      });
      inflight.set(cacheKey, promise);
      void promise.catch(() => {});
      return Promise.resolve(used);
    }
  }

  // 5. Cold miss — shared request.
  const promise = opts.revalidate(target, cacheKey, host).finally(() => {
    if (inflight.get(cacheKey) === promise) inflight.delete(cacheKey);
  });
  inflight.set(cacheKey, promise);
  return promise;
}
