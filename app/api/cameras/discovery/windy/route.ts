import { NextRequest, NextResponse } from 'next/server';
import { fetchWindyPreview, fetchWindyWebcams, parseBbox } from '@/lib/cameras/discovery';

export const dynamic = 'force-dynamic';

/**
 * Windy Webcams discovery (§6). Key-gated (WINDY_WEBCAMS_API_KEY, free tier).
 * - GET ?bbox=minLon,minLat,maxLon,maxLat → metadata features (no token
 *   image URLs are cached/emitted; previews refetch on demand, ~10-min
 *   token lifetime respected).
 * - GET ?webcamId=<id> → fresh preview + player embed for popup open.
 * Attribution required on the free tier and included on every feature.
 */
export async function GET(req: NextRequest) {
  if (!process.env.WINDY_WEBCAMS_API_KEY) {
    return NextResponse.json(
      {
        available: false,
        reason: 'Windy Webcams API key not configured (set WINDY_WEBCAMS_API_KEY). Free tier: token images expire ~10 min.',
      },
      { status: 503, headers: { 'Cache-Control': 'no-store' } },
    );
  }
  const webcamId = req.nextUrl.searchParams.get('webcamId');
  try {
    if (webcamId) {
      if (!/^\d+$/.test(webcamId)) {
        return NextResponse.json({ error: 'DATA UNAVAILABLE - invalid webcamId' }, { status: 400 });
      }
      const preview = await fetchWindyPreview(webcamId);
      return NextResponse.json(
        { available: true, webcamId, ...preview, attribution: 'Windy Webcams API — imagery © its original operator' },
        { headers: { 'Cache-Control': 'no-store' } },
      );
    }
    const bbox = parseBbox(req.nextUrl.searchParams.get('bbox'));
    if (!bbox) {
      return NextResponse.json({ error: 'DATA UNAVAILABLE - valid bbox=minLon,minLat,maxLon,maxLat required' }, { status: 400 });
    }
    const features = await fetchWindyWebcams(bbox);
    return NextResponse.json(
      {
        type: 'FeatureCollection',
        features,
        meta: {
          count: features.length,
          attribution: 'Windy Webcams API — imagery © its original operator',
          fetchedAt: new Date().toISOString(),
        },
      },
      { headers: { 'Cache-Control': 'public, max-age=300, stale-while-revalidate=900' } },
    );
  } catch (error) {
    return NextResponse.json(
      { available: false, reason: (error as Error)?.message || 'Windy Webcams unavailable' },
      { status: 502, headers: { 'Cache-Control': 'no-store' } },
    );
  }
}
