import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

const MAPSERVER = 'https://mapservices.weather.noaa.gov/tropical/rest/services/tropical/NHC_tropical_weather/MapServer';
const SEVEN_DAY_OUTLOOK_LAYER = 3;
const SEVEN_DAY_DEVELOPMENT_MOTION_LAYER = 398;

function asString(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed ? trimmed : null;
}

function label(feature: any): string {
  const props = feature?.properties ?? {};
  const basin = asString(props.basin) || 'Basin';
  const risk2 = asString(props.risk2day);
  const prob2 = asString(props.prob2day);
  const risk7 = asString(props.risk7day);
  const prob7 = asString(props.prob7day);
  const parts: string[] = [];
  if (risk2 || prob2) parts.push(`48h: ${risk2 || 'risk unavailable'}${prob2 ? ` (${prob2})` : ''}`);
  if (risk7 || prob7) parts.push(`7-day: ${risk7 || 'risk unavailable'}${prob7 ? ` (${prob7})` : ''}`);
  return parts.length ? `${basin} ${parts.join(' · ')}` : `${basin} potential development region`;
}

async function queryLayer(layerId: number): Promise<any | null> {
  try {
    const res = await fetch(
      `${MAPSERVER}/${layerId}/query?where=1%3D1&outFields=*&returnGeometry=true&outSR=4326&f=geojson`,
      {
        cache: 'no-store',
        headers: { Accept: 'application/geo+json,application/json;q=0.9,*/*;q=0.8' },
        signal: AbortSignal.timeout(15000),
      }
    );
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

export async function GET() {
  const fetchedAt = new Date().toISOString();
  const [areas, motion] = await Promise.all([queryLayer(SEVEN_DAY_OUTLOOK_LAYER), queryLayer(SEVEN_DAY_DEVELOPMENT_MOTION_LAYER)]);

  if (areas === null && motion === null) {
    return NextResponse.json(
      {
        type: 'FeatureCollection',
        features: [],
        meta: {
          available: false,
          source: MAPSERVER,
          fetchedAt,
          count: 0,
          notes: ['NHC tropical weather outlook service did not return data.'],
        },
      },
      { status: 200, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  const features: any[] = [];
  for (const feature of areas?.features ?? []) {
    if (!feature?.geometry) continue;
    features.push({
      ...feature,
      properties: {
        ...feature.properties,
        label: label(feature),
        product: 'nhc_tropical_outlook',
        productLabel: 'NHC Tropical Weather Outlook (7-day potential development)',
        agency: 'NOAA/NWS National Hurricane Center',
        day: 'Current',
      },
    });
  }
  for (const feature of motion?.features ?? []) {
    if (!feature?.geometry) continue;
    features.push({
      ...feature,
      properties: {
        ...feature.properties,
        label: 'Development motion vector',
        product: 'nhc_tropical_outlook_motion',
        productLabel: 'NHC Tropical Weather Outlook (development motion)',
        agency: 'NOAA/NWS National Hurricane Center',
        day: 'Current',
      },
    });
  }

  return NextResponse.json(
    {
      type: 'FeatureCollection',
      features,
      meta: {
        available: true,
        source: MAPSERVER,
        upstream: `${MAPSERVER}/${SEVEN_DAY_OUTLOOK_LAYER}`,
        sourcePage: 'https://www.nhc.noaa.gov/gtwo.php',
        fetchedAt,
        count: features.length,
        notes: features.length ? [] : ['No active NHC tropical development areas at this time.'],
      },
    },
    { headers: { 'Cache-Control': 'public, max-age=300, stale-while-revalidate=600' } }
  );
}