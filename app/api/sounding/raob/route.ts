import { NextResponse } from 'next/server';
import { fetchRaobObservation, findNearestRaobStation, iemRaobTs } from '@/lib/sounding/iem-raob';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/**
 * Fetch a real observed radiosonde sounding from IEM RAOB.
 *
 * Query parameters:
 * - station: 3-4 letter station ID (e.g., OUN, LBF). If omitted, uses nearest to lat/lon.
 * - ts: timestamp YYYYMMDDHHmm (UTC). If omitted, uses latest available.
 * - lat, lon: coordinates for nearest station lookup (used when station not provided).
 *
 * Returns standardized sounding profile with full metadata.
 */
export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const stationParam = (searchParams.get('station') || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4);
  const ts = (searchParams.get('ts') || '').replace(/[^0-9]/g, '');
  const lat = Number(searchParams.get('lat'));
  const lon = Number(searchParams.get('lon'));

  let station = stationParam;
  let timestamp = ts;

  // If no station provided, find nearest by coordinates
  if (!station) {
    if (Number.isFinite(lat) && Number.isFinite(lon)) {
      const nearest = findNearestRaobStation(lat, lon);
      if (nearest) station = nearest.id;
    }
    if (!station) station = 'OUN'; // Default fallback
  }

  // If no timestamp provided, try latest 00Z or 12Z
  if (!timestamp || !/^\d{12}$/.test(timestamp)) {
    const now = new Date();
    // Try current day 12Z, then 00Z, then previous day 12Z, etc.
    for (let day = 0; day < 3; day++) {
      const date = new Date();
      date.setDate(date.getDate() - day);
      for (const hour of ['12', '00']) {
        const testTs = iemRaobTs(date, Number(hour));
        const testObs = await fetchRaobObservation(station, testTs).catch(() => null);
        if (testObs) {
          timestamp = testTs;
          break;
        }
      }
      if (timestamp) break;
    }
    if (!timestamp) {
      return NextResponse.json(
        { error: 'No recent sounding available', station, detail: 'Provide ts=YYYYMMDDHHmm (UTC)' },
        { status: 404, headers: { 'Cache-Control': 'no-store' } }
      );
    }
  }

  // Validate timestamp format
  if (!/^\d{12}$/.test(timestamp)) {
    return NextResponse.json(
      { error: 'Invalid timestamp format. Use ts=YYYYMMDDHHmm (UTC)' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  try {
    const observation = await fetchRaobObservation(station, timestamp);

    if (!observation) {
      return NextResponse.json(
        { error: 'Sounding not available', station, timestamp },
        { status: 404, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    // Transform to AtmosphericAnalysisPanel compatible format
    const levels = observation.profile
      .filter(l => l.pressureHpa > 0 || l.heightM > 0)
      .map(l => ({
        pres: l.pressureHpa,
        hght: l.heightM,
        tmpc: l.temperatureC,
        dwpc: l.dewpointC,
        drct: l.windDirectionDeg,
        sknt: l.windSpeedKts,
      }));

    const distanceKm = observation.stationInfo.latitude && observation.stationInfo.longitude
      ? (() => {
          const R = 6371;
          const dLat = (observation.stationInfo.latitude - 0) * Math.PI / 180; // dummy
          return null; // computed client-side
        })()
      : null;

    return NextResponse.json({
      available: true,
      station: observation.station,
      source: 'IEM RAOB',
      observedAt: observation.valid,
      validAt: observation.valid,
      location: observation.stationInfo.name || observation.station,
      levels: levels,
      profile: observation.profile,
      stationInfo: observation.stationInfo,
      distanceKm: null, // computed client-side with actual lat/lon
      _meta: {
        fetchedAt: new Date().toISOString(),
        source: 'https://mesonet.agron.iastate.edu/json/raob.py',
        ok: true,
        product: 'IEM RAOB observed sounding',
        station,
        timestamp,
      },
    }, {
      headers: {
        'Cache-Control': 'public, max-age=300, stale-while-revalidate=900',
        'X-Data-Source': 'IEM RAOB (mesonet.agron.iastate.edu)',
        'X-Data-License': 'Public domain (Iowa State University / NOAA NWS)',
      },
    });
  } catch (error) {
    return NextResponse.json(
      { error: 'Failed to fetch sounding', detail: String(error) },
      { status: 502, headers: { 'Cache-Control': 'no-store' } }
    );
  }
}