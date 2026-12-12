/**
 * IEM RIDGE single-site scan-time resolution.
 *
 * The live `ridge::SITE-PRODUCT-0` tile URL always points at "latest" and has
 * no Last-Modified/ETag header, so it cannot prove that a new scan arrived.
 * IEM publishes the verified volume-scan index here:
 * https://mesonet.agron.iastate.edu/GIS/ridge.phtml
 */

const IEM_RADAR_LIST_URL = 'https://mesonet.agron.iastate.edu/json/radar.py';

/**
 * Phase 21B: the scan index was re-fetched on every frames request with no
 * caching. Measured on the production build, fresh server process:
 *   frames?site=KGRK&product=ref   #1  11.34 s   #2  0.27 s   #3  0.25 s
 * so the cost is upstream latency, not parsing. A 90 s TTL keeps the reply
 * honest (a scan list is minutes old anyway) while removing the wait from the
 * operator's path. Failures are not cached.
 */
const IEM_SCAN_TTL_MS = 90_000;
const IEM_LATEST_CACHE = new Map<string, { at: number; promise: Promise<IemLatestScan | null> }>();
const IEM_LIST_CACHE = new Map<string, { at: number; promise: Promise<IemLatestScan[] | null> }>();

function cachedLatestIemScan(options: { radar: string; product: string; now?: Date; windowMinutes?: number }) {
  const key = `${options.radar}|${options.product}`;
  const hit = IEM_LATEST_CACHE.get(key);
  if (hit && Date.now() - hit.at < IEM_SCAN_TTL_MS) return hit.promise;
  if (hit) IEM_LATEST_CACHE.delete(key);
  // Phase 29A correctness: call the internal impl with an explicit `now`.
  // Previously this re-entered the exported wrapper without `now`, recursing
  // until RangeError (HTTP 500 on every legacy REF/VEL frames request).
  const promise = fetchLatestIemScanNow({ ...options, now: options.now ?? new Date() });
  IEM_LATEST_CACHE.set(key, { at: Date.now(), promise });
  // A null result (IEM unreachable / 404) must be retried, not remembered.
  void promise.then((value) => { if (value === null) IEM_LATEST_CACHE.delete(key); }).catch(() => { IEM_LATEST_CACHE.delete(key); });
  return promise;
}

export type IemLatestScan = {
  /** ISO-8601 UTC timestamp exactly as published by IEM. */
  scanTime: string;
  /** Compact YYYYMMDDHHMM token used by the IEM tile service. */
  tileStamp: string;
};

function isoMinute(date: Date): string {
  return `${date.toISOString().slice(0, 16)}Z`;
}

export function iemScanTimeToTileStamp(scanTime: string): string | null {
  const digits = String(scanTime || '').replace(/\D/g, '').slice(0, 12);
  return /^\d{12}$/.test(digits) ? digits : null;
}

/**
 * The verified IEM volume-scan index, as a time-ordered list.
 *
 * `operation=list` publishes every volume scan IEM has for a radar/product
 * inside the requested window. These are real, published scan times — the only
 * verified source this app has for radar archive playback. Nothing here
 * interpolates, synthesizes, or spreads a timestamp.
 */
export async function fetchIemScanList(options: {
  radar: string;
  product: string;
  now?: Date;
  windowMinutes?: number;
}): Promise<IemLatestScan[]> {
  if (!options.now) {
    const key = `${options.radar}|${options.product}`;
    const hit = IEM_LIST_CACHE.get(key);
    if (hit && Date.now() - hit.at < IEM_SCAN_TTL_MS) return hit.promise.then((value) => value ?? []);
    if (hit) IEM_LIST_CACHE.delete(key);
    // Phase 29A: internal impl with explicit now (was self-recursion -> 500).
    const promise = fetchIemScanListNow({ ...options, now: new Date() }).then((value) => (value.length ? value : null));
    IEM_LIST_CACHE.set(key, { at: Date.now(), promise });
    void promise.then((value) => { if (value === null) IEM_LIST_CACHE.delete(key); }).catch(() => { IEM_LIST_CACHE.delete(key); });
    return promise.then((value) => value ?? []);
  }
  return fetchIemScanListNow({ ...options, now: options.now });
}

async function fetchIemScanListNow(options: {
  radar: string;
  product: string;
  now: Date;
  windowMinutes?: number;
}): Promise<IemLatestScan[]> {
  const now = options.now;
  const windowMinutes = options.windowMinutes ?? 75;
  const start = isoMinute(new Date(now.getTime() - windowMinutes * 60_000));
  const end = isoMinute(new Date(now.getTime() + 5 * 60_000));
  const url = new URL(IEM_RADAR_LIST_URL);
  url.searchParams.set('operation', 'list');
  url.searchParams.set('radar', options.radar);
  url.searchParams.set('product', options.product);
  url.searchParams.set('start', start);
  url.searchParams.set('end', end);

  try {
    const response = await fetch(url.toString(), {
      cache: 'no-store',
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(6000),
    });
    if (!response.ok) return [];
    const payload: unknown = await response.json();
    const scans = (payload as { scans?: unknown })?.scans;
    if (!Array.isArray(scans)) return [];
    const stamps = scans
      .map((entry) => String((entry as { ts?: unknown })?.ts || ''))
      .filter((ts) => /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}Z$/.test(ts))
      .map((ts) => ({ scanTime: ts, tileStamp: iemScanTimeToTileStamp(ts) }))
      .filter((entry): entry is IemLatestScan => entry.tileStamp !== null)
      .sort((a, b) => (a.scanTime < b.scanTime ? -1 : 1));
    // Deduplicate identical stamps (IEM occasionally lists one scan twice).
    const unique: IemLatestScan[] = [];
    for (const entry of stamps) {
      if (unique.length && unique[unique.length - 1].tileStamp === entry.tileStamp) continue;
      unique.push(entry);
    }
    return unique;
  } catch {
    return [];
  }
}

export async function fetchLatestIemScan(options: {
  radar: string;
  product: string;
  now?: Date;
  windowMinutes?: number;
}): Promise<IemLatestScan | null> {
  if (!options.now) return cachedLatestIemScan(options);
  return fetchLatestIemScanNow({ ...options, now: options.now });
}

async function fetchLatestIemScanNow(options: {
  radar: string;
  product: string;
  now: Date;
  windowMinutes?: number;
}): Promise<IemLatestScan | null> {
  const now = options.now;
  const windowMinutes = options.windowMinutes ?? 75;
  const start = isoMinute(new Date(now.getTime() - windowMinutes * 60_000));
  const end = isoMinute(new Date(now.getTime() + 5 * 60_000));
  const url = new URL(IEM_RADAR_LIST_URL);
  url.searchParams.set('operation', 'list');
  url.searchParams.set('radar', options.radar);
  url.searchParams.set('product', options.product);
  url.searchParams.set('start', start);
  url.searchParams.set('end', end);

  try {
    const response = await fetch(url.toString(), {
      cache: 'no-store',
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(6000),
    });
    if (!response.ok) return null;
    const payload: unknown = await response.json();
    const scans = (payload as { scans?: unknown })?.scans;
    if (!Array.isArray(scans)) return null;
    const times = scans
      .map((entry) => String((entry as { ts?: unknown })?.ts || ''))
      .filter((ts) => /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}Z$/.test(ts))
      .sort();
    const latest = times[times.length - 1];
    if (!latest) return null;
    const tileStamp = iemScanTimeToTileStamp(latest);
    if (!tileStamp) return null;
    return { scanTime: latest, tileStamp };
  } catch {
    return null;
  }
}
