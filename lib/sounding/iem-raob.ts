/**
 * IEM RAOB (Radiosonde Observations) client — real observed soundings.
 *
 * IEM moved its JSON API to https://iem.weather.im (the legacy
 * mesonet.agron.iastate.edu host 301-redirects there). Endpoints used:
 *   - /json/raob.py?ts=YYYYMMDDHHmm        ALL stations for one sounding cycle
 *   - /json/raob.py?station=X&ts=...       single-station fallback query
 *   - /geojson/network.py?network=RAOB     station index (names/coordinates)
 *
 * Provides real observed atmospheric soundings from the upper-air network.
 * No API key required; IEM materials are public domain (attribution
 * appreciated): https://mesonet.agron.iastate.edu/disclaimer.php
 */

export type RaobStation = {
  id: string;
  name: string;
  latitude: number;
  longitude: number;
  elevationM: number;
  state: string;
  country: string;
  wmoId?: string;
  icaoId?: string;
};

export type RaobObservation = {
  station: string;
  valid: string; // ISO 8601 UTC
  stationInfo: {
    id: string;
    name: string;
    latitude: number;
    longitude: number;
    elevationM: number;
    state: string;
    country: string;
  };
  profile: RaobLevel[];
};

export type RaobLevel = {
  pressureHpa: number;
  heightM: number;
  temperatureC: number | null;
  dewpointC: number | null;
  windDirectionDeg: number | null;
  windSpeedKts: number | null;
};

export type RaobTimestampsResponse = {
  station: string;
  timestamps: string[]; // ISO 8601 UTC, sorted descending
};

const IEM_RAOB_BASE = 'https://iem.weather.im/json/raob.py';
const IEM_ROSTER_URL = 'https://iem.weather.im/geojson/network.py?network=RAOB';

/**
 * Build an IEM raob.py `ts` query value: YYYYMMDDHHmm in UTC (12 digits).
 *
 * The current IEM API (iem.weather.im, which mesonet.agron.iastate.edu now
 * 301-redirects to) rejects timestamps containing an ISO 'T' separator or a
 * trailing 'Z'; it expects a compact UTC datetime. RAOB balloons launch at
 * 00Z and 12Z, so `hourUtc` is 0 or 12 and minutes are always '00'.
 * Example: iemRaobTs(new Date('2026-12-31T20:00:00Z'), 0) -> '202612310000'.
 */
export function iemRaobTs(date: Date, hourUtc: number): string {
  const y = date.getUTCFullYear();
  const mo = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  const h = String(hourUtc).padStart(2, '0');
  return `${y}${mo}${d}${h}00`;
}

// =============================================================================
// Cycle cache — one all-stations query per sounding cycle (00Z/12Z), shared by
// every station lookup, roster build, and timestamp scan for that cycle.
// =============================================================================

export type RaobCycle = {
  ts: string; // YYYYMMDDHHmm UTC
  valid: string | null; // ISO time of the cycle
  profiles: RaobObservation[];
  fetchedAt: number;
  ok: boolean;
};

const cycleCache = new Map<string, RaobCycle>();
// A populated cycle is ~1 MB; the cap comfortably covers a 7-day window (14
// cycles) plus the per-station lookups.
const CYCLE_CACHE_MAX_ENTRIES = 24;
const RECENT_CYCLE_TTL_MS = 10 * 60 * 1000; // recent cycle: data may still be arriving
const HISTORICAL_CYCLE_TTL_MS = 6 * 60 * 60 * 1000; // older cycles are immutable
const NEGATIVE_CACHE_TTL_MS = 2 * 60 * 1000; // failed lookups retry quickly
const RECENT_CYCLE_WINDOW_MS = 3 * 60 * 60 * 1000;

function cycleEpochMs(ts: string): number {
  if (!/^\d{12}$/.test(ts)) return NaN;
  return Date.UTC(
    Number(ts.slice(0, 4)), Number(ts.slice(4, 6)) - 1, Number(ts.slice(6, 8)),
    Number(ts.slice(8, 10)), Number(ts.slice(10, 12)),
  );
}

