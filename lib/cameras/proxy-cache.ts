/**
 * Phase 34A — camera proxy cache and upstream resilience.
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
 * Every result carries instrumentation (provider, host, upstream status,
 * cache state, retry count) that routes surface as response headers and that
 * is logged on failures.
 *
 * The cache never invents imagery or metadata. It only re-serves bytes that an
 * upstream provider actually sent.
 */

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

type CacheEntry = {
  body: ProxyBody;
  contentType: string;
  storedAt: number;
  ttlMs: number;
  staleTtlMs: number;
  upstreamStatus: number | null;
};

type BackoffState = {
  until: number;
  failures: number;
};

const DEFAULT_TTL_MS = 60_000;
const DEFAULT_STALE_TTL_MS = 300_000;
const DEFAULT_TIMEOUT_MS = 15_000;
const MAX_ENTRIES = 500;
const MAX_BACKOFF_MS = 5 * 60_000;

const cache = new Map<string, CacheEntry>();
const inflight = new Map<string, Promise<ProxyFetchResult>>();
const backoff = new Map<string, BackoffState>();

function safeHost(target: string): string {
  try {
    return new URL(target).host;
  } catch {
    return 'unknown';
  }
}

function log(event: string, fields: Record<string, unknown>) {
  // One structured line per notable event. 429s are warned; normal traffic is
  // debug-level so operator consoles stay quiet.
  const line = `[camera-proxy] ${event} ${JSON.stringify(fields)}`;
  if (event === 'rate-limited' || event === 'upstream-error') console.warn(line);
  else if (process.env.CAMERA_PROXY_DEBUG === '1') console.info(line);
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
    : Math.min(MAX_BACKOFF_MS, 15_000 * 2 ** (failures - 1));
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
  if (cache.size <= MAX_ENTRIES) return;
  const oldest = Array.from(cache.entries()).sort((a, b) => a[1].storedAt - b[1].storedAt);
  for (let i = 0; i < oldest.length - MAX_ENTRIES; i++) cache.delete(oldest[i][0]);
}

function entryResult(
  entry: CacheEntry,
  state: ProxyCacheState,
  provider: string,
  host: string,
  rateLimited = false,
  retryAfterMs = 0,
  error?: string,
): ProxyFetchResult {
  const failures = backoff.get(host)?.failures ?? 0;
  return {
    ok: true,
    body: entry.body,
    contentType: entry.contentType,
    upstreamStatus: entry.upstreamStatus,
    cacheState: state,
    rateLimited,
    retryAfterMs,
    retryCount: failures,
    provider,
    host,
    fetchedAt: entry.storedAt,
    error,
  };
}

function failureResult(
  provider: string,
  host: string,
  options: {
    upstreamStatus?: number | null;
    rateLimited?: boolean;
    retryAfterMs?: number;
    error?: string;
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
    error: options.error,
  };
}

async function revalidate(
  target: string,
  cacheKey: string,
  host: string,
  opts: ProxyFetchOptions,
): Promise<ProxyFetchResult> {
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

    if (upstream.status === 429) {
      const retryAfterHeader = Number(upstream.headers.get('retry-after') || '0');
      const { retryAfterMs, retryCount } = registerRateLimit(host, retryAfterHeader);
      log('rate-limited', { provider, host, cacheKey, retryCount, retryAfterMs });
      const existing = cache.get(cacheKey);
      if (existing) {
        return entryResult(existing, 'stale', provider, host, true, retryAfterMs, 'upstream 429');
      }
      return failureResult(provider, host, {
        upstreamStatus: 429,
        rateLimited: true,
        retryAfterMs,
        error: 'Provider temporarily rate limited',
      });
    }

    if (!upstream.ok) {
      log('upstream-error', { provider, host, status: upstream.status, cacheKey });
      const existing = cache.get(cacheKey);
      if (existing) {
        return entryResult(existing, 'stale', provider, host, false, 0, `upstream ${upstream.status}`);
      }
      return failureResult(provider, host, { upstreamStatus: upstream.status, error: `upstream ${upstream.status}` });
    }

    const contentType = upstream.headers.get('content-type') || '';
    const body: ProxyBody = opts.responseType === 'text'
      ? await upstream.text()
      : await upstream.arrayBuffer();

    if (opts.validateFinalUrl) {
      let finalUrl: URL | null = null;
      try { finalUrl = new URL(upstream.url); } catch { finalUrl = null; }
      if (!finalUrl || !opts.validateFinalUrl(finalUrl)) {
        log('upstream-error', { provider, host, status: upstream.status, cacheKey, error: 'final-url-rejected' });
        const existing = cache.get(cacheKey);
        if (existing) return entryResult(existing, 'stale', provider, host, false, 0, 'final-url-rejected');
        return failureResult(provider, host, { upstreamStatus: upstream.status, error: 'final-url-rejected' });
      }
    }

    const entry: CacheEntry = {
      body,
      contentType,
      storedAt: Date.now(),
      ttlMs,
      staleTtlMs,
      upstreamStatus: upstream.status,
    };
    cache.set(cacheKey, entry);
    resetBackoff(host);
    prune(entry.storedAt);
    log('fetched', { provider, host, cacheKey, status: upstream.status, bytes: typeof body === 'string' ? body.length : body.byteLength });
    return entryResult(entry, 'revalidated', provider, host);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    log('upstream-error', { provider, host, cacheKey, error: message });
    const existing = cache.get(cacheKey);
    if (existing) {
      return entryResult(existing, 'stale', provider, host, false, 0, message);
    }
    return failureResult(provider, host, { error: message });
  }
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
  const now = Date.now();
  const cacheKey = opts.cacheKey || target;
  const host = safeHost(target);
  const provider = opts.provider;
  const entry = cache.get(cacheKey);
  const age = entry ? now - entry.storedAt : Number.POSITIVE_INFINITY;

  // 1. Fresh cache — never touch the provider.
  if (entry && age < entry.ttlMs) {
    return Promise.resolve(entryResult(entry, 'fresh', provider, host));
  }

  // 2. De-duplicate concurrent requests for the same upstream URL.
  const pending = inflight.get(cacheKey);
  if (pending) return pending;

  // 3. Provider is cooling down after a 429.
  const remaining = backoffRemaining(host, now);
  if (remaining > 0) {
    if (entry && age < entry.ttlMs + entry.staleTtlMs) {
      return Promise.resolve(entryResult(entry, 'stale', provider, host, true, remaining));
    }
    return Promise.resolve(failureResult(provider, host, {
      rateLimited: true,
      retryAfterMs: remaining,
      error: 'Provider temporarily rate limited',
    }));
  }

  // 4. Stale-while-revalidate — serve the cached copy, refresh in background.
  if (entry && age < entry.ttlMs + entry.staleTtlMs) {
    const promise = revalidate(target, cacheKey, host, opts).finally(() => {
      if (inflight.get(cacheKey) === promise) inflight.delete(cacheKey);
    });
    inflight.set(cacheKey, promise);
    void promise.catch(() => {});
    return Promise.resolve(entryResult(entry, 'stale', provider, host));
  }

  // 5. Cold miss — shared request.
  const promise = revalidate(target, cacheKey, host, opts).finally(() => {
    if (inflight.get(cacheKey) === promise) inflight.delete(cacheKey);
  });
  inflight.set(cacheKey, promise);
  return promise;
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
  return registerRateLimit(host, retryAfterSeconds);
}

/** Milliseconds left in a provider's 429 cooldown, or 0 if it may be retried. */
export function providerBackoffRemaining(host: string): number {
  return backoffRemaining(host, Date.now());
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
