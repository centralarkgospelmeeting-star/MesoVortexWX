import { NextResponse } from 'next/server';
import { resilientFetch } from '@/lib/recovery/resilience';

export const dynamic = 'force-dynamic';

/**
 * Phase 24 — nearest observed sounding for a point.
 *
 * IEM RAOB is the observed source: no key, real balloon profiles. A single
 * "nearest station" choice is not enough, because the closest RAOB site has not
 * necessarily launched today — the station may be offline, delayed, or simply
 * out of range of the point. The search therefore tries the closest stations in
 * order and reports which one answered and how far away it is, so the operator
 * knows how representative the profile is of their location.
 *
 * Phase 37C P0 — All upstream requests go through resilientFetch with
 * per-host backoff, stale-while-revalidate, request dedup, and bounded
 * retries. A single provider failure does not cascade.
 */

const RAOB_NETWORK = 'https://mesonet.agron.iastate.edu/geojson/network.py?network=RAOB';
const RAOB_PROFILE = 'https://mesonet.agron.iastate.edu/json/raob.py';

type Station = { sid: string; name: string; lat: number; lon: number; elevationM: number | null };

function distanceKm(lat: number, lon: number, s: Station): number {
  const rad = Math.PI / 180;
  const dLat = (s.lat - lat) * rad;
  const dLon = (s.lon - lon) * rad;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat * rad) * Math.cos(s.lat * rad) * Math.sin(dLon / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

/** Candidate synoptic times, most recent first. */
function candidateTimestamps(): string[] {
  const now = new Date();
  const out: string[] = [];
  for (let back = 0; back < 3; back += 1) {
    const day = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - back));
    for (const hour of [12, 0]) {
      const stamp = `${day.getUTCFullYear()}${String(day.getUTCMonth() + 1).padStart(2, '0')}${String(day.getUTCDate()).padStart(2, '0')}${String(hour).padStart(2, '0')}00`;
      out.push(stamp);
    }
  }
  return out;
}

const STATION_TRY_COUNT = 6;

export async function GET(req: Request) {
  const url = new URL(req.url);
  const lat = Number(url.searchParams.get('lat'));
  const lon = Number(url.searchParams.get('lon'));
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) {
    return NextResponse.json({ available: false, error: 'Valid lat and lon are required' }, { status: 400 });
  }

  try {
    // Fetch the RAOB station network with resilience.
    const networkResult = await resilientFetch(RAOB_NETWORK, {
      provider: 'IEM RAOB',
      host: 'mesonet.agron.iastate.edu',
      ttlMs: 300_000,
      staleTtlMs: 900_000,
      timeoutMs: 15_000,
      headers: { Accept: 'application/json' },
      parse: (body) => JSON.parse(body),
    });
    if (!networkResult.ok || !networkResult.data) {
      return NextResponse.json(
        {
          available: false,
          source: 'IEM RAOB',
          error: networkResult.error || `RAOB network unavailable (${networkResult.state})`,
          fetchedAt: new Date().toISOString(),
        },
        { headers: { 'Cache-Control': 'no-store' } }
      );
    }

    const network = networkResult.data;
    const stations: Station[] = (Array.isArray(network?.features) ? network.features : [])
      .map((f: any) => {
        const coords = f?.geometry?.coordinates;
        const sid = String(f?.properties?.sid || '').trim();
        return {
          sid,
          name: String(f?.properties?.sname || sid),
          lon: Number(coords?.[0]),
          lat: Number(coords?.[1]),
          elevationM: Number.isFinite(Number(f?.properties?.elev)) ? Number(f.properties.elev) : null,
        };
      })
      .filter((s: Station) => s.sid && Number.isFinite(s.lat) && Number.isFinite(s.lon));

    if (!stations.length) {
      throw new Error('No RAOB stations published');
    }

    const ranked = [...stations].sort((a, b) => distanceKm(lat, lon, a) - distanceKm(lat, lon, b)).slice(0, STATION_TRY_COUNT);

    // Phase 29E: freshest cycle first across ALL tried stations (previously
    // the nearest station's 2-day-old profile beat a fresher profile from
    // the second station).
    for (const ts of candidateTimestamps()) {
      for (const station of ranked) {
        const profileRes = await resilientFetch(`${RAOB_PROFILE}?ts=${ts}&station=${encodeURIComponent(station.sid)}`, {
          provider: 'IEM RAOB',
          host: 'mesonet.agron.iastate.edu',
          ttlMs: 60_000,
          staleTtlMs: 300_000,
          timeoutMs: 12_000,
          headers: { Accept: 'application/json', 'User-Agent': 'MesoVortexWX/2.0' },
          parse: (body) => JSON.parse(body),
        });

        if (!profileRes.ok || !profileRes.data) continue;

        const profile = Array.isArray(profileRes.data?.profiles)
          ? profileRes.data.profiles.find((p: any) => p?.profile?.length)
          : null;
        if (!profile) continue;

        return NextResponse.json(
          {
            available: true,
            source: 'IEM RAOB observed sounding',
            station: profile.station || station.sid,
            stationName: station.name,
            stationElevationM: station.elevationM,
            distanceKm: Math.round(distanceKm(lat, lon, station)),
            observedAt: profile.valid || null,
            ageHours:
              profile.valid && Number.isFinite(Date.parse(profile.valid))
                ? Math.round(((Date.now() - Date.parse(profile.valid)) / 3600000) * 10) / 10
                : null,
            levels: profile.profile,
            requested: { lat, lon },
          },
          { headers: { 'Cache-Control': 'no-store' } }
        );
      }
    }

    return NextResponse.json(
      {
        available: false,
        source: 'IEM RAOB',
        error: `DATA UNAVAILABLE - no recent observed profile at the ${ranked.length} closest stations (${ranked.map((s) => s.sid).join(', ')}). Balloon launches that have not published today give no profile to draw.`,
        station: ranked[0]?.sid,
        distanceKm: Math.round(distanceKm(lat, lon, ranked[0])),
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err: any) {
    return NextResponse.json({ available: false, source: 'IEM RAOB', error: String(err?.message || err) }, { status: 200 });
  }
}