function tsToIso(ts: string): string {
  if (!/^\d{12}$/.test(ts)) return '';
  return `${ts.slice(0, 4)}-${ts.slice(4, 6)}-${ts.slice(6, 8)}T${ts.slice(8, 10)}:${ts.slice(10, 12)}:00Z`;
}

/** Station-id variants so OUN/KOUN and _ABR/KABR/ABR resolve to one station. */
function stationIdVariants(id: string): string[] {
  const u = String(id || '').toUpperCase().trim();
  if (!u) return [];
  const variants = new Set([u]);
  if (u.startsWith('_')) variants.add(u.slice(1));
  if (u.startsWith('K') && u.length === 4) variants.add(u.slice(1));
  if (!u.startsWith('K') && u.length === 3) variants.add(`K${u}`);
  return Array.from(variants);
}

export function sameRaobStation(a: string, b: string): boolean {
  const va = stationIdVariants(a);
  if (!va.length) return false;
  const vb = new Set(stationIdVariants(b));
  return va.some((x) => vb.has(x));
}

/**
 * Parse one IEM profile object. Missing measurements stay null — levels are
 * never interpolated, and the observation time falls back to the cycle time
 * (which IS the launch time) rather than "now".
 */
function parseRaobProfile(raw: any, fallbackTs?: string): RaobObservation | null {
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.profile)) return null;
  const station = String(raw.station ?? '').toUpperCase();
  return {
    station,
    valid: typeof raw.valid === 'string' && raw.valid ? raw.valid : tsToIso(fallbackTs ?? ''),
    stationInfo: {
      id: station,
      name: '',
      latitude: 0,
      longitude: 0,
      elevationM: 0,
      state: '',
      country: 'US',
    },
    profile: raw.profile
      .map((l: Record<string, unknown>) => ({
        pressureHpa: Number(l.pres ?? l.pressure) || 0,
        heightM: Number(l.hght ?? l.height) || 0,
        temperatureC: l.tmpc !== undefined && l.tmpc !== null ? Number(l.tmpc) : null,
        dewpointC: l.dwpc !== undefined && l.dwpc !== null ? Number(l.dwpc) : null,
        windDirectionDeg: l.drct !== undefined && l.drct !== null ? Number(l.drct) : null,
        windSpeedKts: l.sknt !== undefined && l.sknt !== null ? Number(l.sknt) : null,
      }))
      .filter((l: { pressureHpa: number; heightM: number }) => l.pressureHpa > 0 || l.heightM > 0),
  };
}

/** Bounded-concurrency map so a 14-cycle scan does not hammer IEM at once. */
async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T, index: number) => Promise<R>): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let index = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (index < items.length) {
      const i = index;
      index += 1;
      results[i] = await fn(items[i], i);
    }
  });
  await Promise.all(workers);
  return results;
}

/**
 * Fetch one sounding cycle — every station that launched at this 00Z/12Z time
 * — with a shared in-memory cache. One ~1 MB query answers every station
 * lookup for that cycle instead of one request per station.
 */
