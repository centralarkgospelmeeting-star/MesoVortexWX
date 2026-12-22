import { NextRequest, NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

/**
 * Phase 39 - HRRR Pinpoint Sounding API
 *
 * Extracts HRRR (High-Resolution Rapid Refresh) model vertical profiles
 * for a given latitude/longitude, forecast run, and forecast hour.
 *
 * HRRR is a NOAA/NCEP convection-allowing model with 3 km horizontal
 * resolution and hourly updates. It provides hourly forecast output
 * suitable for short-term severe weather analysis.
 *
 * Data source: NOAA/NCEP HRRR on AWS S3 (public, no API key required)
 *
 * This route proxies to the SHARPpy Python service which performs
 * GRIB2 decoding and returns decoded sounding levels.
 *
 * Endpoint: GET /api/sounding/hrrr?lat=35.23&lon=-97.46&run=2026122112&hour=3
 *
 * Returns sounding levels in the same format as the RAOB endpoint,
 * ready for consumption by the SHARPpy analysis service.
 */

const SHARPPY_SERVICE_URL = process.env.NEXT_PUBLIC_SHARPPY_SERVICE_URL || 'http://localhost:8000';

type HRRRLevel = {
  pressure: number;
  height: number;      // m AGL
  tempC: number;
  dwpc: number;
  windDirDeg: number;
  windSpdKt: number;
};

type SoundingResponse = {
  available: boolean;
  siteId?: string;
  siteName?: string;
  lat: number;
  lon: number;
  elevationM?: number;
  observedAt?: string;    // Model init time + forecast hour
  source: string;         // 'HRRR'
  levels: HRRRLevel[];
  error?: string;
};

/**
 * Find nearest HRRR grid point to given lat/lon.
 * HRRR CONUS grid: 0.03° resolution, approximately 3 km.
 * Latitude range: ~15°N to 55°N, Longitude: ~130°W to 60°W
 */
function findNearestGridPoint(lat: number, lon: number): { lat: number; lon: number } {
  // HRRR CONUS domain
  const latMin = 15.0;
  const latMax = 55.0;
  const lonMin = -130.0;
  const lonMax = -60.0;
  const resolution = 0.03; // degrees

  const clampedLat = Math.max(latMin, Math.min(latMax, lat));
  const clampedLon = Math.max(lonMin, Math.min(lonMax, lon));

  // Snap to grid
  const gridLat = Math.round((clampedLat - latMin) / resolution) * resolution + latMin;
  const gridLon = Math.round((clampedLon - lonMin) / resolution) * resolution + lonMin;

  return { lat: gridLat, lon: gridLon };
}

/**
 * Generate a valid HRRR run time closest to the given date.
 * HRRR runs at 00Z, 01Z, ..., 23Z (hourly).
 */
function getNearestHRRRRun(date: Date): string {
  const utcHour = date.getUTCHours();
  const dateStr = date.toISOString().slice(0, 8); // YYYYMMDD
  return `${dateStr}${String(utcHour).padStart(2, '0')}`;
}

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);

  const lat = parseFloat(searchParams.get('lat') || '');
  const lon = parseFloat(searchParams.get('lon') || '');
  const run = searchParams.get('run');      // Optional: YYYYMMDDHH
  const hour = parseInt(searchParams.get('hour') || '1'); // Forecast hour

  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) {
    return NextResponse.json(
      { available: false, error: 'Valid lat and lon are required' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  // Determine run time
  let runStr: string;
  if (run) {
    runStr = run;
  } else {
    const now = new Date();
    runStr = getNearestHRRRRun(now);
  }

  // Validate forecast hour
  const HRRR_FORECAST_HOURS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18];
  if (!Number.isFinite(hour) || hour < 0 || hour > 18 || !HRRR_FORECAST_HOURS.includes(hour)) {
    return NextResponse.json(
      { available: false, error: `Invalid forecast hour. Valid hours: ${HRRR_FORECAST_HOURS.join(', ')}` },
      { status: 400, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  try {
    // Call the SHARPpy Python service for HRRR data extraction
    const hrrrUrl = `${SHARPPY_SERVICE_URL}/api/sounding/hrrr?lat=${encodeURIComponent(lat.toString())}&lon=${encodeURIComponent(lon.toString())}&run=${encodeURIComponent(runStr)}&hour=${hour}`;
    
    const resp = await fetch(hrrrUrl, {
      method: 'GET',
      headers: { 'Accept': 'application/json' },
      cache: 'no-store',
      signal: AbortSignal.timeout(30_000),
    });

    if (!resp.ok) {
      throw new Error(`HRRR service returned ${resp.status}`);
    }

    const data = await resp.json();

    return NextResponse.json(data, {
      headers: {
        'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=600',
        'Access-Control-Allow-Origin': '*',
      },
    });
  } catch (err: any) {
    return NextResponse.json(
      { available: false, error: String(err?.message || err), source: 'HRRR' },
      { status: 502, headers: { 'Cache-Control': 'no-store' } }
    );
  }
}