import { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';
import { fetchAwosObservations } from '../../../../lib/surface/awos-feed';

export const dynamic = 'force-dynamic';

function validBbox(bbox: string | null) {
  if (!bbox) return null;
  const parts = bbox.split(',').map((p) => Number(p));
  if (parts.length !== 4 || parts.some((n) => !Number.isFinite(n))) return null;
  const [lat0, lon0, lat1, lon1] = parts;
  if (lat0 < -90 || lat1 > 90 || lon0 < -180 || lon1 > 180) return null;
  if (lat0 >= lat1 || lon0 >= lon1) return null;
  return { lat0, lon0, lat1, lon1 };
}

export async function GET(request: NextRequest) {
  const params = new URL(request.url).searchParams;
  const bbox = validBbox(params.get('bbox'));
  const network = (params.get('network') || 'IA_ASOS').trim();
  if (!bbox) {
    return NextResponse.json(
      { type: 'FeatureCollection', features: [], error: 'DATA UNAVAILABLE - invalid bbox (lat0,lon0,lat1,lon1)' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } }
    );
  }
  const jsonHeaders = { 'Cache-Control': 'no-store' };
  const result = await fetchAwosObservations(
    { lat0: bbox.lat0, lon0: bbox.lon0, lat1: bbox.lat1, lon1: bbox.lat1 },
    network
  );
  if (!result.ok) {
    return NextResponse.json(
      { type: 'FeatureCollection', features: [], error: `DATA UNAVAILABLE - ${result.error || 'AWOS fetch failed'}` },
      { status: 502, headers: jsonHeaders }
    );
  }
  return NextResponse.json(
    {
      type: 'FeatureCollection',
      features: result.features,
      _meta: { ok: true, sourceType: 'awos', sourceLabel: result.sourceLabel, source: result.source, count: result.count },
    },
    { headers: jsonHeaders }
  );
}
