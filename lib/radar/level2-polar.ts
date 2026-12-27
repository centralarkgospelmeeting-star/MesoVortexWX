import { RADAR_SITES, type RadarSite } from '../radar-config';
import { colorFromPalette, resolvePalette, resolvePaletteForProduct, type TilePalette } from './tile-palettes';
import { level2DecodeWorker, volumeFromPacked, type PackedMomentCode, type PackedSweepMeta, type PackedVolume } from './level2-worker';

/**
 * Phase 18A added `sr_ref`, `sr_vel` and `phi`.
 *
 * `sr_ref` / `sr_vel` render the real Level II reflectivity and velocity moments
 * directly. NEXRAD Level II is the super-resolution feed: 0.5° azimuth sampling
 * and 250 m gate spacing, against 1° / 1 km legacy Level III. Rendering the
 * decoded gates is therefore the verified super-resolution product; the legacy
 * N0B / N0U raster mosaics are the down-sampled path.
 */
export type PolarMoment = 'cc' | 'min_cc' | 'zdr' | 'kdp' | 'sw' | 'gate' | 'sr_ref' | 'sr_vel' | 'phi' | 'ref';

export type Level2Moment = { moment_data?: Array<number | null>; gate_count?: number; gate_size?: number; first_gate?: number };
/** One decoded Level II radial. Shared by the tile renderer and XSEC. */
export type Level2Radial = { azimuth?: number; elevation_angle?: number; nyquist_velocity?: number; reflect?: Level2Moment | Array<number | null>; rho?: Level2Moment; zdr?: Level2Moment; phi?: Level2Moment; spectrum?: Level2Moment; velocity?: Level2Moment };

type Moment = Level2Moment;
type Radial = Level2Radial;
export type Level2Volume = {
  data: Array<Array<{ record?: Radial }> | undefined>;
  listElevations(): number[];
  /** Phase 22: present only on the worker-wrapped volume. */
  sweepsMeta?: PackedSweepMeta;
};

export interface PolarTileFrame {
  volume: Level2Volume;
  time: string;
  site: RadarSite;
  /** Phase 22: cold-site breakdown, present only when this call loaded it. */
  timings?: { indexMs: number; downloadMs: number; decodeMs: number };
}

type CacheItem = { at: number; promise: Promise<PolarTileFrame> };

/**
 * Phase 21B cache audit.
 *
 * Measured before:
 *   - `VOLUME_TTL_MS` was 45 s, so any tile requested after 45 s of quiet
 *     re-paid the full download + decode: 5.98 s cold, 1.49 s warm, 5.85 s
 *     after the TTL expired (KSHV, production build).
 *   - The map was unbounded, so a long session grew one decoded volume per
 *     site forever.
 *   - The cache was module-local: Next evaluates this module once per server
 *     chunk, which can hand two routes two different caches.
 *   - The S3 key listing (up to 1000 keys over two days) was re-fetched on
 *     every cold load even though a site's key list changes only when a new
 *     scan is published.
 *
 * Now: one process-wide map, 5 minute TTL, bounded to the sites an operator
 * actually uses, and the S3 listing cached separately for 2 minutes.
 */
const VOLUME_TTL_MS = 300_000;
const VOLUME_CACHE_MAX = 4;
const INDEX_TTL_MS = 120_000;
const LEVEL2 = 'https://unidata-nexrad-level2.s3.amazonaws.com';

/**
 * One cache per server process, shared by every module instance of this file.
 * Next may evaluate a lib module once per route chunk, which would otherwise
 * give the frames route and the tile route separate caches (and two downloads).
 */
function volumeCache(): Map<string, CacheItem> {
  const global = globalThis as Record<string, unknown>;
  let store = global.__mesovortex_level2_volume_cache as Map<string, CacheItem> | undefined;
  if (!store) {
    store = new Map<string, CacheItem>();
    global.__mesovortex_level2_volume_cache = store;
  }
  return store;
}

/** S3 key listing per site. A new key appears only when a new scan is published. */
const INDEX_CACHE = new Map<string, { at: number; promise: Promise<{ key: string; time: Date }> }>();

/**
 * Phase 22 — negative cache.
 *
 * A failing upstream (S3 502, site offline) used to be retried by every
 * subsequent tile request and by MesoAI's analysis. With ~48 tiles per viewport
 * that produced a burst of identical failed fetches and made a single outage
 * take minutes to clear. A failure is remembered for a few seconds: long enough
 * to stop the storm, short enough that recovery is picked up promptly.
 */
const FAILURE_TTL_MS = 8_000;
const FAILURES = new Map<string, { at: number; error: Error }>();

function cachedFailure(key: string): Error | null {
  const hit = FAILURES.get(key);
  if (!hit) return null;
  if (Date.now() - hit.at > FAILURE_TTL_MS) {
    FAILURES.delete(key);
    return null;
  }
  return hit.error;
}

function rememberFailure(key: string, error: unknown): void {
  const normalised = error instanceof Error ? error : new Error(String(error));
  FAILURES.set(key, { at: Date.now(), error: normalised });
  while (FAILURES.size > 64) {
    const oldest = FAILURES.keys().next().value;
    if (oldest === undefined || oldest === key) break;
    FAILURES.delete(oldest);
  }
}

function clearFailure(key: string): void {
  FAILURES.delete(key);
}

/**
 * Phase 30B — Level II feed reliability metrics.
 *
 * Operators need to know whether a blank radar pane is their network, the
 * upstream archive, or the decoder. The route already retries once, but that
 * behavior was invisible. These counters are process-wide (like the caches)
 * and only count real load attempts; nothing is estimated.
 */
type SiteReliability = {
  attempts: number;
  successes: number;
  failures: number;
  retries: number;
  timeouts: number;
  cacheHits: number;
  negativeCacheHits: number;
  latencySamples: number;
  latencyTotalMs: number;
  lastLatencyMs: number | null;
  lastSuccessAt: string | null;
  lastFailureAt: string | null;
  lastError: string | null;
};

type ReliabilityStore = {
  startedAt: number;
  requests: number;
  attempts: number;
  successes: number;
  failures: number;
  retries: number;
  timeouts: number;
  cacheHits: number;
  negativeCacheHits: number;
  sites: Map<string, SiteReliability>;
};

function reliabilityStore(): ReliabilityStore {
  const global = globalThis as Record<string, unknown>;
  let store = global.__mesovortex_level2_reliability as ReliabilityStore | undefined;
  if (!store) {
    store = {
      startedAt: Date.now(),
      requests: 0,
      attempts: 0,
      successes: 0,
      failures: 0,
      retries: 0,
      timeouts: 0,
      cacheHits: 0,
      negativeCacheHits: 0,
      sites: new Map(),
    };
    global.__mesovortex_level2_reliability = store;
  }
  return store;
}

