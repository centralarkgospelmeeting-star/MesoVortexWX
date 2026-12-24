/**
 * Phase 37B P0 / Phase 42D P0 — Automatic data recovery for weather API routes.
 *
 * Extends the per-host resilience pattern (shared with the camera proxy cache
 * via `lib/cache/base.ts`) to all weather data sources: radar, alerts,
 * soundings, METAR observations, storm reports, spotters, satellite feeds.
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

import {
  cachedFetch,
  revalidate,
  safeHost,
  CacheEntry,
  CacheState,
  DEFAULT_TTL_MS,
  DEFAULT_STALE_TTL_MS,
  DEFAULT_TIMEOUT_MS,
  registerRateLimit,
  backoffRemaining,
} from '@/lib/cache/base';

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

type ResilienceCacheEntry = CacheEntry<any>;

type ResilienceBackoffState = { until: number; failures: number };

const cache = new Map<string, ResilienceCacheEntry>();
const inflight = new Map<string, Promise<any>>();
const backoff = new Map<string, ResilienceBackoffState>();

function log(event: string, fields: Record<string, unknown>) {
  const line = `[resilience] ${event} ${JSON.stringify(fields)}`;
  if (event === 'rate-limited' || event === 'upstream-error') console.warn(line);
}

function tryParse<T>(data: any, opts: ResilienceOptions<T>): T | null {
  try {
    return opts.parse(JSON.stringify(data));
  } catch {
    return null;
  }
}

function resilienceMakeEntryResult<T>(
  entry: ResilienceCacheEntry,
  state: CacheState,
  provider: string,
  host: string,
  upstreamStatus: number | null,
  retryAfterMs: number,
  retryCount: number,
  rateLimited?: boolean,
  error?: string | null,
): ResilienceResult<T> {
  const failures = backoff.get(host)?.failures ?? 0;
  return {
    ok: !(rateLimited === true),
    data: entry.value,
    state: state as ResilienceState,
    provider,
    host,
    upstreamStatus,
    retryAfterMs,
    retryCount: failures,
    fetchedAt: entry.storedAt,
    lastSuccessfulAt: entry.storedAt,
    error: error ?? null,
  };
}

function resilienceMakeFailureResult<T>(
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

/**
 * Resilient fetch with TTL cache, stale-while-revalidate, request dedup,
 * per-host 429 backoff, and honest stale serving.
 *
 * Returns a result with `ok`, `data`, `state`, and instrumentation. Never
 * throws — callers inspect the result to decide how to render.
 */
export function resilientFetch<T>(target: string, opts: ResilienceOptions<T>): Promise<ResilienceResult<T>> {
  const ttlMs = opts.ttlMs ?? DEFAULT_TTL_MS;
  const staleTtlMs = opts.staleTtlMs ?? DEFAULT_STALE_TTL_MS;
  const timeoutMs = opts.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const host = safeHost(target);

  return cachedFetch(target, cache, inflight, backoff, {
    provider: opts.provider,
    cacheKey: opts.cacheKey,
    ttlMs,
    staleTtlMs,
    log,
    tryUseExisting: (entry: ResilienceCacheEntry, now: number, age: number): ResilienceResult<T> | null => {
      const parsed = tryParse(entry.value, opts);
      if (parsed !== null && opts.isExpired && opts.isExpired(parsed)) {
        return null; // fall through to revalidate
      }
      return resilienceMakeEntryResult(entry, 'fresh', opts.provider, host, entry.upstreamStatus, 0, 0);
    },
    serveStale: (entry: ResilienceCacheEntry, state: CacheState, provider: string, h: string, upstreamStatus: number | null, retryAfterMs: number, retryCount: number, rateLimited?: boolean, error?: string | null): ResilienceResult<T> | null => {
      const parsed = tryParse(entry.value, opts);
      if (parsed !== null && opts.isExpired && opts.isExpired(parsed)) {
        return null; // fall through to fetch
      }
      return resilienceMakeEntryResult(entry, state, provider, h, upstreamStatus, retryAfterMs, retryCount, rateLimited, error);
    },
    makeFailureResult: (provider: string, h: string, options?: {
      upstreamStatus?: number | null;
      rateLimited?: boolean;
      retryAfterMs?: number;
      error?: string | null;
      data?: T | null;
    }) => resilienceMakeFailureResult(provider, h, options),
    revalidate: (target: string, cacheKey: string, h: string) => {
      return revalidate(target, cacheKey, h, cache, inflight, backoff, {
        provider: opts.provider,
        timeoutMs,
        ttlMs,
        staleTtlMs,
        headers: opts.headers,
        validateFinalUrl: opts.validateFinalUrl,
        fetchAndParse: async (response: Response): Promise<T> => {
          const body: string = await response.text();

          // Validate final URL after redirects
          if (opts.validateFinalUrl) {
            let finalUrl: URL | null = null;
            try { finalUrl = new URL(response.url); } catch { finalUrl = null; }
            if (!finalUrl || !opts.validateFinalUrl(finalUrl)) {
              throw new Error('final-url-rejected');
            }
          }

          // Parse body
          let parsed: T | null = null;
          try {
            parsed = opts.parse(body);
          } catch (e) {
            throw new Error(`Parse error: ${String(e)}`);
          }

          // Check expiration — throw so the shared core can validate the stale copy
          if (opts.isExpired && opts.isExpired(parsed)) {
            throw new Error('expired');
          }

          const transformed = opts.transform ? opts.transform(parsed) : parsed;
          return transformed;
        },
        validateStored: (entry: ResilienceCacheEntry) => {
          if (!opts.isExpired) return true;
          const parsedExisting = tryParse(entry.value, opts);
          return parsedExisting !== null && !opts.isExpired(parsedExisting);
        },
        log,
        makeEntryResult: (entry: ResilienceCacheEntry, state: CacheState, provider: string, h: string, upstreamStatus: number | null, retryAfterMs: number, retryCount: number, rateLimited?: boolean, error?: string | null) => {
          return resilienceMakeEntryResult(entry, state, provider, h, upstreamStatus, retryAfterMs, retryCount, rateLimited, error);
        },
        makeFailureResult: (provider: string, h: string, options?: {
          upstreamStatus?: number | null;
          rateLimited?: boolean;
          retryAfterMs?: number;
          error?: string | null;
        }) => resilienceMakeFailureResult(provider, h, options),
      });
    },
  });
}
