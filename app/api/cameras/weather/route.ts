import { NextRequest, NextResponse } from 'next/server';
import { fetchNearestWeather } from '@/lib/cameras/nearby-weather';

export const dynamic = 'force-dynamic';

/**
 * Nearest verified weather observation for a camera popup (§17).
 * Query: ?lat=<deg>&lon=<deg>. Returns the closest official observation
 * (METAR / ECCC SWOB / SMN EMA) within 150 km and 6 h, with distance,
 * observation time, and QC class (§16). Honest 404 when nothing qualifies —
 * the popup then shows no weather strip rather than inventing values.
 */
export async function GET(req: NextRequest) {
  const lat = Number(req.nextUrl.searchParams.get('lat'));
  const lon = Number(req.nextUrl.searchParams.get('lon'));
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) {
    return NextResponse.json({ error: 'DATA UNAVAILABLE - valid lat/lon required' }, { status: 400 });
  }
  try {
    const result = await fetchNearestWeather(lat, lon).catch(() => null);
    if (!result || !result.available) {
      return NextResponse.json(
        { available: false, reason: result?.reason || 'No verified observation available' },
        { status: 404, headers: { 'Cache-Control': 'no-store' } },
      );
    }
    return NextResponse.json(result, {
      headers: {
        'Cache-Control': 'public, max-age=300, stale-while-revalidate=600',
        'X-Data-Source': result.source,
      },
    });
  } catch (error) {
    return NextResponse.json(
      { available: false, reason: (error as Error)?.message || 'observation services unavailable' },
      { status: 502, headers: { 'Cache-Control': 'no-store' } },
    );
  }
}
