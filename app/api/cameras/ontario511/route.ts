import { NextResponse } from 'next/server';
import { cachedProxyFetch } from '@/lib/cameras/proxy-cache';

export const dynamic = 'force-dynamic';

/**
 * Ontario 511 cameras (§10) — developer-key gated.
 *
 * Official endpoint: GET https://511on.ca/api/v2/get/cameras?key=<DEV_KEY>
 * (format=json default). Without ONTARIO511_API_KEY in the server env this
 * returns an honest 503 — no scraping, no keyless guessing.
 *
 * The payload normalizer is deliberately defensive (field-name variants)
 * because the live shape could not be verified without a key during the
 * 2026-12-31 audit; if nothing parses, the route says so (502) instead of
 * emitting invented cameras. Media is classified REFRESHING_SNAPSHOT when
 * a still URL is present (Ontario 511 stills refresh periodically), else
 * UNKNOWN with the official viewer link.
 */
export async function GET() {
  const key = process.env.ONTARIO511_API_KEY || '';
  if (!key) {
    return NextResponse.json(
      {
        available: false,
        reason: 'Ontario 511 developer key not configured (set ONTARIO511_API_KEY server-side).',
        docs: 'https://511on.ca/developers/help/',
      },
      { status: 503, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  const url = `https://511on.ca/api/v2/get/cameras?key=${encodeURIComponent(key)}&format=json`;
  const result = await cachedProxyFetch(url, {
    provider: 'Ontario 511',
    ttlMs: 2 * 60_000,
    staleTtlMs: 10 * 60_000,
    timeoutMs: 20_000,
    headers: { Accept: 'application/json' },
    responseType: 'text',
  });
  if (!result.ok) {
    return NextResponse.json(
      { available: false, reason: result.rateLimited ? 'Ontario 511 rate limited' : 'Ontario 511 unavailable' },
      { status: 502, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  let rows: any[] = [];
  try {
    const data = JSON.parse(result.body as string);
    rows = Array.isArray(data) ? data : Array.isArray(data?.cameras) ? data.cameras : Array.isArray(data?.Camera) ? data.Camera : [];
  } catch {
    return NextResponse.json({ available: false, reason: 'Ontario 511 returned invalid JSON' }, { status: 502 });
  }

  const num = (v: unknown) => {
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  };
  const features: any[] = [];
  for (const c of rows) {
    const lat = num(c.latitude ?? c.lat ?? c.Latitude ?? c.Lat);
    const lon = num(c.longitude ?? c.lon ?? c.lng ?? c.Longitude ?? c.Long);
    if (lat === null || lon === null) continue;
    const image = c.imageUrl || c.image_url || c.ImageUrl || c.url || c.Url || null;
    features.push({
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [lon, lat] },
      properties: {
        name: String(c.name || c.Name || c.title || c.Title || 'Ontario 511 camera'),
        state: 'ON',
        country: 'CA',
        route: c.roadway || c.Roadway || c.route || null,
        direction: c.direction || c.Direction || null,
        status: 'online',
        imageUrl: typeof image === 'string' && image.startsWith('http') ? image : null,
        videoUrl: null,
        videoType: null,
        cameraType: 'Traffic',
        externalUrl: 'https://511on.ca/',
        attribution: 'Ontario 511 (MTO) — imagery © its operator',
        stillAvailable: typeof image === 'string' && image.startsWith('http'),
        lastUpdated: c.lastUpdated || c.LastUpdated || null,
        mediaClass: typeof image === 'string' && image.startsWith('http') ? 'REFRESHING_SNAPSHOT' : 'UNKNOWN',
        sourceId: c.id != null ? String(c.id) : c.Id != null ? String(c.Id) : null,
        sourceProvider: 'Ontario 511',
      },
    });
  }

  if (!features.length) {
    return NextResponse.json(
      { available: false, reason: 'Ontario 511 payload contained no parseable cameras (shape unverified — key supplied but schema mismatch)' },
      { status: 502, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  return NextResponse.json(
    {
      type: 'FeatureCollection',
      features,
      meta: { count: features.length, attribution: 'Ontario 511 (MTO)', fetchedAt: new Date().toISOString() },
    },
    { headers: { 'Cache-Control': 'public, max-age=120, stale-while-revalidate=300' } },
  );
}
