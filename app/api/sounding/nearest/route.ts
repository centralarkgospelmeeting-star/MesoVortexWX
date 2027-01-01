import { NextResponse } from 'next/server';
import { fetchRaobObservation, iemRaobTs } from '@/lib/sounding/iem-raob';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

// Try up to 6 nearest stations to find one with a recent sounding
// tries the closest stations in order until one has a recent sounding
const STATION_TRY_COUNT = 6;

/** Compute great-circle distance in km between two lat/lon points. */
function distanceKmCoords(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371;
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLon = (lon2 - lon1) * Math.PI / 180;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) * Math.sin((lon2 - lon1) * Math.PI / 180 / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

/** Compute distance from a point to a station object. */
function distanceKm(lat: number, lon: number, station: { lat: number; lon: number }): number {
  return distanceKmCoords(lat, lon, station.lat, station.lon);
}

/** Generate candidate timestamps for the last 3 days at 00Z and 12Z. */
function candidateTimestamps(): string[] {
  const timestamps: string[] = [];
  const now = new Date();
  for (let day = 0; day < 3; day++) {
    const date = new Date(now);
    date.setDate(date.getDate() - day);
    for (const hour of [12, 0]) {
      timestamps.push(iemRaobTs(date, hour));
    }
  }
  return timestamps;
}

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const lat = Number(searchParams.get('lat'));
  const lon = Number(searchParams.get('lon'));

  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) {
    return NextResponse.json(
      { error: 'Invalid lat/lon parameters' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  // Fetch RAOB stations from IEM geojson/network.py?network=RAOB
  let stations: Array<{ id: string; name: string; lat: number; lon: number; elevationM: number; state: string }> = [];
  try {
    const stationsRes = await fetch(
      'https://mesonet.agron.iastate.edu/geojson/network.py?network=RAOB',
      {
        headers: { Accept: 'application/json', 'User-Agent': 'MesoVortexWX/2.0' },
        signal: AbortSignal.timeout(15000),
      }
    );
    if (stationsRes.ok) {
      const data = await stationsRes.json();
      stations = (data?.features || [])
        .filter((f: any) => f.geometry?.type === 'Point' && f.properties?.sid)
        .map((f: any) => ({
          id: String(f.properties.sid).toUpperCase(),
          name: f.properties.sname || f.properties.sid,
          lat: Number(f.geometry.coordinates[1]),
          lon: Number(f.geometry.coordinates[0]),
          elevationM: Number(f.properties.elevation ?? f.properties.elev) || 0,
          state: f.properties.state || '',
        }))
        .filter((s: any) => s.lat && s.lon && s.id);
    }
  } catch {
    // Fallback to known major US RAOB stations if the API is unavailable
  }

  if (!stations.length) {
    return NextResponse.json(
      { error: 'No RAOB stations available' },
      { status: 503, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  // Rank stations by distance
  const ranked: Array<{ id: string; name: string; lat: number; lon: number; elevationM: number; state: string; distanceKm: number }> = stations
    .map((station) => ({
      ...station,
      distanceKm: distanceKmCoords(lat, lon, station.lat, station.lon),
    }))
    .sort((a, b) => a.distanceKm - b.distanceKm);

  // Try the nearest stations for each cycle, newest cycle first. The attempt
  // budget is PER CYCLE: a cycle where the nearest stations have no data yet
  // must not exhaust the search before older cycles are tried. Cycle fetches
  // are cached server-side, so the multi-cycle scan is cheap.
  let observation = null;
  for (const ts of candidateTimestamps()) {
    let tried = 0;
    for (const station of ranked) {
      if (tried >= STATION_TRY_COUNT) break;
      tried += 1;
      const obs = await fetchRaobObservation(station.id, ts);
      if (obs) {
        observation = obs;
        break;
      }
    }
    if (observation) break;
  }

  if (!observation) {
    return NextResponse.json(
      { available: false, station: ranked[0]?.id, distanceKm: ranked[0]?.distanceKm ? Math.round(ranked[0].distanceKm * 10) / 10 : null, error: 'No recent sounding available' },
      { status: 404, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  // Use pre-calculated distance
  const stationDistanceKm = ranked.find(s => s.id === observation.station)?.distanceKm || 0;
  const station = ranked.find(s => s.id === observation.station) || ranked[0];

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

  // Calculate age in hours
  const observedAt = new Date(observation.valid).getTime();
  const ageHours = Math.round((Date.now() - observedAt) / 3600000);

  return NextResponse.json({
    available: true,
    station: observation.station,
    source: 'IEM RAOB',
    observedAt: observation.valid,
    validAt: observation.valid,
    ageHours: ageHours,
    location: station.name || observation.stationInfo.name || observation.station,
    levels: levels.map(l => ({
      pres: l.pres,
      hght: l.hght,
      tmpc: l.tmpc,
      dwpc: l.dwpc,
      drct: l.drct,
      sknt: l.sknt,
    })),
    stationInfo: {
      ...observation.stationInfo,
      id: station.id,
      name: station.name || observation.stationInfo.name,
      latitude: station.lat,
      longitude: station.lon,
      elevationM: station.elevationM || observation.stationInfo.elevationM,
      state: station.state || observation.stationInfo.state,
    },
    distanceKm: Math.round(distanceKm(lat, lon, station)),
    _meta: {
      fetchedAt: new Date().toISOString(),
      source: 'https://mesonet.agron.iastate.edu/json/raob.py',
      ok: true,
      product: 'IEM RAOB observed sounding',
      station: observation.station,
    },
  }, {
    headers: {
      'Cache-Control': 'public, max-age=300, stale-while-revalidate=900',
    },
  });
}