function siteReliability(id: string): SiteReliability {
  const store = reliabilityStore();
  const key = id.toUpperCase();
  let entry = store.sites.get(key);
  if (!entry) {
    entry = {
      attempts: 0,
      successes: 0,
      failures: 0,
      retries: 0,
      timeouts: 0,
      cacheHits: 0,
      negativeCacheHits: 0,
      latencySamples: 0,
      latencyTotalMs: 0,
      lastLatencyMs: null,
      lastSuccessAt: null,
      lastFailureAt: null,
      lastError: null,
    };
    store.sites.set(key, entry);
    // Keep the per-site table bounded even after a long road trip.
    while (store.sites.size > 64) {
      const oldest = store.sites.keys().next().value;
      if (oldest === undefined || oldest === key) break;
      store.sites.delete(oldest);
    }
  }
  return entry;
}

function isTimeoutError(error: unknown): boolean {
  const name = (error as { name?: string } | null)?.name || '';
  if (name === 'TimeoutError' || name === 'AbortError') return true;
  return /timed? ?out|timeout|aborted/i.test(String((error as Error | null)?.message ?? error));
}

function recordAttempt(site: RadarSite): number {
  const store = reliabilityStore();
  store.attempts += 1;
  siteReliability(site.id).attempts += 1;
  return Date.now();
}

function recordSuccess(site: RadarSite, startedAt: number): void {
  const store = reliabilityStore();
  const latency = Math.max(0, Date.now() - startedAt);
  const entry = siteReliability(site.id);
  store.successes += 1;
  entry.successes += 1;
  entry.latencySamples += 1;
  entry.latencyTotalMs += latency;
  entry.lastLatencyMs = latency;
  entry.lastSuccessAt = new Date().toISOString();
  entry.lastError = null;
}

function recordFailure(site: RadarSite, error: unknown): void {
  const store = reliabilityStore();
  const entry = siteReliability(site.id);
  store.failures += 1;
  entry.failures += 1;
  entry.lastFailureAt = new Date().toISOString();
  entry.lastError = String((error as Error | null)?.message ?? error).slice(0, 240);
  if (isTimeoutError(error)) {
    store.timeouts += 1;
    entry.timeouts += 1;
  }
}

function recordRetry(site: RadarSite): void {
  const store = reliabilityStore();
  store.retries += 1;
  siteReliability(site.id).retries += 1;
}

function recordCacheHit(site: RadarSite): void {
  const store = reliabilityStore();
  store.cacheHits += 1;
  siteReliability(site.id).cacheHits += 1;
}

function recordNegativeCacheHit(site: RadarSite): void {
  const store = reliabilityStore();
  store.negativeCacheHits += 1;
  siteReliability(site.id).negativeCacheHits += 1;
}

/** Snapshot for /api/radar/level2/metrics and the Radar Workspace health line. */
export function level2ReliabilitySnapshot() {
  const store = reliabilityStore();
  const sites = Array.from(store.sites.entries())
    .map(([id, entry]) => ({
      id,
      attempts: entry.attempts,
      successes: entry.successes,
      failures: entry.failures,
      retries: entry.retries,
      timeouts: entry.timeouts,
      cacheHits: entry.cacheHits,
      negativeCacheHits: entry.negativeCacheHits,
      avgLatencyMs: entry.latencySamples > 0 ? Math.round(entry.latencyTotalMs / entry.latencySamples) : null,
      lastLatencyMs: entry.lastLatencyMs,
      lastSuccessAt: entry.lastSuccessAt,
      lastFailureAt: entry.lastFailureAt,
      lastError: entry.lastError,
    }))
    .sort((a, b) => b.attempts - a.attempts);

  const finalAttempts = store.successes + store.failures;
  return {
    source: 'NOAA NEXRAD Level II (unidata-nexrad-level2 S3)',
    generatedAt: new Date().toISOString(),
    uptimeSeconds: Math.round((Date.now() - store.startedAt) / 1000),
    requests: store.requests,
    attempts: store.attempts,
    successes: store.successes,
    failures: store.failures,
    retries: store.retries,
    timeouts: store.timeouts,
    cacheHits: store.cacheHits,
    negativeCacheHits: store.negativeCacheHits,
    successRate: finalAttempts > 0 ? Math.round((store.successes / finalAttempts) * 1000) / 10 : null,
    avgLatencyMs: store.successes > 0
      ? Math.round(sites.reduce((sum, site) => sum + (site.avgLatencyMs ?? 0) * site.successes, 0) / store.successes)
      : null,
    sites,
  };
}

function siteFor(id: string): RadarSite | undefined {
  const key = id.toUpperCase();
  return RADAR_SITES.find((site) => site.network === 'NEXRAD' && (site.id === key || site.radarId === key || site.radarId === key.replace(/^K/, '')));
}

function s3Keys(xml: string): string[] {
  return Array.from(xml.matchAll(/<Key>([^<]+)<\/Key>/g), (match) => match[1]);
}

/**
 * Phase 36 Priority 4: list all available Level II volume keys (with parse times)
 * for a site, newest first, across today and yesterday. Used for 4D time-history
 * lookup so an operator can step backward through real archived scans.
 */
export async function listVolumeKeys(siteId: string): Promise<Array<{ key: string; time: Date }>> {
  const site = siteFor(siteId);
  if (!site) throw new Error(`Unknown NEXRAD site "${siteId}"`);
  const now = new Date();
  const results: Array<{ key: string; time: Date }> = [];
  for (const dayOffset of [0, 1]) {
    const date = new Date(now.getTime() - dayOffset * 86_400_000);
    const y = date.getUTCFullYear();
    const m = String(date.getUTCMonth() + 1).padStart(2, '0');
    const d = String(date.getUTCDate()).padStart(2, '0');
    const prefix = `${y}/${m}/${d}/${site.id}/`;
    const url = `${LEVEL2}/?list-type=2&max-keys=1000&prefix=${encodeURIComponent(prefix)}`;
    const res = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(12_000) });
    if (!res.ok) throw new Error(`Level II index returned ${res.status}`);
    const keys = s3Keys(await res.text()).filter((key) => /_V0[0-9]$/.test(key));
    for (const key of keys) {
      const match = key.match(/(\d{8})_(\d{6})_V\d+$/);
      if (!match) continue;
      const time = new Date(`${match[1].slice(0, 4)}-${match[1].slice(4, 6)}-${match[1].slice(6, 8)}T${match[2].slice(0, 2)}:${match[2].slice(2, 4)}:${match[2].slice(4, 6)}Z`);
      results.push({ key, time });
    }
  }
  results.sort((a, b) => b.time.getTime() - a.time.getTime());
  return results;
}

