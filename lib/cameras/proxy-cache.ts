/**
 * Phase 34A / Phase 42D P0 — camera proxy cache and upstream resilience.
 *
 * DOT camera providers rate-limit aggressively (HTTP 429). The app used to
 * issue one upstream request per browser request: every popup re-open, every
 * HLS segment re-fetch, and every inventory poll hit the provider again. This
 * module puts a single shared cache in front of every camera upstream:
 *
 *   memory cache        — bounded Map, one process-wide store
 *   TTL cache           — entries are fresh for `ttlMs`
 *   stale-while-revalidate — stale entries are served while one background
 *                             request refreshes them
 *   request de-duplication — concurrent callers of the same URL share one
 *                             in-flight upstream request
 *   cache-before-fetch  — fresh entries never touch the network
 *   429 recovery        — on 429, serve the cached copy; if none exists report
 *                         a rate-limited result. Per-host exponential backoff
 *                         prevents hammering a provider that has already said
 *                         "too many requests".
 *
 * The cache and backoff logic lives in `lib/cache/base.ts` (shared with the
 * general resilience module). This module provides camera-specific types,
 * result shaping, and host-restricted validation.
 *
 * The cache never invents imagery or metadata. It only re-serves bytes that an
 * upstream provider actually sent.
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
  MAX_BACKOFF_MS,
  registerRateLimit,
  backoffRemaining,
} from '@/lib/cache/base';

export type ProxyBody = ArrayBuffer | string;

export type ProxyCacheState = 'fresh' | 'stale' | 'miss' | 'revalidated' | 'rate-limited';

export type ProxyFetchOptions = {
  /** Human-readable provider name for instrumentation headers/logs. */
  provider: string;
  /** How long a stored copy is considered fresh. Default 60s. */
  ttlMs?: number;
  /** How long after freshness a copy may still be served stale. Default 5 min. */
  staleTtlMs?: number;
  /** Upstream request timeout. Default 15s. */
  timeoutMs?: number;
  /** Extra upstream request headers. */
  headers?: Record<string, string>;
  /** Treat the response as text instead of bytes (JSON inventory, HLS manifests). */
  responseType?: 'buffer' | 'text';
  /** Override the cache key (useful to normalise volatile query params). */
  cacheKey?: string;
  /** Re-check the final URL after redirects so the proxy stays host-restricted. */
  validateFinalUrl?: (url: URL) => boolean;
};

export type ProxyFetchResult = {
  ok: boolean;
  body: ProxyBody | null;
  contentType: string;
  upstreamStatus: number | null;
  cacheState: ProxyCacheState;
  /** True when the result comes from, or was blocked by, provider rate limiting. */
  rateLimited: boolean;
  /** Milliseconds until the host may be retried. 0 when not rate limited. */
  retryAfterMs: number;
  /** Consecutive 429 responses observed for this host. */
  retryCount: number;
  provider: string;
  host: string;
  fetchedAt: number;
  error?: string;
};

/** Cached value: body bytes plus the content type the upstream declared. */
type ProxyCachedValue = {
  body: ProxyBody;
  contentType: string;
};

type ProxyCacheEntry = CacheEntry<ProxyCachedValue>;

type ProxyBackoffState = { until: number; failures: number };

const cache = new Map<string, ProxyCacheEntry>();
const inflight = new Map<string, Promise<ProxyFetchResult>>();
const backoff = new Map<string, ProxyBackoffState>();

function log(event: string, fields: Record<string, unknown>) {
  const line = `[camera-proxy] ${event} ${JSON.stringify(fields)}`;
  if (event === 'rate-limited' || event === 'upstream-error') console.warn(line);
  else if (process.env.CAMERA_PROXY_DEBUG === '1') console.info(line);
}

function proxyMakeEntryResult(
  entry: ProxyCacheEntry,
  state: CacheState,
  provider: string,
  host: string,
  upstreamStatus: number | null,
  retryAfterMs: number,
  retryCount: number,
  rateLimited?: boolean,
  error?: string | null,
): ProxyFetchResult {
  const failures = backoff.get(host)?.failures ?? 0;
  return {
    ok: true,
    body: entry.value.body,
    contentType: entry.value.contentType,
    upstreamStatus,
    cacheState: state as ProxyCacheState,
    rateLimited: rateLimited === true,
    retryAfterMs,
    retryCount: failures,
    provider,
    host,
    fetchedAt: entry.storedAt,
    error: error ?? undefined,
  };
}

function proxyMakeFailureResult(
  provider: string,
  host: string,
  options: {
    upstreamStatus?: number | null;
    rateLimited?: boolean;
    retryAfterMs?: number;
    error?: string | null;
    contentType?: string;
  } = {},
): ProxyFetchResult {
  return {
    ok: false,
    body: null,
    contentType: options.contentType ?? '',
    upstreamStatus: options.upstreamStatus ?? null,
    cacheState: options.rateLimited ? 'rate-limited' : 'miss',
    rateLimited: options.rateLimited === true,
    retryAfterMs: options.retryAfterMs ?? 0,
    retryCount: backoff.get(host)?.failures ?? 0,
    provider,
    host,
    fetchedAt: Date.now(),
    error: options.error ?? undefined,
  };
}

