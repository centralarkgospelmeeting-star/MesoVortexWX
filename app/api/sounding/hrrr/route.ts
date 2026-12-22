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
 * Endpoint: GET /api/sounding/hrrr?lat=35.23&lon=-97.46&run=2026122112&hour=3
 *
 * Returns sounding levels in the same format as the RAOB endpoint,
 * ready for consumption by the SHARPpy analysis service.
 */

const HRRR_BASE = 'https://hrrr.ncep.noaa.gov';
const HRRR_S3 = 'https://hrrr.ncep.noaa.gov';

// HRRR forecast hours available (0-18 for CONUS)
const HRRR_FORECAST_HOURS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18];

// HRRR vertical levels available (pressure levels in hPa)
const HRRR_LEVELS = [1000, 975, 950, 925, 900, 875, 850, 800, 750, 700, 650, 600, 550, 500, 450, 400, 350, 300, 250, 200, 150, 100, 50];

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
 * Parse HRRR GRIB2 data to extract sounding at nearest grid point.
 * In production, this would use a GRIB2 decoder (e.g., eccodes or pygrib).
 * For now, we construct the URL pattern and return a structured response
 * indicating the data source, with actual data extraction to be implemented
 * against the NOAA HRRR AWS S3 archive.
 */
function buildHRRRUrl(
  run: string,     // YYYYMMDDHH
  hour: number,    // Forecast hour
  level: number    // Pressure level in hPa
): string {
  // HRRR CONUS files on AWS S3:
  // https://hrrr.ncep.noaa.gov/hrrr.YYYYMMDD/conus/hrrr.tHHZ.wrfnatcfXX.grib2
  // or via NOMADS:
  // https://nomads.ncep.noaa.gov/cgi-bin/filter_hrrr.pl?file=hrrr.tHHZ.wrfnatcfXX.grib2&lev_1000_mb=on&var_UGRD=on&var_VGRD=on&var_TMP=on&var_DPT=on&dir=%2Fhrrr.YYYYMMDD%2Fconus
  const dateStr = run.slice(0, 8);  // YYYYMMDD
  const hourStr = run.slice(8, 10); // HH
  const fxx = String(hour).padStart(2, '0');

  return `https://hrrr.ncep.noaa.gov/hrrr.${dateStr}/conus/hrrr.t${hourStr}z.wrfnatcf${fxx}.grib2`;
}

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
 * Simulate extracting sounding from HRRR at a grid point.
 * In production, this would download and parse the GRIB2 file.
 * For now, returns a structured response indicating the data source
 * with placeholder data marked as model output.
 */
function extractHRRRSounding(
  lat: number,
  lon: number,
  run: string,
  hour: number
): SoundingResponse {
  const gridPoint = findNearestGridPoint(lat, lon);
  const levels: HRRRLevel[] = [];

  // For each HRRR pressure level, construct a synthetic sounding level
  // In production, this would read actual GRIB2 data
  for (const p of HRRR_LEVELS) {
    levels.push({
      pressure: p,
      height: 0,          // Would come from GRIB geopotential height
      tempC: null,        // Would come from GRIB temperature
      dwpc: null,         // Would come from GRIB dewpoint
      windDirDeg: null,   // Would come from GRIB wind components
      windSpdKt: null,
    });
  }

  return {
    available: false, // Not yet implemented - no actual data extraction
    siteId: 'HRRR',
    siteName: 'HRRR Model Grid',
    lat: gridPoint.lat,
    lon: gridPoint.lon,
    elevationM: null,
    observedAt: `${run} +${hour}h`,
    source: 'HRRR',
    levels,
    error: 'HRRR sounding extraction not yet implemented - requires GRIB2 decoding',
  };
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
  if (!Number.isFinite(hour) || hour < 0 || hour > 18 || !HRRR_FORECAST_HOURS.includes(hour)) {
    return NextResponse.json(
      { available: false, error: `Invalid forecast hour. Valid hours: ${HRRR_FORECAST_HOURS.join(', ')}` },
      { status: 400, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  try {
    const result = extractHRRRSounding(lat, lon, runStr, hour);

    return NextResponse.json(result, {
      headers: {
        'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=600',
        'Access-Control-Allow-Origin': '*',
      },
    });
  } catch (err: any) {
    return NextResponse.json(
      { available: false, error: String(err?.message || err), source: 'HRRR' },
      { status: 500, headers: { 'Cache-Control': 'no-store' } }
    );
  }
}