/** Return the key whose scan time is closest to targetTime. */
export function closestVolumeKey(
  keys: Array<{ key: string; time: Date }>,
  targetTime: Date,
): { key: string; time: Date } | null {
  if (keys.length === 0) return null;
  return keys.reduce((best, cur) =>
    Math.abs(cur.time.getTime() - targetTime.getTime()) <
    Math.abs(best.time.getTime() - targetTime.getTime())
      ? cur
      : best,
  );
}

async function latestObject(site: RadarSite): Promise<{ key: string; time: Date }> {
  const failureKey = `index|${site.id}`;
  const failure = cachedFailure(failureKey);
  if (failure) throw failure;
  const cached = INDEX_CACHE.get(site.id);
  if (cached && Date.now() - cached.at < INDEX_TTL_MS) return cached.promise;
  if (cached) INDEX_CACHE.delete(site.id);

  const promise = (async () => {
    const now = new Date();
    for (const dayOffset of [0, 1]) {
      const date = new Date(now.getTime() - dayOffset * 86_400_000);
      const y = date.getUTCFullYear();
      const m = String(date.getUTCMonth() + 1).padStart(2, '0');
      const d = String(date.getUTCDate()).padStart(2, '0');
      const prefix = `${y}/${m}/${d}/${site.id}/`;
      const url = `${LEVEL2}/?list-type=2&max-keys=1000&prefix=${encodeURIComponent(prefix)}`;
      const res = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(12_000) });
      if (!res.ok) throw new Error(`Level II index returned ${res.status}`);
      const keys = s3Keys(await res.text()).filter((key) => /_V0[0-9]$/.test(key));
      for (const key of keys.reverse()) {
        const match = key.match(/(\d{8})_(\d{6})_V\d+$/);
        if (!match) continue;
        const time = new Date(`${match[1].slice(0, 4)}-${match[1].slice(4, 6)}-${match[1].slice(6, 8)}T${match[2].slice(0, 2)}:${match[2].slice(2, 4)}:${match[2].slice(4, 6)}Z`);
        if (now.getTime() - time.getTime() <= 20 * 60_000) return { key, time };
      }
    }
    throw new Error(`No Level II volume scan for ${site.id} has arrived in the last 20 minutes`);
  })();

  INDEX_CACHE.set(site.id, { at: Date.now(), promise });
  try {
    const result = await promise;
    clearFailure(failureKey);
    return result;
  } catch (error) {
    INDEX_CACHE.delete(site.id);
    rememberFailure(failureKey, error);
    throw error;
  }
}

async function loadVolume(site: RadarSite): Promise<PolarTileFrame> {
  const failureKey = `volume|${site.id}`;
  reliabilityStore().requests += 1;
  const failure = cachedFailure(failureKey);
  if (failure) {
    recordNegativeCacheHit(site);
    throw failure;
  }
  const cache = volumeCache();
  const cached = cache.get(site.id);
  if (cached && Date.now() - cached.at < VOLUME_TTL_MS) {
    // Touch the entry so the eviction order is "least recently used".
    cache.delete(site.id);
    cache.set(site.id, cached);
    recordCacheHit(site);
    return cached.promise;
  }
  if (cached) cache.delete(site.id);

  const attemptLoad = async (): Promise<PolarTileFrame> => {
    const attemptStartedAt = recordAttempt(site);
    const indexStartedAt = Date.now();
    const { key, time } = await latestObject(site);
    const indexMs = Date.now() - indexStartedAt;
    const downloadStartedAt = Date.now();
    const res = await fetch(`${LEVEL2}/${key.split('/').map(encodeURIComponent).join('/')}`, {
      cache: 'no-store',
      signal: AbortSignal.timeout(25_000),
    });
    if (!res.ok) throw new Error(`Level II scan download returned ${res.status}`);
    if (Number(res.headers.get('content-length') || 0) > 50_000_000) throw new Error('Level II scan exceeds the 50 MB safety limit');
    const buffer = Buffer.from(await res.arrayBuffer());
    const downloadMs = Date.now() - downloadStartedAt;
    if (buffer.length > 50_000_000) throw new Error('Level II scan exceeds the 50 MB safety limit');

    // Phase 21D: the decode runs in a worker thread. Measured: 5.3 s of decode
    // and ~1 s of packing both happen off the request thread, the scan buffer is
    // transferred rather than copied, and the main thread stays responsive (the
    // event loop kept ticking throughout the decode). If the worker cannot be
    // used, fall back to decoding here — the values are identical either way.
    const decodeStartedAt = Date.now();
    if (!level2DecodeWorker.unavailable) {
      const arrayBuffer = buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength) as ArrayBuffer;
      const packed: PackedVolume = await level2DecodeWorker.decode(arrayBuffer, time.toISOString());
      const volume = volumeFromPacked(packed) as unknown as Level2Volume;
      if (!volume.listElevations().length) throw new Error('Downloaded Level II volume contains no radar elevations');
      recordSuccess(site, attemptStartedAt);
      return { volume, time: time.toISOString(), site, timings: { indexMs, downloadMs, decodeMs: Date.now() - decodeStartedAt } };
    }

    // Fallback: decode on the request thread. Kept for runtimes where
    // worker_threads is unavailable; identical decoded values.
    const { Level2Radar } = require('nexrad-level-2-data') as {
      Level2Radar: new (file: Buffer, options: { logger: false }) => Level2Volume;
    };
    const volume = new Level2Radar(buffer, { logger: false });
    if (!volume.listElevations().length) throw new Error('Downloaded Level II volume contains no radar elevations');
    recordSuccess(site, attemptStartedAt);
    return { volume, time: time.toISOString(), site, timings: { indexMs, downloadMs, decodeMs: Date.now() - decodeStartedAt } };
  };
  // Phase 30A reliability: one retry for transient index/download failures
  // before the negative cache remembers the failure for 8s.
  const promise = attemptLoad().catch(async (firstError) => {
    recordRetry(site);
    await new Promise((resolve) => setTimeout(resolve, 750));
    try { return await attemptLoad(); } catch { throw firstError; }
  });

  cache.set(site.id, { at: Date.now(), promise });
  // Bound the cache to the sites an operator actually uses. A decoded volume is
  // large enough that an unbounded map is a memory leak, not a cache.
  while (cache.size > VOLUME_CACHE_MAX) {
    const oldest = cache.keys().next().value;
    if (oldest === undefined || oldest === site.id) break;
    cache.delete(oldest);
  }
  try {
    const result = await promise;
    clearFailure(failureKey);
    return result;
  } catch (error) {
    cache.delete(site.id);
    recordFailure(site, error);
    rememberFailure(failureKey, error);
    throw error;
  }
}

