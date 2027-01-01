/**
 * FAA WeatherCams client (weathercams.faa.gov).
 *
 * The FAA web app is a SPA over a same-origin JSON API:
 *   GET /api/sites       — every camera site with directional cameras
 *   GET /api/panoramas   — the 17 sites with 360° panorama imagery
 *   GET /api/cameras/{cameraId}/images/last/{n} — newest-first still metadata
 *
 * The API rejects non-browser requests (401 to bare curl), so server-side
 * calls carry browser-like headers (UA/Referer/Origin). No credentials,
 * cookies, or tokens are involved or stored. Responses flow through the
 * shared camera proxy cache (TTL + stale-while-revalidate + 429 backoff).
 *
 * FAA imagery is periodically refreshed stills — never continuous video.
 * Callers must classify accordingly (REFRESHING_SNAPSHOT / LIVE_PANORAMA /
 * OFFLINE) and preserve per-image timestamps.
 */

import { cachedProxyFetch } from '@/lib/cameras/proxy-cache';

export const FAA_BASE = 'https://weathercams.faa.gov';
export const FAA_IMAGE_HOST = 'images.wcams-static.faa.gov';

const FAA_HEADERS: Record<string, string> = {
  Accept: 'application/json',
  Origin: FAA_BASE,
  Referer: `${FAA_BASE}/`,
  'User-Agent':
    'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36',
};

export type FaaCamera = {
  cameraId: number;
  cameraName: string;
  cameraDirection: string;
  cameraBearing: number | null;
  cameraLastSuccess: string | null;
  cameraInMaintenance: boolean;
  cameraOutOfOrder: boolean;
  latitude: number | null;
  longitude: number | null;
};

export type FaaSite = {
  siteId: number;
  siteName: string;
  siteIdentifier: string | null;
  icao: string | null;
  latitude: number | null;
  longitude: number | null;
  elevation: number | null;
  country: string | null;
  state: string | null;
  siteActive: boolean;
  siteInMaintenance: boolean;
  thirdParty: boolean;
  operatedBy: string | null;
  attribution: string | null;
  cameras: FaaCamera[];
};

export type FaaPanorama = {
  panoramaSiteId: number;
  siteId: number;
  siteActive: boolean;
  siteInMaintenance: boolean;
  panoramaLastSuccess: string | null;
  latitude: number | null;
  longitude: number | null;
  thumbnailUri: string | null;
};

function numOrNull(v: unknown): number | null {
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

async function fetchFaaJson(path: string, provider: string): Promise<any> {
  const result = await cachedProxyFetch(`${FAA_BASE}${path}`, {
    provider,
    ttlMs: 5 * 60_000,
    staleTtlMs: 20 * 60_000,
    timeoutMs: 20_000,
    headers: FAA_HEADERS,
    responseType: 'text',
  });
  if (!result.ok) {
    throw new Error(
      result.rateLimited
        ? 'FAA WeatherCams rate limited (429)'
        : `FAA WeatherCams unavailable (${result.error || 'upstream error'})`,
    );
  }
  try {
    return JSON.parse(result.body as string);
  } catch {
    throw new Error('FAA WeatherCams returned invalid JSON');
  }
}

export async function fetchFaaSites(): Promise<FaaSite[]> {
  const data = await fetchFaaJson('/api/sites', 'FAA WeatherCams');
  if (!data?.success || !Array.isArray(data.payload)) {
    throw new Error('FAA WeatherCams sites payload malformed');
  }
  return data.payload.map((s: any) => ({
    siteId: Number(s.siteId),
    siteName: String(s.siteName || ''),
    siteIdentifier: s.siteIdentifier ?? null,
    icao: s.icao ?? null,
    latitude: numOrNull(s.latitude),
    longitude: numOrNull(s.longitude),
    elevation: numOrNull(s.elevation),
    country: s.country ?? null,
    state: s.state ?? null,
    siteActive: s.siteActive === true,
    siteInMaintenance: s.siteInMaintenance === true,
    thirdParty: s.thirdParty === true,
    operatedBy: s.operatedBy ?? null,
    attribution: s.attribution ?? null,
    cameras: (Array.isArray(s.cameras) ? s.cameras : []).map((c: any) => ({
      cameraId: Number(c.cameraId),
      cameraName: String(c.cameraName || ''),
      cameraDirection: String(c.cameraDirection || ''),
      cameraBearing: numOrNull(c.cameraBearing),
      cameraLastSuccess: typeof c.cameraLastSuccess === 'string' ? c.cameraLastSuccess : null,
      cameraInMaintenance: c.cameraInMaintenance === true,
      cameraOutOfOrder: c.cameraOutOfOrder === true,
      latitude: numOrNull(c.latitude),
      longitude: numOrNull(c.longitude),
    })),
  }));
}

export async function fetchFaaPanoramas(): Promise<FaaPanorama[]> {
  const data = await fetchFaaJson('/api/panoramas', 'FAA WeatherCams');
  if (!data?.success || !Array.isArray(data.payload)) return [];
  return data.payload.map((p: any) => ({
    panoramaSiteId: Number(p.panoramaSiteId),
    siteId: Number(p.siteId),
    siteActive: p.siteActive === true,
    siteInMaintenance: p.siteInMaintenance === true,
    panoramaLastSuccess: typeof p.panoramaLastSuccess === 'string' ? p.panoramaLastSuccess : null,
    latitude: numOrNull(p.latitude),
    longitude: numOrNull(p.longitude),
    thumbnailUri: p.clearDayImage?.imageUris?.thumbnail ?? null,
  }));
}

export type FaaLatestImage = {
  imageUri: string;
  imageDatetime: string | null;
};

/** Newest still for one directional camera. Null when FAA has none on record. */
export async function fetchFaaLatestImage(cameraId: number): Promise<FaaLatestImage | null> {
  const data = await fetchFaaJson(`/api/cameras/${cameraId}/images/last/1`, 'FAA WeatherCams images');
  const first = Array.isArray(data?.payload) ? data.payload[0] : null;
  if (!first?.imageUri || typeof first.imageUri !== 'string') return null;
  return {
    imageUri: first.imageUri,
    imageDatetime: typeof first.imageDatetime === 'string' ? first.imageDatetime : null,
  };
}

/** Official FAA camera-site page (map detail view) for external/panorama links. */
export function faaSiteDetailUrl(site: Pick<FaaSite, 'latitude' | 'longitude' | 'siteId'>): string | null {
  if (site.latitude === null || site.longitude === null || !Number.isFinite(site.siteId)) return null;
  const dLat = 1.2;
  const dLon = 1.6;
  const bounds = `${site.longitude - dLon},${site.latitude - dLat},${site.longitude + dLon},${site.latitude + dLat}`;
  return `${FAA_BASE}/map/${bounds}/cameraSite/${site.siteId}/details/notams`;
}
