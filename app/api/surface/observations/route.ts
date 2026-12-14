/**
 * Phase: Spring Readiness — Unified Observations.
 *
 * GET /api/surface/observations?lat=…&lon=…&radiusKm=…
 *
 * Fans out internally to every verified surface observation network
 * (AWOS/METAR, Mesonet, PWS, Buoy, Marine), deduplicates stations, and
 * returns a single merged observation collection with an honest network
 * availability section. No observations are invented: unavailable
 * networks remain unavailable.
 */
import { NextResponse } from 'next/server';
import { fetchAwosObservations } from '../../../../lib/surface/awos-feed';
import { getIemResponse } from '../../../../lib/surface/iem-response';
import { getPwsResponse } from '../../../../lib/surface/pws-response';
import { getNdbcResponse } from '../../../../lib/surface/ndbc-response';

export const dynamic = 'force-dynamic';

type NetworkResult = {
  ok: boolean;
  features: any[];
  sourceType: string;
  error?: string;
};

function finite(v: unknown): number | null {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v === 'string' && v.trim()) {
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

/** Convert lat/lon/radiusKm to a lat/lon bbox (approx. spherical earth). */
function bboxFromRadius(lat: number, lon: number, radiusKm: number) {
  const latSpan = radiusKm / 111.0;
  const lonSpan = radiusKm / (111.0 * Math.cos((lat * Math.PI) / 180) || 1);
  return {
    lat0: Math.max(-90, lat - latSpan),
    lat1: Math.min(90, lat + latSpan),
    lon0: Math.max(-180, lon - lonSpan),
    lon1: Math.min(180, lon + lonSpan),
  };
}

function toBboxString(bbox: { lat0: number; lon0: number; lat1: number; lon1: number }): string {
  return [bbox.lat0, bbox.lon0, bbox.lat1, bbox.lon1].map((n) => Number(n.toFixed(3))).join(',');
}

/** Map a raw feature from any network to the canonical observations schema. */
function canonicalFeature(feature: any, network: string): any | null {
  const p = feature?.properties || feature;
  const stationId = String(p.stationId || feature?.id || '').trim();
  const lat = finite(p.lat ?? feature?.geometry?.coordinates?.[1]);
  const lon = finite(p.lon ?? feature?.geometry?.coordinates?.[0]);
  if (!stationId || lat === null || lon === null) return null;

  const tempC = finite(p.tempC ?? p.temp_c ?? p.temp);
  const dewpointC = finite(p.dewpointC ?? p.dewpoint_c ?? p.dewpoint);
  const windSpeedKt = finite(p.windSpeedKt ?? p.wspd ?? p.wind_speed_kt);
  const windDirRaw = p.windDirDeg ?? p.wdir ?? p.wind_dir;
  const windGustKt = finite(p.windGustKt ?? p.gustKt ?? p.gust);
  const pressure =
    finite(p.altimeterInHg ?? p.altim_inhg ?? p.altimeter) ??
    finite(p.slp ?? p.seaLevelPressureHpa ?? p.pressure);
  const obsTime = p.obsTime ?? p.valid ?? p.observedAt ?? null;

  return {
    type: 'Feature',
    id: stationId,
    geometry: { type: 'Point', coordinates: [lon, lat] },
    properties: {
      stationId,
      stationName: p.stationName ?? p.siteName ?? p.name ?? null,
      source: network,
      sourceLabel: p.sourceLabel ?? null,
      lat,
      lon,
      temperatureC: tempC,
      dewpointC: tempC !== null && dewpointC !== null ? dewpointC : null,
      windSpeedKt,
      windDirectionDeg: typeof windDirRaw === 'string' ? windDirRaw : finite(windDirRaw),
      windGustKt,
      pressure: pressure !== null && pressure > 0 ? pressure : null,
      observationTime: obsTime || null,
    },
  };
}

/** Call a sub-route handler and extract its JSON body, treating errors as unavailable. */
async function fetchNetwork(
  fn: () => Promise<NextResponse>
): Promise<NetworkResult> {
  try {
    const res = await fn();
    const body = (await res.json()) as any;
    return {
      ok: res.ok,
      features: Array.isArray(body?.features) ? body.features : [],
      sourceType: body?._meta?.sourceType || 'unknown',
      error: res.ok ? undefined : String(body?.error || 'request failed'),
    };
  } catch (e: any) {
    return { ok: false, features: [], sourceType: 'unknown', error: String(e?.message || e) };
  }
}

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const lat = finite(params.get('lat'));
  const lon = finite(params.get('lon'));
  const radiusKm = finite(params.get('radiusKm'));
  const only = (params.get('network') || '').trim(); // optional filter: comma-separated network list

  if (lat === null || lon === null || radiusKm === null || radiusKm <= 0 || radiusKm > 1000) {
    return NextResponse.json(
      {
        type: 'FeatureCollection',
        features: [],
        error: 'DATA UNAVAILABLE - provide lat, lon, and radiusKm (1–1000 km)',
      },
      { status: 400, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  const wanted = only ? new Set(only.split(',').map((n) => n.trim().toLowerCase()).filter(Boolean)) : null;
  const enabled = (sourceType: string) => !wanted || wanted.has(sourceType);

  const bbox = bboxFromRadius(lat, lon, radiusKm);
  const bboxStr = toBboxString(bbox);

  // Fan out to all five networks concurrently. Each is treated independently
  // so one network's failure does not take down the others.
  const [
    awosResult,
    mesonetResult,
    pwsResult,
    buoyResult,
    marineResult,
  ]: NetworkResult[] = await Promise.all([
    enabled('awos')
      ? (async () => {
          try {
            const r = await fetchAwosObservations(bbox, 'IA_ASOS');
            return {
              ok: r.ok,
              features: r.features,
              sourceType: 'awos',
              error: r.error,
            };
          } catch (e: any) {
            return { ok: false, features: [], sourceType: 'awos', error: String(e?.message || e) };
          }
        })()
      : { ok: false, features: [], sourceType: 'awos', error: 'filtered out' },
    enabled('mesonet')
      ? fetchNetwork(() => getIemResponse(new URLSearchParams({ bbox: bboxStr, network: 'IA_ASOS' })))
      : { ok: false, features: [], sourceType: 'mesonet', error: 'filtered out' },
    enabled('pws')
      ? fetchNetwork(() => getPwsResponse(new URLSearchParams({ bbox: bboxStr })))
      : { ok: false, features: [], sourceType: 'pws', error: 'filtered out' },
    enabled('buoy')
      ? fetchNetwork(() => getNdbcResponse(new URLSearchParams({ bbox: bboxStr }), 'buoy'))
      : { ok: false, features: [], sourceType: 'buoy', error: 'filtered out' },
    enabled('marine')
      ? fetchNetwork(() => getNdbcResponse(new URLSearchParams({ bbox: bboxStr }), 'marine'))
      : { ok: false, features: [], sourceType: 'marine', error: 'filtered out' },
  ]);

  const allResults: NetworkResult[] = [awosResult, mesonetResult, pwsResult, buoyResult, marineResult];

  // Honest availability: a network is "available" only if it responded successfully.
  const availability: Record<string, 'available' | 'unavailable'> = {};
  for (const r of allResults) {
    availability[r.sourceType] = r.ok ? 'available' : 'unavailable';
  }

  // Collect and canonicalize every feature, tagged with its source network.
  const collected: { feature: any; network: string }[] = [];
  for (const r of allResults) {
    for (const f of r.features) {
      const canon = canonicalFeature(f, r.sourceType);
      if (canon) collected.push({ feature: canon, network: r.sourceType });
    }
  }

  // Deduplicate by stationId (case-insensitive). Keep the observation with
  // the most recent observation time; ties go to first-seen.
  const byStation = new Map<string, { feature: any; network: string }>();
  for (const item of collected) {
    const key = item.feature.properties.stationId.toUpperCase();
    const existing = byStation.get(key);
    if (!existing) {
      byStation.set(key, item);
      continue;
    }
    const newTime = item.feature.properties.observationTime
      ? Date.parse(item.feature.properties.observationTime)
      : -1;
    const oldTime = existing.feature.properties.observationTime
      ? Date.parse(existing.feature.properties.observationTime)
      : -1;
    if (newTime > oldTime) byStation.set(key, item);
  }

  const mergedFeatures = Array.from(byStation.values()).map((item) => item.feature);

  return NextResponse.json(
    {
      type: 'FeatureCollection',
      features: mergedFeatures,
      _meta: {
        ok: true,
        sourceType: 'observations',
        sourceLabel: 'Unified surface observations (AWOS/METAR, Mesonet, PWS, Buoy, Marine)',
        center: { lat, lon },
        radiusKm,
        count: mergedFeatures.length,
        fetchedAt: new Date().toISOString(),
        availability,
        networks: {
          awos: { ok: awosResult.ok, count: awosResult.features.length, error: awosResult.error },
          mesonet: { ok: mesonetResult.ok, count: mesonetResult.features.length, error: mesonetResult.error },
          pws: { ok: pwsResult.ok, count: pwsResult.features.length, error: pwsResult.error },
          buoy: { ok: buoyResult.ok, count: buoyResult.features.length, error: buoyResult.error },
          marine: { ok: marineResult.ok, count: marineResult.features.length, error: marineResult.error },
        },
      },
    },
    { headers: { 'Cache-Control': 'public, s-maxage=120, stale-while-revalidate=300' } }
  );
}