/**
 * Phase 21B — derived tile index.
 *
 * `level2RgbaTile` is called once per map tile (~48 for a full viewport) and
 * used to re-derive the same structures every time: the best-elevation sweep,
 * its azimuth-sorted radials, a per-radial typed value array, the KDP gradient
 * (O(gates) per radial per tile) and the per-radial Nyquist fallback. That work
 * is per (volume, product, tilt), not per tile.
 *
 * Measured: a full-viewport product switch took ~2.9 s with this work repeated
 * per tile. The index is derived once and reused, in an LRU so a handful of
 * products can be cached at once.
 */
type TileIndex = {
  radials: Radial[];
  firstGateKm: number;
  gateSizeKm: number;
  /** Decoded gate values per radial (KDP gradient where the product needs it). */
  samples: Map<Radial, Float32Array>;
  /** Product moment per radial, so a pixel never re-resolves the moment. */
  moments: Map<Radial, Moment>;
  /** Per-radial Nyquist used by velocity rendering. */
  nyquist: Map<Radial, number>;
  kdp: boolean;
};

const TILE_INDEX_MAX = 8;
/** Keyed by the decoded volume object, so a cached volume keeps its indexes. */
const TILE_INDEXES = new WeakMap<Level2Volume, Map<string, TileIndex>>();

function tileIndex(frame: PolarTileFrame, product: PolarMoment, tilt: number): TileIndex {
  let perVolume = TILE_INDEXES.get(frame.volume);
  if (!perVolume) {
    perVolume = new Map<string, TileIndex>();
    TILE_INDEXES.set(frame.volume, perVolume);
  }
  const key = `${product}|${tilt}`;
  const hit = perVolume.get(key);
  if (hit) {
    perVolume.delete(key);
    perVolume.set(key, hit);
    return hit;
  }

  const radials = bestElevation(frame.volume, tilt, product)
    .filter((radial) => Number.isFinite(radial.azimuth))
    .sort((a, b) => (a.azimuth || 0) - (b.azimuth || 0));
  const first = radials.find((radial) => momentFor(radial, product)?.moment_data?.length);
  const firstMoment = first && momentFor(first, product);
  if (!first || !firstMoment?.moment_data) throw new Error(`${product.toUpperCase()} is not present in the ${tilt}° Level II scan`);

  const gateSizeKm = firstMoment.gate_size || 0.25;
  const firstGateKm = firstMoment.first_gate || 2.125;
  const kdp = product === 'kdp';
  const samples = new Map<Radial, Float32Array>();
  const moments = new Map<Radial, Moment>();
  const nyquist = new Map<Radial, number>();
  for (const radial of radials) {
    const moment = momentFor(radial, product);
    if (!moment?.moment_data) continue;
    moments.set(radial, moment);
    const values = kdp
      ? deriveKdp(moment.moment_data, moment.gate_size || gateSizeKm)
      : Float32Array.from(moment.moment_data, (value) => (value == null ? Number.NaN : value));
    samples.set(radial, values);
    nyquist.set(radial, radialNyquist(radial, values));
  }

  const index: TileIndex = { radials, firstGateKm, gateSizeKm, samples, moments, nyquist, kdp };
  perVolume.set(key, index);
  while (perVolume.size > TILE_INDEX_MAX) {
    const oldest = perVolume.keys().next().value;
    if (oldest === undefined || oldest === key) break;
    perVolume.delete(oldest);
  }
  return index;
}

/** Product → packed moment code. Mirrors `momentFor` exactly. */
export function momentCode(product: PolarMoment): PackedMomentCode {
  if (product === 'cc' || product === 'min_cc') return 'rho';
  if (product === 'zdr') return 'zdr';
  if (product === 'sw') return 'spectrum';
  if (product === 'gate' || product === 'sr_vel') return 'velocity';
  if (product === 'sr_ref' || product === 'ref') return 'reflect';
  return 'phi';
}

function bestElevation(volume: Level2Volume, degrees: number, product?: PolarMoment): Radial[] {
  const elevations = volume.listElevations();
  const meta = volume.sweepsMeta;

  // Phase 22: the worker already averaged every sweep's elevation and counted
  // the radials that carry each moment. Choosing the sweep from that summary
  // avoids materialising all ~6,500 radials of a 12-sweep volume just to throw
  // all but one sweep away (measured 0.46 s of first-tile lazy materialisation).
  if (meta?.meanElevation) {
    let bestIndex = -1;
    let bestDifference = Number.POSITIVE_INFINITY;
    let bestMomentRadials = -1;
    const code = product ? momentCode(product) : null;
    for (let order = 0; order < elevations.length; order += 1) {
      const angle = meta.meanElevation[order];
      if (!Number.isFinite(angle)) continue;
      const difference = Math.abs(angle - degrees);
      const momentRadials = code ? (meta.momentPresent[code]?.[order] ?? 0) : 0;
      if (difference < bestDifference - 0.02 || (Math.abs(difference - bestDifference) <= 0.02 && momentRadials > bestMomentRadials)) {
        bestDifference = difference;
        bestMomentRadials = momentRadials;
        bestIndex = order;
      }
    }
    if (bestIndex < 0) return [];
    return (volume.data[elevations[bestIndex]] || [])
      .map((item) => item.record)
      .filter((record): record is Radial => Boolean(record));
  }

  // Synchronous fallback volume (no packed summary): derive from the radials.
  let best: Radial[] = [];
  let bestDifference = Number.POSITIVE_INFINITY;
  let bestMomentRadials = -1;
  for (const elevation of elevations) {
    const radials = (volume.data[elevation] || []).map((item) => item.record).filter((record): record is Radial => Boolean(record));
    const angles = radials.map((radial) => radial.elevation_angle).filter((angle): angle is number => Number.isFinite(angle));
    if (!angles.length) continue;
    const angle = angles.reduce((sum, value) => sum + value, 0) / angles.length;
    const difference = Math.abs(angle - degrees);
    const momentRadials = product ? radials.filter((radial) => momentFor(radial, product)?.moment_data?.length).length : 0;
    if (difference < bestDifference - 0.02 || (Math.abs(difference - bestDifference) <= 0.02 && momentRadials > bestMomentRadials)) {
      bestDifference = difference;
      bestMomentRadials = momentRadials;
      best = radials;
    }
  }
  return best;
}

