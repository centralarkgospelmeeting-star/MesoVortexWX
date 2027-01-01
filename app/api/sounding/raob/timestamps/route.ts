import { NextResponse } from 'next/server';
import { fetchRaobTimestamps } from '@/lib/sounding/iem-raob';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/**
 * Get available observation timestamps for a RAOB station.
 * Query params:
 * - station: 3-4 letter station ID (required)
 * - days: number of days to look back (default: 7, max: 30)
 */
export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const station = (searchParams.get('station') || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4);
  const days = Math.min(Math.max(parseInt(searchParams.get('days') || '7', 10), 1), 30);

  if (!station || station.length < 3) {
    return NextResponse.json(
      { error: 'Missing or invalid station parameter (3-4 letter ID required)' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  try {
    const timestamps = await fetchRaobTimestamps(station, days);
    return NextResponse.json(
      { station, timestamps, count: timestamps.length },
      {
        headers: {
          'Cache-Control': 'public, max-age=300, stale-while-revalidate=600',
          'X-Data-Source': 'IEM RAOB (mesonet.agron.iastate.edu)',
        },
      }
    );
  } catch (error) {
    return NextResponse.json(
      { error: 'Failed to fetch timestamps', detail: String(error) },
      { status: 502, headers: { 'Cache-Control': 'no-store' } }
    );
  }
}