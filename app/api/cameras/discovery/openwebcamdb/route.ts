import { NextRequest, NextResponse } from 'next/server';
import { bboxBucket, fetchOpenWebcamDb, owdbBudgetCheck, parseBbox } from '@/lib/cameras/discovery';

export const dynamic = 'force-dynamic';

/**
 * OpenWebcamDB discovery (§5). Key-gated: without OPENWEBCMDB_API_KEY this
 * returns an honest 503. Free plan hard limits (25/day, 1 key, attribution
 * link) are enforced server-side (20/day counted cap + 24 h bbox cache).
 * Directory entries do not transfer redistribution rights — features keep
 * the original operator link (permalink) and attribution.
 * Query: ?bbox=minLon,minLat,maxLon,maxLat
 */
export async function GET(req: NextRequest) {
  if (!process.env.OPENWEBCMDB_API_KEY) {
    return NextResponse.json(
      {
        available: false,
        reason: 'OpenWebcamDB API key not configured (set OPENWEBCMDB_API_KEY). Free tier: 25 requests/day.',
      },
      { status: 503, headers: { 'Cache-Control': 'no-store' } },
    );
  }
  const bbox = parseBbox(req.nextUrl.searchParams.get('bbox'));
  if (!bbox) {
    return NextResponse.json({ error: 'DATA UNAVAILABLE - valid bbox=minLon,minLat,maxLon,maxLat required' }, { status: 400 });
  }
  const budget = owdbBudgetCheck();
  if (!budget.ok) {
    return NextResponse.json(
      { available: false, reason: `OpenWebcamDB daily free-tier budget exhausted (${budget.used}/${budget.limit})` },
      { status: 429, headers: { 'Cache-Control': 'no-store' } },
    );
  }
  try {
    const bucket = bboxBucket(bbox);
    const { features } = await fetchOpenWebcamDb(bucket);
    return NextResponse.json(
      {
        type: 'FeatureCollection',
        features,
        meta: {
          count: features.length,
          attribution: 'Powered by OpenWebcamDB.com — streams © their original operators',
          budget: owdbBudgetCheck(),
          fetchedAt: new Date().toISOString(),
        },
      },
      { headers: { 'Cache-Control': 'public, max-age=3600, stale-while-revalidate=86400' } },
    );
  } catch (error) {
    return NextResponse.json(
      { available: false, reason: (error as Error)?.message || 'OpenWebcamDB unavailable' },
      { status: 502, headers: { 'Cache-Control': 'no-store' } },
    );
  }
}
