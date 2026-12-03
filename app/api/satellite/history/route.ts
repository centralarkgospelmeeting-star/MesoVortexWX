import { NextRequest, NextResponse } from 'next/server';
import { fetchGoesArchiveInventory, type GoesBird, type GoesHistoryProduct } from '../../../../lib/satellite/satellite-history';

export const dynamic = 'force-dynamic';

/** GOES history/archive inventory. Verified NOAA GOES S3; no synthetic frames. */
export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const bird = searchParams.get('bird') === 'goes-west' ? 'goes-west' : 'goes-east';
  const product = (searchParams.get('product') || 'CMIPC') as GoesHistoryProduct;
  const start = searchParams.get('start');
  const end = searchParams.get('end');
  const limit = Number(searchParams.get('limit') ?? 24);
  const data = await fetchGoesArchiveInventory({ bird, product, start, end, limit });
  return NextResponse.json({ ...data, requested: { bird, product, start, end, limit }, source: 'NOAA GOES AWS S3', honestUnavailable: !data.available }, { headers: { 'Cache-Control': 'no-store' } });
}