export function momentFor(radial: Radial, product: PolarMoment): Moment | undefined {
  if (product === 'cc' || product === 'min_cc') return radial.rho;
  if (product === 'zdr') return radial.zdr;
  if (product === 'sw') return radial.spectrum;
  if (product === 'gate' || product === 'sr_vel') return radial.velocity;
  if (product === 'sr_ref' || product === 'ref') return reflectMoment(radial);
  return radial.phi;
}

/**
 * Level II decoders expose reflectivity either as a structured moment or as a
 * bare value array. Normalize to the structured form so one code path renders
 * both shapes.
 */
export function reflectMoment(radial: Radial): Moment | undefined {
  const reflect = radial.reflect;
  if (!reflect) return undefined;
  if (Array.isArray(reflect)) {
    return { moment_data: reflect as Array<number | null>, gate_size: 0.25, gate_count: reflect.length, first_gate: 2.125 };
  }
  return reflect;
}

/**
 * Level II reflectivity is encoded dBZ. Phase 18C routes BR through the shared
 * palette table so both reflectivity tables live in one place.
 */
export function reflectivityPaletteColor(value: number, table: TilePalette): [number, number, number, number] {
  // Phase 29A correctness: custom/imported tables (ids outside the built-in
  // set) must actually color the gates — previously only 'br' did.
  if (table.id === 'br' || isCustomPalette(table)) return colorFromPalette(table, value);
  return reflectColor(value);
}

/** Imported palettes travel as objects with non-built-in ids (custom:*). */
export function isCustomPalette(table: TilePalette | null | undefined): boolean {
  return !!table && !!table.stops?.length && !['nws', 'br', 'vel', 'cc'].includes(table.id);
}

function reflectColor(value: number): [number, number, number, number] {
  if (!Number.isFinite(value) || value < 5 || value > 80) return [0, 0, 0, 0];
  if (value < 10) return [30, 90, 200, 120];
  if (value < 15) return [40, 150, 240, 130];
  if (value < 20) return [50, 200, 250, 135];
  if (value < 25) return [40, 220, 140, 145];
  if (value < 30) return [30, 200, 60, 155];
  if (value < 35) return [180, 220, 30, 165];
  if (value < 40) return [250, 210, 40, 175];
  if (value < 45) return [250, 150, 30, 190];
  if (value < 50) return [240, 90, 30, 200];
  if (value < 55) return [230, 40, 40, 210];
  if (value < 60) return [215, 20, 120, 215];
  if (value < 65) return [200, 20, 200, 220];
  if (value < 70) return [170, 30, 200, 225];
  if (value < 75) return [120, 60, 230, 230];
  return [255, 255, 255, 235];
}

/**
 * Radial velocity in m/s, colored by direction and scaled to the radial's
 * Nyquist interval. Values outside the interval stay in-band by construction:
 * Level II velocity is folded, so the sign is the physical reading.
 */
function velocityColor(value: number, nyquist: number): [number, number, number, number] {
  if (!Number.isFinite(value) || value === 0) return [0, 0, 0, 0];
  // Nyquist comes from the Level II RAD block. When a volume omits it, fall
  // back to the gate's own magnitude so the display still has a valid scale
  // instead of silently rendering nothing (or a NaN alpha).
  const scale = Number.isFinite(nyquist) && nyquist > 0 ? nyquist : Math.abs(value);
  const magnitude = Math.min(1, Math.abs(value) / scale);
  if (value < 0) {
    // Inbound (toward radar): green → deep blue with magnitude.
    const green = Math.round(120 + 100 * (1 - magnitude));
    const blue = Math.round(60 + 170 * magnitude);
    return [20, green, blue, Math.round(160 + 70 * magnitude)];
  }
  // Outbound (away from radar): yellow → red with magnitude.
  const red = Math.round(220 + 35 * magnitude);
  const green = Math.round(220 - 190 * magnitude);
  return [red, green, 30, Math.round(160 + 70 * magnitude)];
}

/**
 * Per-radial Nyquist. Some volumes omit the RAD-block field, so the observed
 * maximum magnitude of the radial is used and the fallback is documented at the
 * call site. Never returns a non-positive or non-finite number.
 */
function radialNyquist(radial: Radial, values: Float32Array): number {
  const declared = (radial as { nyquist_velocity?: number }).nyquist_velocity;
  if (typeof declared === 'number' && Number.isFinite(declared) && declared > 0) return declared;
  let maximum = 0;
  for (let index = 0; index < values.length; index++) {
    const value = values[index];
    if (Number.isFinite(value)) maximum = Math.max(maximum, Math.abs(value));
  }
  return maximum > 0 ? maximum : 1;
}

/** Raw differential phase in degrees, mapped through the selected table. */
function phaseColor(value: number, table: TilePalette): [number, number, number, number] {
  if (!Number.isFinite(value) || value < 10) return [0, 0, 0, 0];
  if (table.id !== 'cc') {
    // Any non-polarimetric table is mapped onto 0-360 by a fixed, documented
    // scale: the table's lowest stop is 0 degrees and its top stop is 360.
    const scaled = table.stops[0].value + (value / 360) * (table.stops[table.stops.length - 1].value - table.stops[0].value);
    return colorFromPalette(table, scaled);
  }
  if (value < 20) return [60, 80, 230, 150];
  if (value < 60) return [0, 190, 220, 165];
  if (value < 100) return [0, 200, 90, 180];
  if (value < 140) return [200, 220, 30, 190];
  if (value < 180) return [250, 190, 40, 200];
  if (value < 240) return [255, 130, 30, 205];
  if (value < 300) return [235, 60, 60, 210];
  return [190, 0, 200, 215];
}

export function unwrapPhase(data: Array<number | null>): Float64Array {
  const output = new Float64Array(data.length);
  output.fill(Number.NaN);
  let offset = 0;
  let previous: number | undefined;
  for (let i = 0; i < data.length; i++) {
    const raw = data[i];
    if (raw == null || !Number.isFinite(raw)) {
      previous = undefined;
      offset = 0;
      continue;
    }
    let current = raw + offset;
    if (previous !== undefined) {
      const delta = current - previous;
      if (delta > 180) { offset -= 360; current -= 360; }
      else if (delta < -180) { offset += 360; current += 360; }
    }
    output[i] = current;
    previous = current;
  }
  return output;
}

