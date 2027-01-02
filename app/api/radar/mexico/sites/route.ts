import { NextResponse } from 'next/server';
import { MEXICO_SITE_LIST } from '@/lib/radar-config';

export const dynamic = 'force-dynamic';

export async function GET() {
  const features = MEXICO_SITE_LIST.map((site) => ({
    type: 'Feature' as const,
    geometry: {
      type: 'Point' as const,
      coordinates: [site.lon, site.lat] as [number, number],
    },
    properties: {
      id: site.id,
      radarId: site.radarId,
      name: site.name,
      elevation: site.elevation,
      province: site.province,
      country: site.country,
      network: site.network,
      products: ['ref', 'vel', 'cmax', 'rainrate', 'hailp'],
    },
  }));

  return NextResponse.json(
    {
      type: 'FeatureCollection',
      features,
      meta: {
        count: features.length,
        network: 'MEXICO',
        provider: 'Servicio Meteorológico Nacional (SMN/CONAGUA)',
        source: 'https://smn.conagua.gob.mx/tools/GUI/visor_radares_v2/',
        note: 'Some radars may have intermittent availability. Products: PPI (ref), VEL, CMAX, RainRate, HailP (dual-pol sites only). GIF animations available for playback.',
        fetchedAt: new Date().toISOString(),
      },
    },
    {
      headers: {
        'Cache-Control': 'public, max-age=3600, stale-while-revalidate=7200',
        'Access-Control-Allow-Origin': '*',
      },
    }
  );
}