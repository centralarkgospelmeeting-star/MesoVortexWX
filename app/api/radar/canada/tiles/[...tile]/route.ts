import { NextResponse } from 'next/server';
import { CANADA_SITE_LIST, getRadarSiteById } from '@/lib/radar-config';

export const dynamic = 'force-dynamic';

const GEOMET_BASE = 'https://geo.weather.gc.ca/geomet';
const GEOMET_LAYERS = {
  composite: 'RADAR_1KM_RRAI',
  composite_snow: 'RADAR_1KM_RSNO',
  site_prefix: 'RADAR_1KM_RRAI_SITE_',
} as const;

const GEOMET_STYLES = {
  rain: 'Radar-Rain_14colors',
  snow: 'Radar-Snow_14colors',
} as const;

function parseTileParams(tile: string[]): { z: number; x: number; y: number } | null {
  if (tile.length !== 3) return null;
  const z = parseInt(tile[0], 10);
  const x = parseInt(tile[1], 10);
  const y = parseInt(tile[2].replace('.png', ''), 10);
  if (!Number.isFinite(z) || !Number.isFinite(x) || !Number.isFinite(y)) return null;
  if (z < 0 || z > 18) return null;
  const max = 1 << z;
  if (x < 0 || x >= max || y < 0 || y >= max) return null;
  return { z, x, y };
}

function tileToBBox(z: number, x: number, y: number): { west: number; south: number; east: number; north: number } {
  const n = Math.PI - (2 * Math.PI * y) / 2 ** z;
  const west = (x / 2 ** z) * 360 - 180;
  const east = ((x + 1) / 2 ** z) * 360 - 180;
  const north = (180 / Math.PI) * Math.atan(Math.sinh(n));
  const south = (180 / Math.PI) * Math.atan(Math.sinh(Math.PI - (2 * Math.PI * (y + 1)) / 2 ** z));
  return { west, south, east, north };
}

async function fetchGeometTile(params: {
  layer: string;
  style: string;
  bbox: string;
  time?: string;
}): Promise<Response> {
  const url = new URL(`${GEOMET_BASE}/geomet`);
  url.searchParams.set('SERVICE', 'WMS');
  url.searchParams.set('VERSION', '1.3.0');
  url.searchParams.set('REQUEST', 'GetMap');
  url.searchParams.set('LAYERS', params.layer);
  url.searchParams.set('STYLES', params.style);
  url.searchParams.set('CRS', 'EPSG:3857');
  url.searchParams.set('BBOX', params.bbox);
  url.searchParams.set('WIDTH', '256');
  url.searchParams.set('HEIGHT', '256');
  url.searchParams.set('FORMAT', 'image/png');
  url.searchParams.set('TRANSPARENT', 'true');
  if (params.time) url.searchParams.set('TIME', params.time);

  return fetch(url, {
    cache: 'no-store',
    signal: AbortSignal.timeout(15000),
  });
}

export async function GET(
  request: Request,
  { params }: { params: Promise<{ tile: string[] }> }
) {
  const { tile } = await params;
  const { searchParams } = new URL(request.url);

  const parsed = parseTileParams(tile);
  if (!parsed) {
    return NextResponse.json(
      { available: false, error: 'Invalid tile coordinates', tile },
      { status: 400, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  const { z, x, y } = parsed;
  const bbox = tileToBBox(z, x, y);
  const bboxStr = `${bbox.west},${bbox.south},${bbox.east},${bbox.north}`;

  // Determine product type
  const product = searchParams.get('product') ?? 'composite';
  const site = searchParams.get('site')?.toUpperCase();
  const time = searchParams.get('time');

  let layer: string = GEOMET_LAYERS.composite;
  let style: string = GEOMET_STYLES.rain;

  if (product === 'snow') {
    layer = GEOMET_LAYERS.composite_snow;
    style = GEOMET_STYLES.snow;
  } else if (product === 'site' && site) {
    // Individual site layer
    const siteData = getRadarSiteById(site);
    if (!siteData || siteData.network !== 'CANADA') {
      return NextResponse.json(
        { available: false, error: 'Invalid or non-Canadian radar site', site },
        { status: 404, headers: { 'Cache-Control': 'no-store' } }
      );
    }
    layer = `${GEOMET_LAYERS.site_prefix}${siteData.radarId}`;
  }

  try {
    const response = await fetchGeometTile({
      layer,
      style,
      bbox: bboxStr,
      time: time ?? undefined,
    });

    if (!response.ok) {
      if (response.status === 404 && product === 'site') {
        return NextResponse.json(
          {
            available: false,
            error: `DATA UNAVAILABLE - Individual site layer not available for ${site}. The national composite is available as "canada_ref".`,
            site,
            fallback: 'canada_ref',
          },
          { status: 404, headers: { 'Cache-Control': 'no-store' } }
        );
      }
      return NextResponse.json(
        { available: false, error: `ECCC GeoMet HTTP ${response.status}`, product },
        { status: 502, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    const contentType = response.headers.get('content-type') ?? '';
    if (!contentType.startsWith('image/')) {
      const text = await response.text();
      return NextResponse.json(
        { available: false, error: `ECCC GeoMet returned non-image: ${contentType}`, detail: text.slice(0, 200) },
        { status: 502, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    const buffer = await response.arrayBuffer();

    return new NextResponse(buffer, {
      status: 200,
      headers: {
        'Content-Type': 'image/png',
        'Cache-Control': 'public, max-age=300, stale-while-revalidate=600',
        'Access-Control-Allow-Origin': '*',
        'X-Radar-Source': 'ECCC/MSC GeoMet WMS',
        'X-Radar-Product': product,
        'X-Radar-Layer': layer,
      },
    });
  } catch (err: any) {
    return NextResponse.json(
      { available: false, error: `Failed to fetch Canadian radar tile: ${err?.message || err}`, product },
      { status: 502, headers: { 'Cache-Control': 'no-store' } }
    );
  }
}