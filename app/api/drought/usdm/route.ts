import { NextResponse } from 'next/server';
import { fetchJsonWithTimeout, errorPayload } from '../../../../lib/api-utils';

export const dynamic = 'force-dynamic';

const SOURCE = 'https://mesonet.agron.iastate.edu/geojson/usdm.py';

export async function GET(req: Request) {
  const date = new URL(req.url).searchParams.get('date');
  const url = date ? `${SOURCE}?date=${encodeURIComponent(date)}` : SOURCE;

  const result = await fetchJsonWithTimeout(url, {
    headers: { 'User-Agent': 'MesoVortexWX/2.0' },
    timeoutMs: 25000,
  });

  if (!result.ok) {
    return NextResponse.json(errorPayload({ type: 'FeatureCollection', features: [] }, SOURCE, result.error), {
      status: 200,
      headers: { 'Cache-Control': 'no-store' },
    });
  }

  const collection = result.data;
  const features = Array.isArray(collection?.features) ? collection.features : [];

  return NextResponse.json(
    {
      type: 'FeatureCollection',
      features,
      _meta: {
        fetchedAt: new Date().toISOString(),
        source: SOURCE,
        ok: true,
        product: 'U.S. Drought Monitor',
        requestedDate: date,
        featureCount: features.length,
        attribution: 'NDMC, NOAA, USDA via Iowa Environmental Mesonet',
        note: 'Real U.S. Drought Monitor polygons. Empty geometry is not fabricated.',
      },
    },
    { headers: { 'Cache-Control': 'public, max-age=3600, stale-while-revalidate=86400' } }
  );
}