/**
 * Nearest verified weather observation for a camera popup (§17).
 *
 * Sources, in coverage order:
 *   - AviationWeather.gov METAR (US/AK/HI/PR) — official aviation obs.
 *   - ECCC MSC GeoMet SWOB realtime (Canada) — official surface obs with
 *     per-variable QA flags (100 = good in the sample verified 2026-12-31).
 *   - SMN/CONAGUA SIVEA EMA network (Mexico) — official automatic stations
 *     plus per-variable endpoints (temperatura/viento share ?per=T30).
 *
 * QC classes (§16): Verified = official source, age ≤ 2 h; Provisional =
 * official source, age ≤ 6 h. Anything else is not returned at all — the
 * popup shows nothing rather than stale data dressed as current.
 *
 * Every result is explicitly a NEARBY station observation with its distance
 * and observation time; it is never presented as a measurement taken at the
 * camera. Missing variables stay null.
 */

import { cachedProxyFetch } from '@/lib/cameras/proxy-cache';

export type NearbyWeather = {
  available: true;
  source: 'METAR (AviationWeather.gov)' | 'SWOB (ECCC GeoMet)' | 'SMN EMA (CONAGUA)';
  stationId: string;
  stationName: string;
  distanceKm: number;
  latitude: number;
  longitude: number;
  observedAt: string; // ISO UTC
  ageMinutes: number;
  qc: 'Verified' | 'Provisional';
  tempC: number | null;
  dewpointC: number | null;
  humidityPct: number | null;
  windDirDeg: number | null;
  windKts: number | null;
  gustKts: number | null;
  pressureHpa: number | null;
  precipMm: number | null;
};

export type NearbyWeatherResult = NearbyWeather | { available: false; reason: string };

const MAX_DISTANCE_KM = 150;
const MAX_AGE_MS = 6 * 3600 * 1000;