export function deriveKdp(phase: Array<number | null>, gateSizeKm: number): Float32Array {
  const unwrapped = unwrapPhase(phase);
  const result = new Float32Array(phase.length);
  result.fill(Number.NaN);
  const halfWindow = 3; // 7 gates = 1.75 km at 250 m gate spacing.
  for (let center = halfWindow; center < phase.length - halfWindow; center++) {
    let count = 0, sumX = 0, sumY = 0, sumXX = 0, sumXY = 0;
    for (let i = center - halfWindow; i <= center + halfWindow; i++) {
      if (!Number.isFinite(unwrapped[i])) continue;
      const x = (i - center) * gateSizeKm;
      const y = unwrapped[i];
      count++; sumX += x; sumY += y; sumXX += x * x; sumXY += x * y;
    }
    const denominator = count * sumXX - sumX * sumX;
    if (count < 5 || denominator === 0) continue;
    const slope = (count * sumXY - sumX * sumY) / denominator;
    const kdp = slope / 2;
    if (Number.isFinite(kdp) && kdp >= -10 && kdp <= 20) result[center] = kdp;
  }
  return result;
}

function nearestRadial(radials: Radial[], bearing: number): Radial | undefined {
  let low = 0, high = radials.length;
  while (low < high) {
    const middle = (low + high) >>> 1;
    if ((radials[middle].azimuth || 0) < bearing) low = middle + 1;
    else high = middle;
  }
  const candidates = [radials[(low - 1 + radials.length) % radials.length], radials[low % radials.length]];
  let best: Radial | undefined;
  let bestDifference = 360;
  for (const radial of candidates) {
    if (!radial || !Number.isFinite(radial.azimuth)) continue;
    const raw = Math.abs((radial.azimuth as number) - bearing);
    const difference = Math.min(raw, 360 - raw);
    if (difference < bestDifference) { best = radial; bestDifference = difference; }
  }
  return bestDifference <= 1.1 ? best : undefined;
}

function destination(lat: number, lon: number, targetLat: number, targetLon: number) {
  const rad = Math.PI / 180;
  const dLat = (targetLat - lat) * rad;
  const dLon = (targetLon - lon) * rad;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat * rad) * Math.cos(targetLat * rad) * Math.sin(dLon / 2) ** 2;
  const distanceKm = 6371.0088 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  const yy = Math.sin(dLon) * Math.cos(targetLat * rad);
  const xx = Math.cos(lat * rad) * Math.sin(targetLat * rad) - Math.sin(lat * rad) * Math.cos(targetLat * rad) * Math.cos(dLon);
  const bearing = (Math.atan2(yy, xx) / rad + 360) % 360;
  return { distanceKm, bearing };
}

export function level2RgbaTile(
  frame: PolarTileFrame,
  product: PolarMoment,
  tilt: number,
  z: number,
  x: number,
  y: number,
  size = 256,
  /** Phase 18C: selected color table. Defaults to the NWS table. */
  palette?: TilePalette | null,
  /**
   * Phase 18D clutter filter: reflectivity dBZ floor for the display.
   * 0 disables the filter. Gates below the floor are not drawn, so
   * clear-air speckle and ground clutter do not wash out real echo.
   * This is a display filter only: the underlying gate values are never
   * modified, and the filter is off by default.
   */
  clutterFloorDbz?: number,
): Uint8Array {
  // Phase 18C: a selected table only applies when it was written for this
  // moment family. A reflectivity table is never applied to velocity (it would
  // blank the layer), and vice versa; the product's own table is used instead.
  // Phase 29A correctness: preserve custom/imported palette OBJECTS (stops
  // included) — resolving by id alone dropped them to the NWS fallback, so
  // imported palettes had no visible effect despite the route reporting
  // X-MesoVortex-Palette-Applied: custom.
  const momentFamily = product === 'sr_ref' || product === 'ref' ? 'reflectivity' : product === 'sr_vel' ? 'velocity' : 'polarimetric';
  const table = isCustomPalette(palette) && palette!.appliesTo === momentFamily
    ? palette!
    : resolvePaletteForProduct(palette?.id ?? null, momentFamily);
  const customTable = isCustomPalette(table) ? table : null;
  if (product === 'min_cc') return volumeMinimumCcTile(frame, z, x, y, size, customTable);
  // Phase 21B: the sweep, its sorted radials, the typed gate arrays, the KDP
  // gradients and the Nyquist fallbacks are derived once per (volume, product,
  // tilt) and reused by every tile in the viewport.
  const index = tileIndex(frame, product, tilt);
  const { radials, firstGateKm, gateSizeKm } = index;
  const samples = index.samples;
  const moments = index.moments;
  const nyquistByRadial = index.nyquist;
  const kdp = index.kdp;
  const extent = Math.pow(2, z);
  const rgba = new Uint8Array(size * size * 4);

  for (let py = 0; py < size; py++) {
    const tileY = y + (py + 0.5) / size;
    const lat = (180 / Math.PI) * Math.atan(Math.sinh(Math.PI * (1 - 2 * tileY / extent)));
    for (let px = 0; px < size; px++) {
      const tileX = x + (px + 0.5) / size;
      const lon = tileX / extent * 360 - 180;
      const { distanceKm, bearing } = destination(frame.site.lat, frame.site.lon, lat, lon);
      if (distanceKm < firstGateKm - gateSizeKm / 2 || distanceKm > 460) continue;
      const radial = nearestRadial(radials, bearing);
      if (!radial) continue;
      const moment = moments.get(radial);
      if (!moment?.moment_data) continue;
      // Phase 18D radar fidelity: a map pixel is larger than a 250 m gate at
      // coarse zooms, so sampling a single nearest gate loses narrow echo. For
      // reflectivity the strongest measured gate inside the pixel footprint is
      // drawn instead — an existing gate value, never an interpolated one.
      const pixelFootprintKm = (360 / Math.pow(2, z)) * 111.32 / size;
      const gateSpan = Math.max(1, Math.round(pixelFootprintKm / gateSizeKm));
      const gate = Math.round((distanceKm - firstGateKm) / gateSizeKm);
      if (gate < 0 || gate >= moment.moment_data.length) continue;
      const values = samples.get(radial);
      if (!values) continue;
      // Footprint max applies to reflectivity only: taking a maximum of radial
      // velocities or phases would invent a value the radar never measured.
      const useFootprint = (product === 'sr_ref' || product === 'ref') && gateSpan > 1;
      const gateMax = useFootprint ? Math.min(moment.moment_data.length - 1, gate + gateSpan - 1) : gate;
      const value = useFootprint
        ? Math.max(...Array.from({ length: gateMax - gate + 1 }, (_, offset) => values![gate + offset]).filter((entry) => Number.isFinite(entry)))
        : values[gate];
      if (product === 'kdp') {
        const rho = radial.rho?.moment_data?.[gate];
        // Suppress noisy phase-gradient estimates where polarimetric echoes are
        // poorly correlated; KDP from clear-air/noise gates is not useful.
        if (rho == null || !Number.isFinite(rho) || rho < 0.8) continue;
      }
      const gateShearKt = product === 'gate' && Number.isFinite(values[gate + 1])
        ? Math.abs(values[gate + 1] - value) * 1.94384
        : Number.NaN;
      // Differential phase below 10° is clear air; showing it adds noise, not signal.
      if (product === 'phi' && (!Number.isFinite(value) || value < 10)) continue;
      const rawNyquist = (radial as { nyquist_velocity?: number }).nyquist_velocity;
      const nyquist = product === 'sr_vel'
        ? nyquistByRadial.get(radial) ?? Number.NaN
        : (typeof rawNyquist === 'number' && rawNyquist > 0 ? rawNyquist : Number.NaN);
      const color = customTable ? colorFromPalette(customTable, value)
        : product === 'cc' ? ccColor(value)
        : product === 'zdr' ? zdrColor(value)
        : product === 'sw' ? spectrumWidthColor(value)
        : product === 'gate' ? gateShearColor(gateShearKt)
        : product === 'sr_ref' || product === 'ref'
          ? (table.id === 'br' ? colorFromPalette(table, value) : reflectColor(value))
          : product === 'sr_vel'
            ? velocityColor(value, nyquist)
            : product === 'phi'
              ? phaseColor(value, table)
              : kdpColor(value);
      // Phase 18D clutter filter: skip drawing gates below the dBZ floor.
      const clutterFiltered = clutterFloorDbz && clutterFloorDbz > 0 && (product === 'sr_ref' || product === 'ref') && !(Number.isFinite(value) && value >= clutterFloorDbz);
      const offset = (py * size + px) * 4;
      if (clutterFiltered) continue;
      rgba[offset] = color[0]; rgba[offset + 1] = color[1]; rgba[offset + 2] = color[2]; rgba[offset + 3] = color[3];
    }
  }
  return rgba;
}