/**
 * Cache-before-fetch camera upstream request.
 *
 * - Fresh cache hit: returns immediately, no network.
 * - Same URL already in flight: awaits the shared promise.
 * - Host in 429 backoff: serves stale copy, or fails fast as rate-limited.
 * - Stale copy within its stale window: returns immediately and refreshes in
 *   the background.
 * - Otherwise performs the upstream request (with dedup registered).
 */
export function cachedProxyFetch(target: string, opts: ProxyFetchOptions): Promise<ProxyFetchResult> {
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
    tryUseExisting: (entry: ProxyCacheEntry, now: number, age: number) => {
      return proxyMakeEntryResult(entry, 'fresh', opts.provider, host, entry.upstreamStatus, 0, 0);
    },
    serveStale: (entry: ProxyCacheEntry, state: CacheState, provider: string, h: string, upstreamStatus: number | null, retryAfterMs: number, retryCount: number, rateLimited?: boolean, error?: string | null) => {
      return proxyMakeEntryResult(entry, state, provider, h, upstreamStatus, retryAfterMs, retryCount, rateLimited, error);
    },
    makeFailureResult: (provider: string, h: string, options?: {
      upstreamStatus?: number | null;
      rateLimited?: boolean;
      retryAfterMs?: number;
      error?: string | null;
    }) => proxyMakeFailureResult(provider, h, options),
    revalidate: (target: string, cacheKey: string, h: string) => {
      return revalidate(target, cacheKey, h, cache, inflight, backoff, {
        provider: opts.provider,
        timeoutMs,
        ttlMs,
        staleTtlMs,
        headers: opts.headers,
        validateFinalUrl: opts.validateFinalUrl,
        fetchAndParse: async (response: Response): Promise<ProxyCachedValue> => {
          const contentType = response.headers.get('content-type') || '';
          const body: ProxyBody = opts.responseType === 'text'
            ? await response.text()
            : await response.arrayBuffer();
          return { body, contentType };
        },
        log,
        makeEntryResult: (entry: ProxyCacheEntry, state: CacheState, provider: string, h: string, upstreamStatus: number | null, retryAfterMs: number, retryCount: number, rateLimited?: boolean, error?: string | null) => {
          return proxyMakeEntryResult(entry, state, provider, h, upstreamStatus, retryAfterMs, retryCount, rateLimited, error);
        },
        makeFailureResult: (provider: string, h: string, options?: {
          upstreamStatus?: number | null;
          rateLimited?: boolean;
          retryAfterMs?: number;
          error?: string | null;
        }) => proxyMakeFailureResult(provider, h, options),
      });
    },
  });
}

/** Response headers exposing cache/retry instrumentation to operators and tests. */
export function proxyInstrumentationHeaders(result: ProxyFetchResult): Record<string, string> {
  const headers: Record<string, string> = {
    'X-MesoVortex-Provider': result.provider,
    'X-MesoVortex-Cache': result.cacheState,
    'X-MesoVortex-Retry-Count': String(result.retryCount),
  };
  if (result.upstreamStatus != null) headers['X-MesoVortex-Upstream-Status'] = String(result.upstreamStatus);
  if (result.rateLimited) {
    headers['X-MesoVortex-Rate-Limited'] = '1';
    if (result.retryAfterMs > 0) headers['Retry-After'] = String(Math.max(1, Math.ceil(result.retryAfterMs / 1000)));
  }
  return headers;
}

/** Record a 429 observed outside the cached path (e.g. an MJPEG stream). */
export function noteProviderRateLimit(host: string, retryAfterSeconds: number): { retryAfterMs: number; retryCount: number } {
  return registerRateLimit(backoff, host, retryAfterSeconds);
}

/** Milliseconds left in a provider's 429 cooldown, or 0 if it may be retried. */
export function providerBackoffRemaining(host: string): number {
  return backoffRemaining(backoff, host, Date.now());
}

/** Honest placeholder shown when a still image is rate-limited and nothing is cached. */export function rateLimitedImageSvg(provider: string): string {
  const safe = provider.replace(/[<>&"]/g, '');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="360" viewBox="0 0 640 360" role="img" aria-label="Provider temporarily rate limited">
  <rect width="640" height="360" fill="#020617"/>
  <rect x="24" y="24" width="592" height="312" rx="12" fill="#0b1220" stroke="#334155"/>
  <text x="320" y="168" text-anchor="middle" font-family="system-ui, sans-serif" font-size="20" font-weight="700" fill="#fbbf24">Provider temporarily rate limited</text>
  <text x="320" y="200" text-anchor="middle" font-family="system-ui, sans-serif" font-size="13" fill="#94a3b8">${safe} is limiting requests.</text>
  <text x="320" y="222" text-anchor="middle" font-family="system-ui, sans-serif" font-size="13" fill="#94a3b8">Retrying automatically — cached view shown when available.</text>
</svg>`;
}
