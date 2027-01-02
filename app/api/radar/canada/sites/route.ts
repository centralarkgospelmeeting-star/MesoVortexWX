import { NextResponse } from 'next/server';
import { CANADA_SITE_LIST } from '@/lib/radar-config';

export const dynamic = 'force-dynamic';

export async function GET() {
  const features = CANADA_SITE_LIST.map((site) => ({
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
    },
  }));

  return NextResponse.json(
    {
      type: 'FeatureCollection',
      features,
      meta: {
        count: features.length,
        network: 'CANADA',
        provider: 'Environment and Climate Change Canada (ECCC/MSC)',
        source: 'https://eccc-msc.github.io/open-data/en/msc-data/obsradar/readmeradar/',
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