/**
 * Derive a map of the lowest valid CC sampled through the live volume.
 * Each map point samples the nearest radial/gate from every elevation cut,
 * correcting ground range to slant range with a 4/3-earth beam model.
 */
/** Phase 21B: min-CC sweeps depend only on the volume, so build them once. */
const MIN_CC_SWEEPS = new WeakMap<Level2Volume, Array<{ radials: Radial[]; }>>();
function minCcSweeps(frame: PolarTileFrame): Array<{ radials: Radial[] }> {
  const hit = MIN_CC_SWEEPS.get(frame.volume);
  if (hit) return hit;
  const sweeps = frame.volume.listElevations().map((elevation) => {
    const radials = (frame.volume.data[elevation] || [])
      .map((item) => item.record)
      .filter((radial): radial is Radial => Boolean(radial?.rho?.moment_data?.length && Number.isFinite(radial.azimuth)))
      .sort((a, b) => (a.azimuth || 0) - (b.azimuth || 0));
    return { radials };
  }).filter((sweep) => sweep.radials.length);
  if (!sweeps.length) throw new Error('CC is not present in the live Level II volume');
  MIN_CC_SWEEPS.set(frame.volume, sweeps);
  return sweeps;
}

function volumeMinimumCcTile(frame: PolarTileFrame, z: number, x: number, y: number, size: number, customPalette?: TilePalette | null): Uint8Array {
  const effectiveEarthRadiusKm = 6371.0088 * 4 / 3;
  const sweeps = minCcSweeps(frame);

  const extent = Math.pow(2, z);
  const rgba = new Uint8Array(size * size * 4);
  for (let py = 0; py < size; py++) {
    const tileY = y + (py + 0.5) / size;
    const lat = (180 / Math.PI) * Math.atan(Math.sinh(Math.PI * (1 - 2 * tileY / extent)));
    for (let px = 0; px < size; px++) {
      const tileX = x + (px + 0.5) / size;
      const lon = tileX / extent * 360 - 180;
      const { distanceKm, bearing } = destination(frame.site.lat, frame.site.lon, lat, lon);
      if (distanceKm > 460) continue;

      let minimum = Number.POSITIVE_INFINITY;
      for (const sweep of sweeps) {
        const radial = nearestRadial(sweep.radials, bearing);
        const moment = radial?.rho;
        const data = moment?.moment_data;
        if (!radial || !moment || !data?.length) continue;
        const elevationRad = ((radial.elevation_angle || 0) * Math.PI) / 180;
        const groundAngle = distanceKm / effectiveEarthRadiusKm;
        const denominator = Math.cos(elevationRad + groundAngle);
        if (denominator <= 0) continue;
        const slantRangeKm = effectiveEarthRadiusKm * Math.sin(groundAngle) / denominator;
        const gateSizeKm = moment.gate_size || 0.25;
        const firstGateKm = moment.first_gate || 2.125;
        const gate = Math.round((slantRangeKm - firstGateKm) / gateSizeKm);
        if (gate < 0 || gate >= data.length) continue;
        const value = data[gate];
        if (value != null && Number.isFinite(value) && value >= 0.2 && value <= 1.05) minimum = Math.min(minimum, value);
      }

      if (!Number.isFinite(minimum)) continue;
      const color = customPalette ? colorFromPalette(customPalette, minimum) : minCcColor(minimum);
      const offset = (py * size + px) * 4;
      rgba[offset] = color[0]; rgba[offset + 1] = color[1]; rgba[offset + 2] = color[2]; rgba[offset + 3] = color[3];
    }
  }
  return rgba;
}

function minCcColor(value: number): [number, number, number, number] {
  if (!Number.isFinite(value) || value < 0.2 || value > 1.05) return [0, 0, 0, 0];
  if (value < 0.5) return [150, 0, 180, 205];
  if (value < 0.65) return [40, 90, 210, 195];
  if (value < 0.8) return [0, 190, 220, 190];
  if (value < 0.9) return [0, 190, 0, 190];
  if (value < 0.95) return [220, 220, 0, 195];
  if (value < 0.97) return [255, 128, 0, 200];
  return [255, 255, 255, 210];
}