export async function fetchRaobCycle(ts: string): Promise<RaobCycle | null> {
  const cached = cycleCache.get(ts);
  if (cached) {
    const age = Date.now() - cached.fetchedAt;
    const ttl = cached.ok
      ? (Date.now() - cycleEpochMs(ts) < RECENT_CYCLE_WINDOW_MS ? RECENT_CYCLE_TTL_MS : HISTORICAL_CYCLE_TTL_MS)
      : NEGATIVE_CACHE_TTL_MS;
    if (age < ttl) return cached.ok ? cached : null;
  }
  try {
    const response = await fetch(`${IEM_RAOB_BASE}?ts=${encodeURIComponent(ts)}`, {
      headers: { Accept: 'application/json', 'User-Agent': 'MesoVortexWX/2.0' },
      signal: AbortSignal.timeout(30000),
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const data = await response.json();
    const rawProfiles = Array.isArray(data?.profiles) ? data.profiles : [];
    const profiles = rawProfiles
      .map((p: any) => parseRaobProfile(p, ts))
      .filter((p: RaobObservation | null): p is RaobObservation => Boolean(p && p.station));
    const cycle: RaobCycle = {
      ts,
      valid: profiles[0]?.valid || tsToIso(ts) || null,
      profiles,
      fetchedAt: Date.now(),
      ok: true,
    };
    cycleCache.set(ts, cycle);
    if (cycleCache.size > CYCLE_CACHE_MAX_ENTRIES) {
      const oldest = Array.from(cycleCache.entries()).sort((a, b) => a[1].fetchedAt - b[1].fetchedAt);
      for (const [key] of oldest.slice(0, cycleCache.size - CYCLE_CACHE_MAX_ENTRIES)) {
        cycleCache.delete(key);
      }
    }
    return cycle;
  } catch (error) {
    console.error(`[IEM RAOB] cycle ${ts} fetch failed:`, error);
    cycleCache.set(ts, { ts, valid: null, profiles: [], fetchedAt: Date.now(), ok: false });
    return null;
  }
}

/**
 * All 00Z/12Z cycle timestamps in (now - hoursBack, now], newest first.
 * hoursBack <= 0 means "latest": scan the last 30 h so the two most recent
 * cycles are always covered. Future cycles are excluded.
 */
export function soundingCyclesBetween(hoursBack: number): string[] {
  const spanMs = (hoursBack > 0 ? hoursBack : 30) * 3600 * 1000;
  const nowMs = Date.now();
  const out: string[] = [];
  const days = Math.ceil(spanMs / (24 * 3600 * 1000)) + 1;
  for (let dayOffset = 0; dayOffset <= days; dayOffset++) {
    const date = new Date(nowMs - dayOffset * 24 * 3600 * 1000);
    for (const hour of [12, 0]) {
      const ts = iemRaobTs(date, hour);
      const cycleMs = cycleEpochMs(ts);
      if (Number.isFinite(cycleMs) && cycleMs <= nowMs && nowMs - cycleMs <= spanMs) out.push(ts);
    }
  }
  return Array.from(new Set(out)).sort().reverse();
}

// =============================================================================
// Network roster (station index) + active-station roster
// =============================================================================

export type RosterEntry = {
  id: string;
  name: string;
  latitude: number;
  longitude: number;
  elevationM: number;
  state: string;
  country: string;
};

let rosterCache: { entries: Map<string, RosterEntry>; fetchedAt: number } | null = null;
const ROSTER_TTL_MS = 24 * 60 * 60 * 1000;

/**
 * IEM's RAOB network roster: names/coordinates for every station IEM indexes
 * for upper-air data. This is an INDEX, not a live list — it contains
 * historical and currently-inactive sites. Use fetchActiveRaobStations to
 * answer "who actually launched a sounding recently".
 */
export async function fetchRaobNetworkRoster(): Promise<Map<string, RosterEntry>> {
  if (rosterCache && Date.now() - rosterCache.fetchedAt < ROSTER_TTL_MS) return rosterCache.entries;
  try {
    const response = await fetch(IEM_ROSTER_URL, {
      headers: { Accept: 'application/json', 'User-Agent': 'MesoVortexWX/2.0' },
      signal: AbortSignal.timeout(20000),
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const data = await response.json();
    const entries = new Map<string, RosterEntry>();
    for (const f of data?.features || []) {
      const p = f?.properties || {};
      const id = String(p.sid || '').toUpperCase();
      const latitude = Number(f?.geometry?.coordinates?.[1]);
      const longitude = Number(f?.geometry?.coordinates?.[0]);
      if (!id || !Number.isFinite(latitude) || !Number.isFinite(longitude)) continue;
      entries.set(id, {
        id,
        name: String(p.sname || id),
        latitude,
        longitude,
        elevationM: Number(p.elevation ?? p.elev) || 0,
        state: String(p.state || ''),
        country: String(p.country || 'US'),
      });
    }
    rosterCache = { entries, fetchedAt: Date.now() };
    return entries;
  } catch (error) {
    console.error('[IEM RAOB] network roster fetch failed:', error);
    return rosterCache?.entries ?? new Map(); // serve stale rather than nothing
  }
}

function rosterLookup(roster: Map<string, RosterEntry>, id: string): RosterEntry | undefined {
  for (const v of stationIdVariants(id)) {
    const meta = roster.get(v);
    if (meta) return meta;
  }
  return undefined;
}

async function enrichObservation(obs: RaobObservation): Promise<RaobObservation> {
  const meta = rosterLookup(await fetchRaobNetworkRoster(), obs.station);
  if (!meta) return obs;
  return {
    ...obs,
    stationInfo: {
      id: meta.id,
      name: meta.name,
      latitude: meta.latitude,
      longitude: meta.longitude,
      elevationM: meta.elevationM,
      state: meta.state,
      country: meta.country,
    },
  };
}

export type ActiveRaobStation = {
  id: string;
  name: string;
  latitude: number;
  longitude: number;
  elevationM: number;
  state: string;
  country: string;
  valid: string; // ISO time of the latest sounding in the window
  levels: number; // levels in that latest profile
  times: string[]; // cycle ts values (newest first) where this station reported
};

export type ActiveRaobRosterResult = {
  stations: ActiveRaobStation[];
  cycles: string[]; // cycles scanned (answered; may be empty)
  activeCycles: string[]; // cycles that returned at least one profile
  failedCycles: string[]; // cycles that could not be fetched
  generatedAt: string;
};

/**
 * Stations that ACTUALLY reported a radiosonde profile in the given window.
 * A station appears iff IEM has a real profile for one of the cycle times in
 * range — surface stations, historical sites, and forecast profiles can never
 * appear here. Stations without roster coordinates are skipped rather than
 * plotted at an invented position.
 */
export async function fetchActiveRaobStations(hoursBack = 0): Promise<ActiveRaobRosterResult> {
  const cycles = soundingCyclesBetween(hoursBack);
  const [roster, cycleResults] = await Promise.all([
    fetchRaobNetworkRoster(),
    mapLimit(cycles, 5, (ts) => fetchRaobCycle(ts)),
  ]);

  type Merged = { latestValidMs: number; latest: RaobObservation | null; times: string[] };
  const merged = new Map<string, Merged>();
  const failedCycles: string[] = [];
  const activeCycles: string[] = [];

  cycles.forEach((ts, i) => {
    const cycle = cycleResults[i];
    if (!cycle) {
      failedCycles.push(ts);
      return;
    }
    if (cycle.profiles.length > 0) activeCycles.push(ts);
    for (const obs of cycle.profiles) {
      const id = obs.station.toUpperCase();
      if (!id) continue;
      const validMs = Date.parse(obs.valid) || cycleEpochMs(ts) || 0;
      const entry = merged.get(id) ?? { latestValidMs: 0, latest: null, times: [] };
      entry.times.push(ts);
      if (validMs > entry.latestValidMs) {
        entry.latestValidMs = validMs;
        entry.latest = obs;
      }
      merged.set(id, entry);
    }
  });

  const stations: ActiveRaobStation[] = [];
  merged.forEach((entry, id) => {
    if (!entry.latest) return;
    const meta = rosterLookup(roster, id);
    if (!meta) return; // cannot be plotted without real coordinates
    stations.push({
      id,
      name: meta.name,
      latitude: meta.latitude,
      longitude: meta.longitude,
      elevationM: meta.elevationM,
      state: meta.state,
      country: meta.country,
      valid: entry.latest.valid,
      levels: entry.latest.profile.length,
      times: entry.times.sort().reverse(),
    });
  });
  stations.sort((a, b) => Date.parse(b.valid) - Date.parse(a.valid) || a.id.localeCompare(b.id));

  return { stations, cycles, activeCycles, failedCycles, generatedAt: new Date().toISOString() };
}

const FALLBACK_STATIONS: RaobStation[] = [
  { id: 'OUN', name: 'Norman OK', latitude: 35.23, longitude: -97.46, elevationM: 357, state: 'OK', country: 'US', wmoId: '72357', icaoId: 'KOUN' },
  { id: 'LBF', name: 'North Platte NE', latitude: 41.13, longitude: -100.68, elevationM: 847, state: 'NE', country: 'US', wmoId: '72562', icaoId: 'KLBF' },
  { id: 'DDC', name: 'Dodge City KS', latitude: 37.76, longitude: -99.97, elevationM: 788, state: 'KS', country: 'US', wmoId: '72451', icaoId: 'KDDC' },
  { id: 'TOP', name: 'Topeka KS', latitude: 39.07, longitude: -95.63, elevationM: 269, state: 'KS', country: 'US', wmoId: '72456', icaoId: 'KTOP' },
  { id: 'AMA', name: 'Amarillo TX', latitude: 35.22, longitude: -101.71, elevationM: 1099, state: 'TX', country: 'US', wmoId: '72363', icaoId: 'KAMA' },
  { id: 'FWD', name: 'Fort Worth TX', latitude: 32.83, longitude: -97.3, elevationM: 167, state: 'TX', country: 'US', wmoId: '72249', icaoId: 'KFWD' },
  { id: 'SHV', name: 'Shreveport LA', latitude: 32.45, longitude: -93.83, elevationM: 77, state: 'LA', country: 'US', wmoId: '72248', icaoId: 'KSHV' },
  { id: 'JAN', name: 'Jackson MS', latitude: 32.32, longitude: -90.08, elevationM: 101, state: 'MS', country: 'US', wmoId: '72235', icaoId: 'KJAN' },
  { id: 'BMX', name: 'Birmingham AL', latitude: 33.18, longitude: -86.77, elevationM: 189, state: 'AL', country: 'US', wmoId: '72228', icaoId: 'KBMX' },
  { id: 'TLH', name: 'Tallahassee FL', latitude: 30.4, longitude: -84.33, elevationM: 37, state: 'FL', country: 'US', wmoId: '72214', icaoId: 'KTLH' },
  { id: 'MHX', name: 'Newport/Morehead City NC', latitude: 34.77, longitude: -76.88, elevationM: 5, state: 'NC', country: 'US', wmoId: '72306', icaoId: 'KMHX' },
  { id: 'GSO', name: 'Greensboro NC', latitude: 36.1, longitude: -79.95, elevationM: 266, state: 'NC', country: 'US', wmoId: '72317', icaoId: 'KGSO' },
  { id: 'LWX', name: 'Sterling VA', latitude: 38.97, longitude: -77.48, elevationM: 85, state: 'VA', country: 'US', wmoId: '72403', icaoId: 'KLWX' },
  { id: 'OKX', name: 'Upton NY', latitude: 40.87, longitude: -72.86, elevationM: 30, state: 'NY', country: 'US', wmoId: '72501', icaoId: 'KOKX' },
  { id: 'GYX', name: 'Gray ME', latitude: 43.88, longitude: -70.25, elevationM: 100, state: 'ME', country: 'US', wmoId: '72606', icaoId: 'KGYX' },
  { id: 'BUF', name: 'Buffalo NY', latitude: 42.93, longitude: -78.73, elevationM: 213, state: 'NY', country: 'US', wmoId: '72528', icaoId: 'KBUF' },
  { id: 'DTX', name: 'Detroit MI', latitude: 42.7, longitude: -83.4, elevationM: 198, state: 'MI', country: 'US', wmoId: '72632', icaoId: 'KDTX' },
  { id: 'GRR', name: 'Grand Rapids MI', latitude: 42.88, longitude: -85.55, elevationM: 239, state: 'MI', country: 'US', wmoId: '72639', icaoId: 'KGRR' },
  { id: 'ILN', name: 'Wilmington OH', latitude: 39.43, longitude: -83.82, elevationM: 326, state: 'OH', country: 'US', wmoId: '72425', icaoId: 'KILN' },
  { id: 'ILX', name: 'Lincoln IL', latitude: 40.15, longitude: -89.33, elevationM: 180, state: 'IL', country: 'US', wmoId: '72532', icaoId: 'KILX' },
  { id: 'DVN', name: 'Davenport IA', latitude: 41.62, longitude: -90.58, elevationM: 236, state: 'IA', country: 'US', wmoId: '72546', icaoId: 'KDVN' },
  { id: 'OAX', name: 'Omaha NE', latitude: 41.32, longitude: -96.37, elevationM: 340, state: 'NE', country: 'US', wmoId: '72553', icaoId: 'KOAX' },
  { id: 'ABR', name: 'Aberdeen SD', latitude: 45.45, longitude: -98.42, elevationM: 400, state: 'SD', country: 'US', wmoId: '72655', icaoId: 'KABR' },
  { id: 'BIS', name: 'Bismarck ND', latitude: 46.77, longitude: -100.75, elevationM: 509, state: 'ND', country: 'US', wmoId: '72764', icaoId: 'KBIS' },
  { id: 'TFX', name: 'Great Falls MT', latitude: 47.48, longitude: -111.37, elevationM: 1113, state: 'MT', country: 'US', wmoId: '72779', icaoId: 'KTFX' },
  { id: 'GGW', name: 'Glasgow MT', latitude: 48.22, longitude: -106.62, elevationM: 709, state: 'MT', country: 'US', wmoId: '72768', icaoId: 'KGGW' },
  { id: 'RIW', name: 'Riverton WY', latitude: 43.07, longitude: -108.47, elevationM: 1680, state: 'WY', country: 'US', wmoId: '72662', icaoId: 'KRIW' },
  { id: 'LKN', name: 'Elko NV', latitude: 40.74, longitude: -115.78, elevationM: 1592, state: 'NV', country: 'US', wmoId: '72587', icaoId: 'KLKN' },
  { id: 'REV', name: 'Reno NV', latitude: 39.5, longitude: -119.78, elevationM: 1344, state: 'NV', country: 'US', wmoId: '72583', icaoId: 'KREV' },
  { id: 'OAK', name: 'Oakland CA', latitude: 37.7, longitude: -122.22, elevationM: 5, state: 'CA', country: 'US', wmoId: '72493', icaoId: 'KOAK' },
  { id: 'MFR', name: 'Medford OR', latitude: 42.37, longitude: -122.87, elevationM: 402, state: 'OR', country: 'US', wmoId: '72597', icaoId: 'KMFR' },
  { id: 'SLE', name: 'Salem OR', latitude: 44.9, longitude: -123.0, elevationM: 61, state: 'OR', country: 'US', wmoId: '72694', icaoId: 'KSLE' },
  { id: 'OTX', name: 'Spokane WA', latitude: 47.68, longitude: -117.63, elevationM: 713, state: 'WA', country: 'US', wmoId: '72785', icaoId: 'KOTX' },
  { id: 'UIL', name: 'Quillayute WA', latitude: 47.93, longitude: -124.55, elevationM: 55, state: 'WA', country: 'US', wmoId: '72797', icaoId: 'KUIL' },
  { id: 'BOI', name: 'Boise ID', latitude: 43.47, longitude: -116.22, elevationM: 872, state: 'ID', country: 'US', wmoId: '72681', icaoId: 'KBOI' },
  { id: 'PIH', name: 'Pocatello ID', latitude: 42.92, longitude: -112.6, elevationM: 1356, state: 'ID', country: 'US', wmoId: '72576', icaoId: 'KPIH' },
  { id: 'TUS', name: 'Tucson AZ', latitude: 32.13, longitude: -110.93, elevationM: 798, state: 'AZ', country: 'US', wmoId: '72274', icaoId: 'KTUS' },
  { id: 'ABQ', name: 'Albuquerque NM', latitude: 35.05, longitude: -106.62, elevationM: 1619, state: 'NM', country: 'US', wmoId: '72365', icaoId: 'KABQ' },
  { id: 'SGF', name: 'Springfield MO', latitude: 37.24, longitude: -93.38, elevationM: 380, state: 'MO', country: 'US', wmoId: '72440', icaoId: 'KSGF' },
  { id: 'SLC', name: 'Salt Lake City UT', latitude: 40.78, longitude: -111.97, elevationM: 1288, state: 'UT', country: 'US', wmoId: '72572', icaoId: 'KSLC' },
  { id: 'DEN', name: 'Denver CO', latitude: 39.78, longitude: -104.87, elevationM: 1611, state: 'CO', country: 'US', wmoId: '72565', icaoId: 'KDEN' },
  { id: 'UNR', name: 'Rapid City SD', latitude: 44.07, longitude: -103.07, elevationM: 970, state: 'SD', country: 'US', wmoId: '72666', icaoId: 'KUNR' },
  { id: 'APX', name: 'Gaylord MI', latitude: 45.07, longitude: -84.72, elevationM: 424, state: 'MI', country: 'US', wmoId: '72637', icaoId: 'KAPX' },
  { id: 'GRB', name: 'Green Bay WI', latitude: 44.48, longitude: -88.13, elevationM: 209, state: 'WI', country: 'US', wmoId: '72645', icaoId: 'KGRB' },
  { id: 'MKX', name: 'Milwaukee WI', latitude: 42.97, longitude: -87.9, elevationM: 222, state: 'WI', country: 'US', wmoId: '72640', icaoId: 'KMKX' },
  { id: 'ARX', name: 'La Crosse WI', latitude: 43.82, longitude: -91.18, elevationM: 201, state: 'WI', country: 'US', wmoId: '72643', icaoId: 'KARX' },
  { id: 'PAH', name: 'Paducah KY', latitude: 37.07, longitude: -88.77, elevationM: 123, state: 'KY', country: 'US', wmoId: '72422', icaoId: 'KPAH' },
  { id: 'LZK', name: 'Little Rock AR', latitude: 34.73, longitude: -92.25, elevationM: 80, state: 'AR', country: 'US', wmoId: '72340', icaoId: 'KLZK' },
  { id: 'SHV', name: 'Shreveport LA', latitude: 32.45, longitude: -93.83, elevationM: 77, state: 'LA', country: 'US', wmoId: '72248', icaoId: 'KSHV' },
  { id: 'LCH', name: 'Lake Charles LA', latitude: 30.13, longitude: -93.22, elevationM: 4, state: 'LA', country: 'US', wmoId: '72240', icaoId: 'KLCH' },
  { id: 'JAN', name: 'Jackson MS', latitude: 32.32, longitude: -90.08, elevationM: 101, state: 'MS', country: 'US', wmoId: '72235', icaoId: 'KJAN' },
  { id: 'BMX', name: 'Birmingham AL', latitude: 33.18, longitude: -86.77, elevationM: 189, state: 'AL', country: 'US', wmoId: '72228', icaoId: 'KBMX' },
  { id: 'TLH', name: 'Tallahassee FL', latitude: 30.4, longitude: -84.33, elevationM: 37, state: 'FL', country: 'US', wmoId: '72214', icaoId: 'KTLH' },
  { id: 'TBW', name: 'Tampa Bay FL', latitude: 27.7, longitude: -82.4, elevationM: 6, state: 'FL', country: 'US', wmoId: '72211', icaoId: 'KTBW' },
  { id: 'MFL', name: 'Miami FL', latitude: 25.62, longitude: -80.38, elevationM: 3, state: 'FL', country: 'US', wmoId: '72202', icaoId: 'KMFL' },
  { id: 'KEY', name: 'Key West FL', latitude: 24.55, longitude: -81.75, elevationM: 2, state: 'FL', country: 'US', wmoId: '72201', icaoId: 'KEYW' },
];

/**
 * Cycle times (YYYYMMDDHHmm, newest first) at which a station actually
 * reported a sounding within the last `days` days. Derived from the shared
 * cycle cache — no per-timestamp probing.
 */
export async function fetchRaobTimestamps(stationId: string, days = 7): Promise<string[]> {
  try {
    const cycles = soundingCyclesBetween(days * 24);
    const results = await mapLimit(cycles, 5, (ts) => fetchRaobCycle(ts));
    const found: string[] = [];
    cycles.forEach((ts, i) => {
      const cycle = results[i];
      if (!cycle) return;
      if (cycle.profiles.some((p) => sameRaobStation(p.station, stationId))) found.push(ts);
    });
    return found; // soundingCyclesBetween() is already newest-first
  } catch (error) {
    console.error(`[IEM RAOB] timestamp scan failed for ${stationId}:`, error);
    return [];
  }
}

/**
 * Fetch a single RAOB sounding observation.
 *
 * Preferred path: the shared, cached all-stations cycle query — one fetch per
 * sounding cycle serves every station lookup for that cycle. Falls back to a
 * direct single-station query only when the cycle endpoint fails. When a
 * cycle answers and the station is absent from it, the result is an honest
 * null (no data for that cycle) — never a substituted profile.
 */
export async function fetchRaobObservation(
  stationId: string,
  timestamp: string // YYYYMMDDHHmm UTC
): Promise<RaobObservation | null> {
  const cycle = await fetchRaobCycle(timestamp);
  if (cycle) {
    const match = cycle.profiles.find((p) => sameRaobStation(p.station, stationId));
    return match ? enrichObservation(match) : null;
  }
  return fetchRaobObservationDirect(stationId, timestamp);
}

/** Legacy direct single-station query; kept as the outage fallback. */
async function fetchRaobObservationDirect(
  stationId: string,
  timestamp: string
): Promise<RaobObservation | null> {
  const url = `${IEM_RAOB_BASE}?station=${encodeURIComponent(stationId.toUpperCase())}&ts=${encodeURIComponent(timestamp)}`;

  try {
    const response = await fetch(url, {
      headers: { 'Accept': 'application/json', 'User-Agent': 'MesoVortexWX/2.0' },
      signal: AbortSignal.timeout(15000),
    });
    if (!response.ok) return null;
    const data = await response.json();

    if (!Array.isArray(data?.profiles) || !data.profiles.length) {
      return null;
    }

    const parsed = parseRaobProfile(data.profiles[0], timestamp);
    if (!parsed) return null;
    if (!parsed.station) parsed.station = stationId.toUpperCase();
    return enrichObservation(parsed);
  } catch (error) {
    console.error(`[IEM RAOB] Failed to fetch observation for ${stationId} at ${timestamp}:`, error);
    return null;
  }
}

/**
 * Fetch multiple recent observations for a station (latest 00Z and 12Z).
 */
export async function fetchRecentRaobObservations(stationId: string, maxDays = 7): Promise<RaobObservation[]> {
  const observations: RaobObservation[] = [];
  const now = new Date();

  for (let day = 0; day < maxDays; day++) {
    const date = new Date();
    date.setDate(date.getDate() - day);
    for (const hour of ['00', '12']) {
      const ts = iemRaobTs(date, Number(hour));
      const obs = await fetchRaobObservation(stationId, ts);
      if (obs) observations.push(obs);
    }
  }
  return observations;
}

/**
 * Find nearest RAOB station to a point.
 */
export function findNearestRaobStation(lat: number, lon: number): RaobStation | null {
  const stations = FALLBACK_STATIONS; // Use fallback for sync operation
  let nearest: RaobStation | null = null;
  let minDist = Infinity;

  for (const station of stations) {
    const dLat = station.latitude - lat;
    const dLon = station.longitude - lon;
    const dist = Math.hypot(dLat * 111, dLon * 111 * Math.cos(lat * Math.PI / 180));
    if (dist < minDist) {
      minDist = dist;
      nearest = station;
    }
  }
  return nearest;
}