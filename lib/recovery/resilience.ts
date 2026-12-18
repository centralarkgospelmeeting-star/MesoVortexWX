/**
 * Phase 37B P0 — Automatic data recovery for weather API routes.
 *
 * Extends the per-host resilience pattern (already used by the camera proxy
 * cache) to all weather data sources: radar, alerts, soundings, METAR
 * observations, storm reports, spotters, satellite feeds.
 *
 * Every provider can rate-limit, go offline, or return stale data. This module
 * ensures that:
 *   - A single provider failure does not cascade (per-host backoff, bounded
 *     retries, request deduplication).
 *   - Stale data is served honestly with a "stale" flag rather than failing
 *     hard.
 *   - Expired warnings are never presented as active during an outage.
 *   - The last successful update time is always reported.
 *
 * Usage:
 *   const result = await resilientFetch(url, {
 *     provider: 'NWS',
 *     host: 'api.weather.gov',
 *     ttlMs: 300_000,          // fresh for 5 min
 *     staleTtlMs: 900_000,     // stale for 15 min
 *     timeoutMs: 10_000,
 *     isExpired: (data) => data.expires < Date.now(), // for time-sensitive data
 *   });
 *
 *   if (!result.ok) {
 *     // Serve stale copy or return honest error
 *   }
 */

export type ResilienceState = 'fresh' | 'stale' | 'miss' | 'rate-limited' | 'error';

export type ResilienceResult<T> = {
  ok: boolean;
  data: T | null;
  state: ResilienceState;
  provider: string;
  host: string;
  upstreamStatus: number | null;
  retryAfterMs: number;
  retryCount: number;
  fetchedAt: number;
  lastSuccessfulAt: number | null;
  error: string | null;
};

type CacheEntry<T> = {
  data: T;
  storedAt: number;
  ttlMs: number;
  staleTtlMs: number;
  upstreamStatus: number | null;
};

type BackoffState = {
  until: number;
  failures: number;
};

type ResilienceOptions<T> = {
  provider: string;
  host: string;
  ttlMs?: number;
  staleTtlMs?: number;
  timeoutMs?: number;
  headers?: Record<string, string>;
  cacheKey?: string;
  validateFinalUrl?: (url: URL) => boolean;
  /** If provided, data with expires < now is treated as expired (never served). */
  isExpired?: (data: T) => boolean;
  /** Parse response body to T. */
  parse: (body: string) => T;
  /** Transform fetched data (e.g., normalize). */
  transform?: (data: T) => T;
};

const DEFAULT_TTL_MS = 60_000;
const DEFAULT_STALE_TTL_MS = 300_000;
const DEFAULT_TIMEOUT_MS = 15_000;
const MAX_ENTRIES = 500;
const MAX_BACKOFF_MS = 5 * 60_000;
const BASE_BACKOFF_MS = 15_000;

const cache = new Map<string, CacheEntry<any>>();
const inflight = new Map<string, Promise<ResilienceResult<any>>>();
const backoff = new Map<string, BackoffState>();

function safeHost(target: string): string {
  try {
    return new URL(target).host;
  } catch {
    return 'unknown';
  }
}

function log(event: string, fields: Record<string, unknown>) {
  const line = `[resilience] ${event} ${JSON.stringify(fields)}`;
  if (event === 'rate-limited' || event === 'upstream-error') console.warn(line);
}

function backoffRemaining(host: string, now: number): number {
  const state = backoff.get(host);
  if (!state) return 0;
  return Math.max(0, state.until - now);
}