function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function num(v: unknown): number | null {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function qcFor(observedAtMs: number): 'Verified' | 'Provisional' | null {
  const age = Date.now() - observedAtMs;
  if (age < 0 || age > MAX_AGE_MS) return null;
  return age <= 2 * 3600 * 1000 ? 'Verified' : 'Provisional';
}

async function fetchJsonCached(url: string, provider: string, ttlMs = 5 * 60_000): Promise<any> {
  const result = await cachedProxyFetch(url, {
    provider,
    ttlMs,
    staleTtlMs: 20 * 60_000,
    timeoutMs: 20_000,
    headers: {
      Accept: 'application/json',
      'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36',
    },
    responseType: 'text',
  });
  if (!result.ok) throw new Error(result.error || 'upstream unavailable');
  return JSON.parse(result.body as string);
}

// ---------------------------------------------------------------------------
// METAR (AWC)
// ---------------------------------------------------------------------------
async function nearestMetar(lat: number, lon: number): Promise<NearbyWeather | null> {
  const d = 0.75;
  // Round to 4 decimals: AWC rejects float-artifact precision (400).
  const r4 = (n: number) => Math.round(n * 10000) / 10000;
  const bbox = `${r4(lat - d)},${r4(lon - d)},${r4(lat + d)},${r4(lon + d)}`;
  const data = await fetchJsonCached(
    `https://aviationweather.gov/api/data/metar?format=geojson&bbox=${encodeURIComponent(bbox)}&hours=3`,
    'AWC METAR',
  );
  let best: NearbyWeather | null = null;
  for (const f of Array.isArray(data?.features) ? data.features : []) {
    const coords = f?.geometry?.coordinates;
    const p = f?.properties || {};
    if (!Array.isArray(coords) || coords.length < 2) continue;
    const dist = haversineKm(lat, lon, Number(coords[1]), Number(coords[0]));
    if (dist > MAX_DISTANCE_KM || (best && dist >= best.distanceKm)) continue;
    const obsMs = Date.parse(p.obsTime || '');
    const qc = Number.isFinite(obsMs) ? qcFor(obsMs) : null;
    if (!qc) continue;
    best = {
      available: true,
      source: 'METAR (AviationWeather.gov)',
      stationId: String(p.id || ''),
      stationName: String(p.site || p.id || ''),
      distanceKm: Math.round(dist * 10) / 10,
      latitude: Number(coords[1]),
      longitude: Number(coords[0]),
      observedAt: p.obsTime,
      ageMinutes: Math.round((Date.now() - obsMs) / 60000),
      qc,
      tempC: num(p.temp),
      dewpointC: num(p.dewp),
      humidityPct: null, // AWC geojson does not carry RH directly
      windDirDeg: num(p.wdir),
      windKts: num(p.wspd),
      gustKts: num(p.wgst),
      pressureHpa: num(p.altim),
      precipMm: null,
    };
  }
  return best;
}

// ---------------------------------------------------------------------------
// SWOB (ECCC GeoMet) — Canada
// ---------------------------------------------------------------------------
async function nearestSwob(lat: number, lon: number): Promise<NearbyWeather | null> {
  const d = 0.5;
  const r4 = (n: number) => Math.round(n * 10000) / 10000;
  const bbox = `${r4(lon - d)},${r4(lat - d)},${r4(lon + d)},${r4(lat + d)}`;
  const end = new Date();
  const start = new Date(end.getTime() - 3 * 3600 * 1000);
  const fmt = (dt: Date) => dt.toISOString().replace(/\.\d{3}Z$/, 'Z');
  const url =
    `https://api.weather.gc.ca/collections/swob-realtime/items?bbox=${encodeURIComponent(bbox)}` +
    `&datetime=${encodeURIComponent(`${fmt(start)}/${fmt(end)}`)}&limit=1000&f=json`;
  const data = await fetchJsonCached(url, 'ECCC GeoMet SWOB');
  const byStation = new Map<string, any>();
  for (const f of Array.isArray(data?.features) ? data.features : []) {
    const p = f?.properties || {};
    const id = String(p['stn_nam-value'] || p['tc_id-value'] || '');
    if (!id) continue;
    const cur = byStation.get(id);
    if (!cur || String(p.obs_date_tm || '') > String(cur.properties?.obs_date_tm || '')) {
      byStation.set(id, f);
    }
  }
  let best: NearbyWeather | null = null;
  byStation.forEach((f, stationKey) => {
    const coords = f?.geometry?.coordinates;
    const p = f?.properties || {};
    if (!Array.isArray(coords) || coords.length < 2) return;
    const dist = haversineKm(lat, lon, Number(coords[1]), Number(coords[0]));
    if (dist > MAX_DISTANCE_KM || (best && dist >= best.distanceKm)) return;
    const obsMs = Date.parse(p.obs_date_tm || '');
    const qc = Number.isFinite(obsMs) ? qcFor(obsMs) : null;
    if (!qc) return;
    const kmhToKt = (v: unknown) => {
      const n = num(v);
      return n === null ? null : Math.round((n * 0.539957) * 10) / 10;
    };
    best = {
      available: true,
      source: 'SWOB (ECCC GeoMet)',
      stationId: String(p['tc_id-value'] || p['msc_id-value'] || stationKey),
      stationName: String(p['stn_nam-value'] || ''),
      distanceKm: Math.round(dist * 10) / 10,
      latitude: Number(coords[1]),
      longitude: Number(coords[0]),
      observedAt: p.obs_date_tm,
      ageMinutes: Math.round((Date.now() - obsMs) / 60000),
      qc,
      tempC: num(p.air_temp),
      dewpointC: num(p.dwpt_temp),
      humidityPct: num(p.rel_hum),
      windDirDeg: num(p.avg_wnd_dir_10m_pst10mts),
      windKts: kmhToKt(p.avg_wnd_spd_10m_pst10mts),
      gustKts: kmhToKt(p.max_wnd_spd_10m_pst10mts),
      pressureHpa: num(p.stn_pres),
      precipMm: num(p.pcpn_amt_pst1hr),
    };
  });
  return best;
}

// ---------------------------------------------------------------------------
// SMN EMA (Mexico, SIVEA) — station index + per-variable endpoints
// ---------------------------------------------------------------------------
const SMN_BASE = 'https://smn.conagua.gob.mx/tools/GUI/sivea_v3/php';

async function nearestSmn(lat: number, lon: number): Promise<NearbyWeather | null> {
  const stations = await fetchJsonCached(`${SMN_BASE}/getTodasEstaciones.php`, 'SMN EMA stations', 15 * 60_000);
  if (!Array.isArray(stations)) return null;
  let nearest: any = null;
  let nearestDist = Infinity;
  for (const s of stations) {
    const slat = num(s.latitud);
    const slon = num(s.longitud);
    if (slat === null || slon === null) continue;
    const dist = haversineKm(lat, lon, slat, slon);
    if (dist < nearestDist) {
      nearestDist = dist;
      nearest = s;
    }
  }
  if (!nearest || nearestDist > MAX_DISTANCE_KM) return null;

  const byStation = async (file: string) => {
    try {
      const rows = await fetchJsonCached(`${SMN_BASE}/${file}?per=T30`, `SMN ${file}`, 5 * 60_000);
      if (!Array.isArray(rows)) return null;
      return rows.find((r: any) => String(r.estacion_m) === String(nearest.estacion_m)) || null;
    } catch {
      return null;
    }
  };
  const [temp, wind] = await Promise.all([byStation('getTemperatura.php'), byStation('getViento.php')]);
  const obsRaw = temp?.fecha_utc || wind?.fecha_utc || nearest.fecha_local;
  // SMN fecha_utc is "YYYY-MM-DD HH:MM:SS" in UTC; fecha_local is local time (no TZ) — only use UTC when present.
  const obsMs = temp?.fecha_utc ? Date.parse(String(temp.fecha_utc).replace(' ', 'T') + 'Z') : NaN;
  const qc = Number.isFinite(obsMs) ? qcFor(obsMs) : null;
  if (!qc) return null;
  return {
    available: true,
    source: 'SMN EMA (CONAGUA)',
    stationId: String(nearest.estacion_m || ''),
    stationName: String(nearest.nombre_estacion || ''),
    distanceKm: Math.round(nearestDist * 10) / 10,
    latitude: num(nearest.latitud) as number,
    longitude: num(nearest.longitud) as number,
    observedAt: String(obsRaw),
    ageMinutes: Math.round((Date.now() - obsMs) / 60000),
    qc,
    tempC: num(temp?.temperatura),
    dewpointC: null,
    humidityPct: null,
    windDirDeg: num(wind?.direccion),
    windKts: num(wind?.velocidad),
    gustKts: num(wind?.racha),
    pressureHpa: null,
    precipMm: null,
  };
}

// ---------------------------------------------------------------------------
export async function fetchNearestWeather(lat: number, lon: number): Promise<NearbyWeatherResult> {
  const attempts: Array<() => Promise<NearbyWeather | null>> = [];
  attempts.push(() => nearestMetar(lat, lon));
  if (lat >= 45) attempts.push(() => nearestSwob(lat, lon));
  if (lat <= 33) attempts.push(() => nearestSmn(lat, lon));

  const settled = await Promise.allSettled(attempts.map((fn) => fn()));
  const candidates = settled
    .filter((s): s is PromiseFulfilledResult<NearbyWeather | null> => s.status === 'fulfilled')
    .map((s) => s.value)
    .filter((v): v is NearbyWeather => Boolean(v))
    .sort((a, b) => a.distanceKm - b.distanceKm);

  if (!candidates.length) {
    return { available: false, reason: 'No verified observation within 150 km in the last 6 hours' };
  }
  return candidates[0];
}
