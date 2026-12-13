import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

/**
 * Phase 30 DOT camera pilot — Travel Midwest public ArcGIS service.
 *
 * Source: TrafficCamerasTM_Public FeatureServer (ArcGIS Online org
 * aIrBD8yn1TDTEXoz) publishing IDOT/ISTHA-area cameras with live snapshot
 * JPEGs (AgeInMinutes fresh; stale TooOld cameras excluded). UDOT was
 * evaluated first and rejected: its ArcGIS image URLs are dead
 * (301 → homepage), so no UDOT route exists here.
 * Snapshots are proxied via ./image (host-restricted) and attributed
 * to Travel Midwest in the UI.
 */
const TM_QUERY = 'https://services2.arcgis.com/aIrBD8yn1TDTEXoz/arcgis/rest/services/TrafficCamerasTM_Public/FeatureServer/0/query?where=1%3D1&outFields=CameraLocation,CameraDirection,SnapShot,AgeInMinutes,TooOld&geometryPrecision=4&outSR=4326&f=geojson&resultRecordCount=1000';

export async function GET() {
  try {
    const res = await fetch(TM_QUERY, {
      headers: { Accept: 'application/json', 'User-Agent': 'MesoVortexWX/1.0' },
      next: { revalidate: 120 },
    });
    if (!res.ok) {
      return NextResponse.json(
        { error: 'DATA UNAVAILABLE - Travel Midwest camera service unavailable', _meta: { ok: false, source: 'TrafficCamerasTM_Public', status: res.status } },
        { status: 502, headers: { 'Cache-Control': 'no-store' } },
      );
    }
    const payload = (await res.json()) as { features?: unknown[] };
    const raw = Array.isArray(payload?.features) ? payload.features : [];
    const features = raw.flatMap((f: any) => {
      const loc = String(f?.properties?.CameraLocation || '').trim();
      const dir = String(f?.properties?.CameraDirection || '').trim();
      const snap = String(f?.properties?.SnapShot || '').trim();
      const coords = f?.geometry?.coordinates;
      if (!loc || !snap || !Array.isArray(coords) || coords.length < 2) return [];
      if (String(f?.properties?.TooOld || '').toLowerCase() === 'true') return [];
      let host = '';
      try { host = new URL(snap).hostname; } catch { return []; }
      if (host !== 'cctv.travelmidwest.com') return [];
      const age = Number(f?.properties?.AgeInMinutes);
      return [{
        type: 'Feature',
        geometry: { type: 'Point', coordinates: [Number(coords[0]), Number(coords[1])] },
        properties: {
          name: dir ? `${loc} (${dir})` : loc,
          imageUrl: `/api/cameras/midwest/image?u=${encodeURIComponent(snap)}`,
          ageMinutes: Number.isFinite(age) ? age : null,
          attribution: 'Travel Midwest',
        },
      }];
    });
    return NextResponse.json(
      {
        type: 'FeatureCollection',
        features,
        meta: { source: 'TrafficCamerasTM_Public (Travel Midwest / IDOT-ISTHA area)', attribution: 'Travel Midwest', count: features.length, fetchedAt: new Date().toISOString() },
      },
      { headers: { 'Cache-Control': 'public, max-age=120, stale-while-revalidate=300' } },
    );
  } catch (err: any) {
    return NextResponse.json(
      { error: 'DATA UNAVAILABLE - Travel Midwest camera service unreachable', detail: String(err?.message || err), _meta: { ok: false, source: 'TrafficCamerasTM_Public' } },
      { status: 502, headers: { 'Cache-Control': 'no-store' } },
    );
  }
}