function registerRateLimit(host: string, retryAfterSeconds: number): { retryAfterMs: number; retryCount: number } {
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

function resetBackoff(host: string) {
  backoff.delete(host);
}

function prune(now: number) {
  cache.forEach((entry, key) => {
    if (now - entry.storedAt > entry.ttlMs + entry.staleTtlMs) cache.delete(key);
  });
  if (cache.size > MAX_ENTRIES) {
    const oldest = Array.from(cache.entries()).sort((a, b) => a[1].storedAt - b[1].storedAt);
    for (let i = 0; i < oldest.length - MAX_ENTRIES; i++) cache.delete(oldest[i][0]);
  }
}

function entryResult<T>(
  entry: CacheEntry<T>,
  state: ResilienceState,
  provider: string,
  host: string,
  upstreamStatus: number | null,
  retryAfterMs: number,
  retryCount: number,
  rateLimited?: boolean,
  error?: string | null,
): ResilienceResult<T> {
  return {
    ok: !(rateLimited === true) && state !== 'error',
    data: entry.data,
    state,
    provider,
    host,
    upstreamStatus,
    retryAfterMs,
    retryCount,
    fetchedAt: entry.storedAt,
    lastSuccessfulAt: entry.storedAt,
    error: error ?? null,
  };
}

function failureResult<T>(
  provider: string,
  host: string,
  options: {
    upstreamStatus?: number | null;
    rateLimited?: boolean;
    retryAfterMs?: number;
    error?: string | null;
    data?: T | null;
  } = {},
): ResilienceResult<T> {
  return {
    ok: false,
    data: options.data ?? null,
    state: options.rateLimited === true ? 'rate-limited' : 'error',
    provider,
    host,
    upstreamStatus: options.upstreamStatus ?? null,
    retryAfterMs: options.retryAfterMs ?? 0,
    retryCount: backoff.get(host)?.failures ?? 0,
    fetchedAt: Date.now(),
    lastSuccessfulAt: null,
    error: options.error ?? null,
  };
}

async function revalidate<T>(
  target: string,
  cacheKey: string,
  host: string,
  opts: ResilienceOptions<T>,
): Promise<ResilienceResult<T>> {
  const provider = opts.provider;
  const timeoutMs = opts.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const ttlMs = opts.ttlMs ?? DEFAULT_TTL_MS;
  const staleTtlMs = opts.staleTtlMs ?? DEFAULT_STALE_TTL_MS;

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
      const { retryAfterMs, retryCount } = registerRateLimit(host, retryAfterHeader);
      log('rate-limited', { provider, host, cacheKey, retryCount, retryAfterMs });
      const existing = cache.get(cacheKey);
      if (existing) {
        const parsed = tryParse(existing.data, opts);
        if (parsed !== null && opts.isExpired && opts.isExpired(parsed)) {
          return failureResult(provider, host, {
            upstreamStatus: 429,
            rateLimited: true,
            retryAfterMs,
            error: 'Provider temporarily rate limited and cached data is expired',
          });
        }
        return entryResult(existing, 'stale', provider, host, 429, retryAfterMs, retryCount, true, 'upstream 429');
      }
      return failureResult(provider, host, {
        upstreamStatus: 429,
        rateLimited: true,
        retryAfterMs,
        error: 'Provider temporarily rate limited',
      });
    }

    // Non-2xx upstream error
    if (!upstream.ok) {
      log('upstream-error', { provider, host, status: upstream.status, cacheKey });
      const existing = cache.get(cacheKey);
      if (existing) {
        const parsed = tryParse(existing.data, opts);
        if (parsed !== null && opts.isExpired && opts.isExpired(parsed)) {
          return failureResult(provider, host, {
            upstreamStatus: upstream.status,
            error: `Upstream ${upstream.status} and cached data is expired`,
          });
        }
        return entryResult(existing, 'stale', provider, host, upstream.status, 0, 0, false, `upstream ${upstream.status}`);
      }
      return failureResult(provider, host, { upstreamStatus: upstream.status, error: `upstream ${upstream.status}` });
    }

    // Successful response
    const body: string = await upstream.text();

    // Validate final URL after redirects
    if (opts.validateFinalUrl) {
      let finalUrl: URL | null = null;
      try { finalUrl = new URL(upstream.url); } catch { finalUrl = null; }
      if (!finalUrl || !opts.validateFinalUrl(finalUrl)) {
        log('upstream-error', { provider, host, status: upstream.status, cacheKey, error: 'final-url-rejected' });
        const existing = cache.get(cacheKey);
        if (existing) {
          const parsed = tryParse(existing.data, opts);
          if (parsed !== null && opts.isExpired && opts.isExpired(parsed)) {
            return failureResult(provider, host, {
              upstreamStatus: upstream.status,
              error: `Final URL rejected and cached data is expired`,
            });
          }
          return entryResult(existing, 'stale', provider, host, upstream.status, 0, 0, false, 'final-url-rejected');
        }
        return failureResult(provider, host, { upstreamStatus: upstream.status, error: 'final-url-rejected' });
      }
    }

    // Parse body
    let parsed: T | null = null;
    try {
      parsed = opts.parse(body);
    } catch (e) {
      log('parse-error', { provider, host, cacheKey, error: String(e) });
      const existing = cache.get(cacheKey);
      if (existing) {
        const parsedExisting = tryParse(existing.data, opts);
        if (parsedExisting !== null && opts.isExpired && opts.isExpired(parsedExisting)) {
          return failureResult(provider, host, {
            upstreamStatus: upstream.status,
            error: `Parse error and cached data is expired`,
          });
        }
        return entryResult(existing, 'stale', provider, host, upstream.status, 0, 0, false, 'parse error');
      }
      return failureResult(provider, host, { upstreamStatus: upstream.status, error: `Parse error: ${String(e)}` });
    }

    // Check expiration
    if (opts.isExpired && opts.isExpired(parsed)) {
      const existing = cache.get(cacheKey);
      if (existing) {
        const parsedExisting = tryParse(existing.data, opts);
        if (parsedExisting !== null && !opts.isExpired(parsedExisting)) {
          return entryResult(existing, 'stale', provider, host, upstream.status, 0, 0, false, 'new data expired but stale copy valid');
        }
      }
      return failureResult<T>(provider, host, {
        upstreamStatus: upstream.status,
        error: 'Fresh data is expired (outside validity window)',
        data: null,
      });
    }

    const transformed = opts.transform ? opts.transform(parsed) : parsed;

    const entry: CacheEntry<T> = {
      data: transformed,
      storedAt: Date.now(),
      ttlMs,
      staleTtlMs,
      upstreamStatus: upstream.status,
    };
    cache.set(cacheKey, entry);
    resetBackoff(host);
    prune(entry.storedAt);
    log('fetched', { provider, host, cacheKey, status: upstream.status });
    return entryResult(entry, 'fresh', provider, host, upstream.status, 0, 0);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    log('upstream-error', { provider, host, cacheKey, error: message });
    const existing = cache.get(cacheKey);
    if (existing) {
      const parsedExisting = tryParse(existing.data, opts);
      if (parsedExisting !== null && opts.isExpired && opts.isExpired(parsedExisting)) {
        return failureResult(provider, host, {
          upstreamStatus: null,
          error: `Upstream error: ${message} and cached data is expired`,
        });
      }
      return entryResult(existing, 'stale', provider, host, null, 0, 0, false, message);
    }
    return failureResult(provider, host, { error: message });
  }
}