function spectrumWidthColor(value: number): [number, number, number, number] {
  if (!Number.isFinite(value) || value < 0 || value > 30) return [0, 0, 0, 0];
  if (value < 1) return [40, 90, 210, 150];
  if (value < 2) return [0, 190, 220, 170];
  if (value < 4) return [0, 200, 80, 180];
  if (value < 8) return [220, 220, 0, 190];
  if (value < 12) return [255, 140, 0, 195];
  if (value < 20) return [230, 30, 20, 200];
  return [190, 0, 200, 205];
}

function gateShearColor(value: number): [number, number, number, number] {
  if (!Number.isFinite(value) || value < 10) return [0, 0, 0, 0];
  if (value < 20) return [0, 190, 220, 170];
  if (value < 30) return [0, 200, 80, 185];
  if (value < 40) return [230, 220, 0, 195];
  if (value < 50) return [255, 130, 0, 205];
  if (value < 60) return [230, 20, 20, 210];
  return [190, 0, 200, 215];
}

function ccColor(value: number): [number, number, number, number] {
  if (!Number.isFinite(value) || value < 0.5 || value > 1.05) return [0, 0, 0, 0];
  if (value >= 0.99) return [255, 255, 255, 220];
  if (value >= 0.97) return [0, 255, 255, 210];
  if (value >= 0.95) return [0, 100, 255, 205];
  if (value >= 0.90) return [0, 190, 0, 200];
  if (value >= 0.85) return [255, 220, 0, 195];
  if (value >= 0.80) return [255, 128, 0, 190];
  return [220, 0, 0, 180];
}

function zdrColor(value: number): [number, number, number, number] {
  if (!Number.isFinite(value) || value < -8 || value > 8) return [0, 0, 0, 0];
  if (value < -1) return [130, 70, 200, 170];
  if (value < 0) return [40, 120, 255, 175];
  if (value < 0.5) return [0, 190, 220, 180];
  if (value < 1) return [0, 200, 0, 185];
  if (value < 2) return [180, 230, 0, 190];
  if (value < 3) return [255, 200, 0, 195];
  if (value < 4) return [255, 100, 0, 200];
  if (value < 5) return [230, 0, 0, 205];
  return [190, 0, 210, 210];
}

function kdpColor(value: number): [number, number, number, number] {
  if (!Number.isFinite(value) || value < -2 || value > 10) return [0, 0, 0, 0];
  if (value < -0.5) return [120, 0, 180, 180];
  if (value < 0) return [60, 80, 230, 180];
  if (value < 0.5) return [0, 180, 220, 180];
  if (value < 1) return [0, 200, 0, 185];
  if (value < 2) return [190, 230, 0, 190];
  if (value < 3) return [255, 200, 0, 195];
  if (value < 5) return [255, 100, 0, 200];
  return [220, 0, 0, 205];
}

export async function fetchLevel2Frame(siteId: string): Promise<PolarTileFrame> {
  const site = siteFor(siteId);
  if (!site) throw new Error(`Unknown NEXRAD site "${siteId}"`);
  return loadVolume(site);
}

/**
 * Phase 22 — a single honest answer to "is this product available for this
 * site right now?". Used by the failure banner so a 502 never becomes a blank
 * map with no explanation: the route returns the measured reason and the action
 * an operator can take.
 */
export type Level2Availability = {
  available: boolean;
  reason: string | null;
  action: string | null;
  scanTime: string | null;
};

export async function level2Availability(siteId: string, product: PolarMoment, tilt: number): Promise<Level2Availability> {
  const site = siteFor(siteId);
  if (!site) {
    return {
      available: false,
      reason: `DATA UNAVAILABLE — Unknown NEXRAD site "${siteId}".`,
      action: 'Choose a NEXRAD site from the radar selector.',
      scanTime: null,
    };
  }
  let frame: PolarTileFrame;
  try {
    frame = await loadVolume(site);
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    return {
      available: false,
      reason: `DATA UNAVAILABLE — ${site.id}: ${detail}`,
      action: 'The upstream Level II feed did not return a scan. Try again in a minute or choose another site.',
      scanTime: null,
    };
  }
  const radials = bestElevation(frame.volume, tilt, product);
  const hasMoment = radials.some((radial) => momentFor(radial, product)?.moment_data?.length);
  if (!hasMoment) {
    return {
      available: false,
      reason: `DATA UNAVAILABLE — ${product.toUpperCase()} is not present in the ${tilt}° scan for ${site.id}.`,
      action: 'Choose a product this radar measures (reflectivity, velocity, spectrum width, correlation) or a different site.',
      scanTime: frame.time,
    };
  }
  return { available: true, reason: null, action: null, scanTime: frame.time };
}

/** Summarize measured sweeps/moments in the current live Level II volume. */
export async function fetchLevel2VolumeSummary(siteId: string) {
  const frame = await fetchLevel2Frame(siteId);
  const sweeps = frame.volume.listElevations().map((elevationIndex, sweepIndex) => {
    const radials = (frame.volume.data[elevationIndex] || []).map((item) => item.record).filter((record): record is Radial => Boolean(record));
    const angles = radials.map((radial) => radial.elevation_angle).filter((angle): angle is number => Number.isFinite(angle));
    const elevation = angles.length ? angles.reduce((sum, angle) => sum + angle, 0) / angles.length : null;
    const moments = [
      ['REF', (radial: Radial) => Array.isArray(radial.reflect) ? { moment_data: radial.reflect } : radial.reflect],
      ['VEL', (radial: Radial) => radial.velocity],
      ['SW', (radial: Radial) => radial.spectrum],
      ['CC', (radial: Radial) => radial.rho],
      ['ZDR', (radial: Radial) => radial.zdr],
      ['PHI', (radial: Radial) => radial.phi],
    ].flatMap(([name, getMoment]) => {
      const present = radials.map((radial) => (getMoment as (radial: Radial) => Moment | undefined)(radial)).filter((moment): moment is Moment => Boolean(moment?.moment_data?.length));
      if (!present.length) return [];
      const gates = present.reduce((sum, moment) => sum + (moment.gate_count ?? moment.moment_data?.length ?? 0), 0);
      const gateSizesKm = present.map((moment) => moment.gate_size).filter((size): size is number => Number.isFinite(size));
      return [{ name: name as string, radials: present.length, gates, gateSizeKm: gateSizesKm.length ? gateSizesKm[0] : null }];
    });
    return { sweep: sweepIndex + 1, elevationDegrees: elevation === null ? null : Number(elevation.toFixed(2)), radialCount: radials.length, moments };
  });
  return { site: frame.site.id, siteName: frame.site.name, scanTime: frame.time, source: 'NOAA NEXRAD Level II on AWS', liveOnly: true, sweeps };
}
