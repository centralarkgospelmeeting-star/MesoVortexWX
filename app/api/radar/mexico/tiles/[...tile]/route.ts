import { NextResponse } from 'next/server';
import { MEXICO_SITE_LIST, getRadarSiteById } from '@/lib/radar-config';

export const dynamic = 'force-dynamic';

const SMN_BASE = 'https://smn.conagua.gob.mx/tools/GUI/radares';

const MEXICO_PRODUCTS = {
  ref: { path: 'ppi', label: 'PPI (Z)' },
  vel: { path: 'vel', label: 'VEL' },
  cmax: { path: 'cmax', label: 'CMAX' },
  rainrate: { path: 'rainrate', label: 'RainRate' },
  hailp: { path: 'hailp', label: 'HailP' },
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

async function fetchSmnTile(url: string): Promise<Response> {
  return fetch(url, {
    cache: 'no-store',
    signal: AbortSignal.timeout(15000),
    headers: {
      'Referer': 'https://smn.conagua.gob.mx/',
      'User-Agent': 'MesoVortexWX/1.0 (+https://github.com/centralarkgospelmeeting-star/MesoVortexWX)',
    },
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

  const productKey = (searchParams.get('product') ?? 'ref').toLowerCase();
  const siteId = searchParams.get('site')?.toUpperCase();
  const animated = searchParams.get('animated') === 'true';

  if (!siteId) {
    return NextResponse.json(
      { available: false, error: 'Site parameter required for Mexican radar', example: 'site=MXCAT' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  const site = getRadarSiteById(siteId);
  if (!site || site.network !== 'MEXICO') {
    return NextResponse.json(
      { available: false, error: 'Invalid or non-Mexican radar site', site: siteId },
      { status: 404, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  const product = MEXICO_PRODUCTS[productKey as keyof typeof MEXICO_PRODUCTS];
  if (!product) {
    return NextResponse.json(
      { available: false, error: `Unknown product "${productKey}". Available: ${Object.keys(MEXICO_PRODUCTS).join(', ')}` },
      { status: 400, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  const siteCode = site.radarId.toLowerCase();
  const ext = animated ? 'gif' : 'png';
  const kche = searchParams.get('kche') ?? '';

  // Build SMN radar image URL
  // Format: https://smn.conagua.gob.mx/tools/GUI/radares/{site}/{site}_{product}.php?kche=...
  // or: https://smn.conagua.gob.mx/tools/GUI/radares/{site}/{site}_{product}_gif.php?kche=...
  const baseUrl = `${SMN_BASE}/${siteCode}/${siteCode}_${product.path}`;
  const url = animated ? `${baseUrl}_gif.php${kche ? `?kche=${kche}` : ''}` : `${baseUrl}.php${kche ? `?kche=${kche}` : ''}`;

  try {
    const response = await fetchSmnTile(url);

    if (!response.ok) {
      return NextResponse.json(
        { available: false, error: `SMN/CONAGUA HTTP ${response.status}`, site: siteId, product: productKey },
        { status: 502, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    const contentType = response.headers.get('content-type') ?? '';
    if (!contentType.startsWith('image/') && !contentType.includes('gif')) {
      const text = await response.text();
      return NextResponse.json(
        { available: false, error: `SMN returned non-image: ${contentType}`, detail: text.slice(0, 200) },
        { status: 502, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    const buffer = await response.arrayBuffer();

    return new NextResponse(buffer, {
      status: 200,
      headers: {
        'Content-Type': animated ? 'image/gif' : 'image/png',
        'Cache-Control': 'public, max-age=300, stale-while-revalidate=600',
        'Access-Control-Allow-Origin': '*',
        'X-Radar-Source': 'SMN/CONAGUA',
        'X-Radar-Site': siteId,
        'X-Radar-Product': productKey,
      },
    });
  } catch (err: any) {
    return NextResponse.json(
      { available: false, error: `Failed to fetch Mexican radar tile: ${err?.message || err}`, site: siteId, product: productKey },
      { status: 502, headers: { 'Cache-Control': 'no-store' } }
    );
  }
}