function tryParse<T>(data: any, opts: ResilienceOptions<T>): T | null {
  try {
    return opts.parse(JSON.stringify(data));
  } catch {
    return null;
  }
}

function previousResult(entry: CacheEntry<any>): ResilienceResult<any> {
  return {
    ok: true,
    data: entry.data,
    state: 'stale',
    provider: '',
    host: '',
    upstreamStatus: entry.upstreamStatus,
    retryAfterMs: 0,
    retryCount: 0,
    fetchedAt: entry.storedAt,
    lastSuccessfulAt: entry.storedAt,
    error: null,
  };
}

/**
 * Resilient fetch with TTL cache, stale-while-revalidate, request dedup,
 * per-host 429 backoff, and honest stale serving.
 *
 * Returns a result with `ok`, `data`, `state`, and instrumentation. Never
 * throws — callers inspect the result to decide how to render.
 */
export function resilientFetch<T>(target: string, opts: ResilienceOptions<T>): Promise<ResilienceResult<T>> {
  const now = Date.now();
  const cacheKey = opts.cacheKey || target;
  const host = safeHost(target);
  const provider = opts.provider;
  const entry = cache.get(cacheKey);
  const age = entry ? now - entry.storedAt : Number.POSITIVE_INFINITY;

  // 1. Fresh cache — never touch the provider.
  if (entry && age < entry.ttlMs) {
    const parsed = tryParse(entry.data, opts);
    if (parsed !== null && opts.isExpired && opts.isExpired(parsed)) {
      // Fresh in cache but expired — fall through to revalidate.
    } else {
      return Promise.resolve(entryResult(entry, 'fresh', provider, host, entry.upstreamStatus, 0, 0));
    }
  }

  // 2. De-duplicate concurrent requests for the same upstream URL.
  const pending = inflight.get(cacheKey);
  if (pending) return pending;

  // 3. Provider is cooling down after a 429.
  const remaining = backoffRemaining(host, now);
  if (remaining > 0) {
    if (entry && age < entry.ttlMs + entry.staleTtlMs) {
      const parsed = tryParse(entry.data, opts);
      if (parsed !== null && opts.isExpired && opts.isExpired(parsed)) {
        return Promise.resolve(failureResult(provider, host, {
          rateLimited: true,
          retryAfterMs: remaining,
          error: 'Provider temporarily rate limited and cached data is expired',
        }));
      }
      return Promise.resolve(entryResult(entry, 'stale', provider, host, 429, remaining, 0, true));
    }
    return Promise.resolve(failureResult(provider, host, {
      rateLimited: true,
      retryAfterMs: remaining,
      error: 'Provider temporarily rate limited',
    }));
  }

  // 4. Stale-while-revalidate — serve the cached copy, refresh in background.
  if (entry && age < entry.ttlMs + entry.staleTtlMs) {
    const parsed = tryParse(entry.data, opts);
    if (parsed !== null && opts.isExpired && opts.isExpired(parsed)) {
      // Stale copy is also expired — fall through to fetch.
    } else {
      const promise = revalidate(target, cacheKey, host, opts).finally(() => {
        if (inflight.get(cacheKey) === promise) inflight.delete(cacheKey);
      });
      inflight.set(cacheKey, promise);
      void promise.catch(() => {});
      return Promise.resolve(entryResult(entry, 'stale', provider, host, entry.upstreamStatus, 0, 0));
    }
  }

  // 5. Cold miss — shared request.
  const promise = revalidate(target, cacheKey, host, opts).finally(() => {
    if (inflight.get(cacheKey) === promise) inflight.delete(cacheKey);
  });
  inflight.set(cacheKey, promise);
  return promise;
}
