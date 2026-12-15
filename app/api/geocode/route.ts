import { NextResponse } from 'next/server';

/**
 * Phase 34: keyless US geocoding fallback for the location search.
 *
 * Without a Mapbox token the search box could only match radar sites, so ZIP
 * codes, cities, counties and airport codes silently returned nothing. This
 * route proxies OpenStreetMap Nominatim (no API key) with a proper User-Agent,
 * a short in-memory TTL cache and request deduplication so a typed query does
 * not hammer the public service. Radar-site matching stays client-side; this
 * only supplies the place results Mapbox would have supplied.
 */

type GeoResult = {
  label: string;
  type: string;
  lat: number;
  lon: number;
};

type CacheEntry = { at: number; results: GeoResult[] };

const TTL_MS = 60 * 60 * 1000;
const MAX_ENTRIES = 250;
/** Nominatim asks for <= 1 request/second per client; dedup + cache handle the rest. */
const MIN_INTERVAL_MS = 1100;

const cache = new Map<string, CacheEntry>();
const inflight = new Map<string, Promise<GeoResult[]>>();
let lastUpstreamAt = 0;

function classify(kind: string): string | null {
  if (!kind) return null;
  if (kind === 'postcode') return 'ZIP/Postal';
  if (kind === 'aerodrome' || kind === 'airport' || kind === 'aeroway' || kind === 'terminal' || kind === 'poi') return 'Airport/POI';
  if (kind === 'county' || kind === 'state_district' || kind === 'district') return 'County/Locality';
  if (kind === 'state' || kind === 'region') return 'State/Region';
  if (kind === 'city' || kind === 'town' || kind === 'village' || kind === 'hamlet' || kind === 'locality' || kind === 'suburb' || kind === 'neighbourhood') return 'City/Place';
  return null;
}

function typeLabel(result: any): string {
  const addressType = String(result?.addresstype ?? '').toLowerCase();
  const rawType = String(result?.type ?? '').toLowerCase();
  // addresstype is the most specific (city/county/aeroway); fall back to the
  // raw OSM type when it is a container category like "aeroway".
  return classify(addressType) ?? classify(rawType) ?? 'City/Place';
}

function shorten(displayName: string): string {
  const parts = String(displayName || '').split(',').map((p) => p.trim()).filter(Boolean);
  return parts.slice(0, 4).join(', ');
}

function prune() {
  if (cache.size <= MAX_ENTRIES) return;
  const oldest = Array.from(cache.entries()).sort((a, b) => a[1].at - b[1].at).slice(0, cache.size - MAX_ENTRIES);
  for (const [key] of oldest) cache.delete(key);
}

async function fetchUpstream(query: string): Promise<GeoResult[]> {
  const wait = Math.max(0, MIN_INTERVAL_MS - (Date.now() - lastUpstreamAt));
  if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
  lastUpstreamAt = Date.now();

  const url = new URL('https://nominatim.openstreetmap.org/search');
  url.searchParams.set('format', 'jsonv2');
  url.searchParams.set('q', query);
  url.searchParams.set('countrycodes', 'us');
  url.searchParams.set('addressdetails', '1');
  url.searchParams.set('limit', '6');

  const response = await fetch(url, {
    headers: {
      // Nominatim's usage policy requires an identifying User-Agent.
      'User-Agent': 'MesoVortexWX/1.0 (weather workstation; contact: mesovortexwx@users.noreply.github.com)',
      Accept: 'application/json',
    },
    signal: AbortSignal.timeout(8000),
    cache: 'no-store',
  });
  if (!response.ok) throw new Error(`geocoder ${response.status}`);
  const body = await response.json();
  if (!Array.isArray(body)) return [];

  const results: GeoResult[] = [];
  for (const item of body) {
    const lat = Number(item?.lat);
    const lon = Number(item?.lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
    results.push({
      label: shorten(item?.display_name) || query,
      type: typeLabel(item),
      lat,
      lon,
    });
    if (results.length >= 6) break;
  }
  return results;
}

function lookup(query: string): Promise<GeoResult[]> {
  const key = query.toLowerCase();
  const cached = cache.get(key);
  if (cached && Date.now() - cached.at < TTL_MS) return Promise.resolve(cached.results);
  const pending = inflight.get(key);
  if (pending) return pending;

  const task = fetchUpstream(query)
    .then((results) => {
      cache.set(key, { at: Date.now(), results });
      prune();
      return results;
    })
    .finally(() => { inflight.delete(key); });
  inflight.set(key, task);
  return task;
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const query = (searchParams.get('q') || '').trim().slice(0, 120);
  if (query.length < 2) {
    return NextResponse.json({ results: [], degraded: false }, { headers: { 'Cache-Control': 'no-store' } });
  }

  try {
    const results = await lookup(query);
    return NextResponse.json(
      { results, degraded: false },
      { headers: { 'Cache-Control': 'public, max-age=300' } },
    );
  } catch {
    // Never hard-fail search: return the stale copy if we have one, else an
    // empty set. The client still shows matching radar sites.
    const stale = cache.get(query.toLowerCase());
    return NextResponse.json(
      { results: stale?.results ?? [], degraded: true },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  }
}
