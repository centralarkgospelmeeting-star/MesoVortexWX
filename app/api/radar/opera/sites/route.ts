import { NextResponse } from 'next/server';
import { cachedProxyFetch } from '@/lib/cameras/proxy-cache';

export const dynamic = 'force-dynamic';

/**
 * OPERA (EUMETNET) radar-site discovery (§3, sites-first step).
 *
 * GET https://api.meteogate.eu/eu-eumetnet-weather-radar/collections/
 *     observations/locations
 * is anonymously reachable (verified 2026-12-31) and returns every OPERA
 * radar location with WIGOS id, parameters (DBZH/VRADH/...), and an ODIM
 * timeseries link. This route normalizes that to a small GeoJSON the app can
 * cache (24 h) — site discovery only.
 *
 * Imagery is deliberately NOT claimed here: the EDR `area` query returns
 * CoverageJSON PointSeries (not a gridded composite), and rendering either
 * that or per-radar ODIM HDF5 volumes requires renderer work that must be
 * verified separately (see docs/RADAR-EXPANSION.md). No vector/scan data is
 * presented as a composite.
 */
export async function GET() {
  const result = await cachedProxyFetch(
    'https://api.meteogate.eu/eu-eumetnet-weather-radar/collections/observations/locations?limit=1000',
    {
      provider: 'OPERA EUMETNET',
      ttlMs: 24 * 3600 * 1000,
      staleTtlMs: 24 * 3600 * 1000,
      timeoutMs: 30_000,
      headers: { Accept: 'application/geo+json', 'User-Agent': 'MesoVortexWX/2.0' },
      responseType: 'text',
    },
  );
  if (!result.ok) {
    return NextResponse.json(
      { available: false, reason: 'DATA UNAVAILABLE - OPERA locations feed unavailable' },
      { status: 502, headers: { 'Cache-Control': 'no-store' } },
    );
  }
  let data: any;
  try {
    data = JSON.parse(result.body as string);
  } catch {
    return NextResponse.json({ available: false, reason: 'DATA UNAVAILABLE - OPERA locations payload invalid' }, { status: 502 });
  }
  const features = (Array.isArray(data?.features) ? data.features : []).flatMap((f: any) => {
    const coords = f?.geometry?.coordinates;
    if (!Array.isArray(coords) || coords.length < 2) return [];
    const lon = Number(coords[0]);
    const lat = Number(coords[1]);
    if (!Number.isFinite(lon) || !Number.isFinite(lat)) return [];
    return [{
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [lon, lat] },
      properties: {
        name: String(f?.properties?.name || f?.id || 'OPERA radar'),
        wigosId: f?.id ? String(f.id) : null,
        parameters: Array.isArray(f?.properties?.['parameter-name']) ? f.properties['parameter-name'] : [],
        detailUrl: String(f?.properties?.detail || '') || null,
        provider: 'OPERA (EUMETNET)',
      },
    }];
  });
  return NextResponse.json(
    {
      type: 'FeatureCollection',
      features,
      meta: {
        count: features.length,
        attribution: 'OPERA / EUMETNET via MeteoGate (CC BY 4.0 product license)',
        fetchedAt: new Date().toISOString(),
        note: 'Site discovery only — no radar imagery is served by this route.',
      },
    },
    { headers: { 'Cache-Control': 'public, max-age=3600, stale-while-revalidate=86400' } },
  );
}
