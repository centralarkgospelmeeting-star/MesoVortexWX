/**
 * Worldwide webcam discovery adapters (spec §5 OpenWebcamDB, §6 Windy).
 *
 * Both providers are key-gated. Without a key the routes return an honest
 * 503 ("not configured") — the mPING pattern — never scraped data.
 *
 * Free-tier discipline:
 *  - OpenWebcamDB free plan: 25 requests/day, 1 key, attribution link
 *    required. This module hard-caps at 20 counted requests/day (margin
 *    below the limit) and caches bbox responses for 24 h through the shared
 *    camera proxy cache. Directory metadata confers no redistribution
 *    rights in the underlying streams — every feature carries the original
 *    operator/source link, and stream URLs are only used as published.
 *  - Windy Webcams free: image URLs are token-secured, ~10 min validity.
 *    Metadata may be cached, but image/player URLs are NEVER cached beyond
 *    9 minutes and are refetched on demand per popup open. Token expiry is
 *    respected, never circumvented. Attribution required on free tier.
 */

import { cachedProxyFetch } from '@/lib/cameras/proxy-cache';

export type DiscoveryFeature = {
  type: 'Feature';
  geometry: { type: 'Point'; coordinates: [number, number] };
  properties: {
    name: string;
    state: string;
    country: string | null;
    imageUrl: string | null;
    videoUrl: string | null;
    videoType: 'hls' | 'dash' | 'mp4' | 'mjpeg' | null;
    cameraType: 'Traffic' | 'Weather' | 'Tower' | 'Hazard' | 'Wildfire' | 'Coastal' | null;
    externalUrl: string | null;
    attribution: string;
    stillAvailable: boolean;
    lastUpdated: string | null;
    mediaClass: string;
    sourceId: string | null;
    sourceProvider: string;
  };
};

function num(v: unknown): number | null {
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

export function parseBbox(raw: string | null): { minLon: number; minLat: number; maxLon: number; maxLat: number } | null {
  if (!raw) return null;
  const parts = raw.split(',').map(Number);
  if (parts.length !== 4 || parts.some((n) => !Number.isFinite(n))) return null;
  const [minLon, minLat, maxLon, maxLat] = parts;
  if (Math.abs(minLon) > 180 || Math.abs(maxLon) > 180 || Math.abs(minLat) > 90 || Math.abs(maxLat) > 90) return null;
  if (minLon >= maxLon || minLat >= maxLat) return null;
  return { minLon, minLat, maxLon, maxLat };
}

/** Round a bbox to a 2° grid bucket so cache keys/budgets align geographically. */
export function bboxBucket(b: { minLon: number; minLat: number; maxLon: number; maxLat: number }): string {
  const r = (n: number) => Math.round(n * 2) / 2;
  return `${r(b.minLon)},${r(b.minLat)},${r(b.maxLon)},${r(b.maxLat)}`;
}

// ---------------------------------------------------------------------------
// OpenWebcamDB (free: 25 req/day, 1 key, attribution link required)
// ---------------------------------------------------------------------------
const OWDB_DAILY_BUDGET = 20; // hard cap below the documented 25/day free limit
let owdbDay = '';
let owdbUsed = 0;

export function owdbBudgetCheck(): { ok: boolean; used: number; limit: number } {
  const today = new Date().toISOString().slice(0, 10);
  if (today !== owdbDay) {
    owdbDay = today;
    owdbUsed = 0;
  }
  return { ok: owdbUsed < OWDB_DAILY_BUDGET, used: owdbUsed, limit: OWDB_DAILY_BUDGET };
}

export async function fetchOpenWebcamDb(bbox: string): Promise<{ features: DiscoveryFeature[]; counted: boolean }> {
  const key = process.env.OPENWEBCMDB_API_KEY || '';
  if (!key) throw new Error('OPENWEBCMDB_API_KEY is not configured');
  const budget = owdbBudgetCheck();
  if (!budget.ok) throw new Error(`OpenWebcamDB daily free-tier budget exhausted (${budget.used}/${budget.limit})`);

  // /webcams/map requires a bbox and omits stream_url by design; details
  // (with stream_url) are fetched per-camera only when a user opens one.
  const url = `https://openwebcamdb.com/api/v1/webcams/map?bbox=${encodeURIComponent(bbox)}&per_page=100`;
  const result = await cachedProxyFetch(url, {
    provider: 'OpenWebcamDB',
    ttlMs: 24 * 3600 * 1000,
    staleTtlMs: 24 * 3600 * 1000,
    timeoutMs: 20_000,
    headers: { Accept: 'application/json', Authorization: `Bearer ${key}` },
    responseType: 'text',
  });
  if (!result.ok) {
    throw new Error(result.rateLimited ? 'OpenWebcamDB rate limited (429)' : `OpenWebcamDB unavailable (${result.error || 'upstream error'})`);
  }
  if (result.cacheState === 'miss' || result.cacheState === 'revalidated') owdbUsed += 1;

  const data = JSON.parse(result.body as string);
  const rows: any[] = Array.isArray(data?.webcams) ? data.webcams : Array.isArray(data?.data) ? data.data : Array.isArray(data) ? data : [];
  const features: DiscoveryFeature[] = [];
  for (const w of rows) {
    const lat = num(w?.location?.latitude ?? w?.latitude ?? w?.lat);
    const lon = num(w?.location?.longitude ?? w?.longitude ?? w?.lon);
    if (lat === null || lon === null) continue;
    const slug = w?.slug ? String(w.slug) : null;
    features.push({
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [lon, lat] },
      properties: {
        name: String(w?.title || w?.name || slug || 'Webcam'),
        state: String(w?.location?.region || w?.state || ''),
        country: w?.country?.code ? String(w.country.code) : w?.country?.iso_code ? String(w.country.iso_code) : null,
        imageUrl: typeof w?.thumbnail_url === 'string' ? w.thumbnail_url : typeof w?.thumbnail === 'string' ? w.thumbnail : null,
        videoUrl: null, // list/map payloads exclude stream_url by design
        videoType: null,
        cameraType: null,
        externalUrl: slug ? `https://openwebcamdb.com/webcam/${slug}` : 'https://openwebcamdb.com/',
        attribution: 'Powered by OpenWebcamDB.com — stream © its original operator',
        stillAvailable: true,
        lastUpdated: typeof w?.updated_at === 'string' ? w.updated_at : null,
        // Thumbnail is a provider preview still, refresh cadence unverified.
        mediaClass: 'UNKNOWN',
        sourceId: slug,
        sourceProvider: 'OpenWebcamDB',
      },
    });
  }
  return { features, counted: result.cacheState === 'miss' || result.cacheState === 'revalidated' };
}

