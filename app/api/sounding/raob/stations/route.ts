import { NextResponse } from 'next/server';
import { fetchActiveRaobStations } from '@/lib/sounding/iem-raob';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/**
 * Active RAOB station roster for the Observed Soundings Map.
 *
 * A station is listed iff IEM has a REAL radiosonde profile for one of the
 * 00Z/12Z cycles inside the requested window — surface stations, historical
 * index entries, and forecast profiles can never appear here.
 *
 * Query params:
 * - window: latest | 00z | 12z | 24h | 48h | 4d | 7d  (default: latest)
 * - hoursBack: explicit numeric override (capped at 336 h)
 *
 * Response: { window, windowHours, stations[], cycles[], activeCycles[],
 *             failedCycles[], generatedAt }
 */
const WINDOW_HOURS: Record<string, number> = {
  latest: 0,
  '00z': 30,
  '12z': 30,
  '24h': 24,
  '48h': 48,
  '4d': 96,
  '7d': 168,
};

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const windowKey = (searchParams.get('window') || 'latest').toLowerCase();
  const hoursBack = WINDOW_HOURS[windowKey]
    ?? Math.min(Math.max(Number(searchParams.get('hoursBack')) || 0, 0), 336);

  try {
    const roster = await fetchActiveRaobStations(hoursBack);

    // Every cycle in range failed → the feed is down; say so honestly instead
    // of returning an empty roster that looks like "no soundings exist".
    if (roster.cycles.length === 0 && roster.failedCycles.length > 0) {
      return NextResponse.json(
        {
          error: 'IEM sounding feed unavailable — no cycle could be retrieved',
          failedCycles: roster.failedCycles,
          generatedAt: roster.generatedAt,
        },
        { status: 503, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    return NextResponse.json(
      { window: windowKey, windowHours: hoursBack, ...roster },
      {
        headers: {
          'Cache-Control': 'public, max-age=300, stale-while-revalidate=900',
          'X-Data-Source': 'IEM RAOB (iem.weather.im/json/raob.py)',
          'X-Data-License': 'Public domain (Iowa Environmental Mesonet, Iowa State University; upstream NOAA/NWS upper-air network)',
        },
      }
    );
  } catch (error) {
    return NextResponse.json(
      { error: 'Failed to build RAOB station roster', detail: String(error) },
      { status: 502, headers: { 'Cache-Control': 'no-store' } }
    );
  }
}