// ---------------------------------------------------------------------------
// Windy Webcams v3 (free key; image tokens expire ~10 min)
// ---------------------------------------------------------------------------
export type WindyPreview = {
  previewUrl: string;
  playerUrl: string | null;
  expiresAt: string; // ISO — callers must refetch after this, never extend tokens
};

async function windyGet(path: string): Promise<any> {
  const key = process.env.WINDY_WEBCAMS_API_KEY || '';
  if (!key) throw new Error('WINDY_WEBCAMS_API_KEY is not configured');
  // No caching of token-bearing payloads beyond 60s at this layer; previews
  // are refetched on demand by the image route.
  const result = await cachedProxyFetch(`https://api.windy.com/webcams/api/v3${path}`, {
    provider: 'Windy Webcams',
    ttlMs: 60_000,
    staleTtlMs: 5 * 60_000,
    timeoutMs: 20_000,
    headers: { Accept: 'application/json', 'X-WINDY-API-KEY': key },
    responseType: 'text',
  });
  if (!result.ok) {
    throw new Error(result.rateLimited ? 'Windy Webcams rate limited (429)' : `Windy Webcams unavailable (${result.error || 'upstream error'})`);
  }
  return JSON.parse(result.body as string);
}

export async function fetchWindyWebcams(bbox: { minLon: number; minLat: number; maxLon: number; maxLat: number }): Promise<DiscoveryFeature[]> {
  // Windy bbox order: north,east,south,west
  const windyBbox = `${bbox.maxLat},${bbox.maxLon},${bbox.minLat},${bbox.minLon}`;
  const data = await windyGet(`/webcams?bbox=${encodeURIComponent(windyBbox)}&limit=50&include=images,location,urls,player,categories`);
  const rows: any[] = Array.isArray(data?.result?.webcams) ? data.result.webcams : [];
  const features: DiscoveryFeature[] = [];
  for (const w of rows) {
    const lat = num(w?.location?.latitude);
    const lon = num(w?.location?.longitude);
    if (lat === null || lon === null) continue;
    features.push({
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [lon, lat] },
      properties: {
        name: String(w?.title || `Windy webcam ${w?.webcamId ?? ''}`),
        state: String(w?.location?.region || ''),
        country: w?.location?.countryCode ? String(w.location.countryCode) : null,
        // Preview token expires in ~10 min: marked UNKNOWN here; the popup
        // refetches via /api/cameras/discovery/windy/image on open.
        imageUrl: null,
        videoUrl: null,
        videoType: null,
        cameraType: null,
        externalUrl: w?.urls?.detail ? String(w.urls.detail) : 'https://www.windy.com/webcams',
        attribution: 'Windy Webcams API — imagery © its original operator',
        stillAvailable: true,
        lastUpdated: typeof w?.lastUpdatedOn === 'string' ? w.lastUpdatedOn : null,
        mediaClass: 'UNKNOWN',
        sourceId: w?.webcamId != null ? String(w.webcamId) : null,
        sourceProvider: 'Windy Webcams',
      },
    });
  }
  return features;
}

export async function fetchWindyPreview(webcamId: string): Promise<WindyPreview> {
  const data = await windyGet(`/webcams/${encodeURIComponent(webcamId)}?include=images,player,urls`);
  const w = data?.result || data;
  const preview = w?.images?.current?.preview || w?.images?.current?.icon || null;
  if (!preview) throw new Error('Windy returned no preview image for this webcam');
  return {
    previewUrl: String(preview),
    playerUrl: typeof w?.player?.embed === 'string' ? w.player.embed : typeof w?.urls?.player === 'string' ? w.urls.player : null,
    // Free-tier tokens last ~10 min; expire our reference at 9 min.
    expiresAt: new Date(Date.now() + 9 * 60 * 1000).toISOString(),
  };
}
