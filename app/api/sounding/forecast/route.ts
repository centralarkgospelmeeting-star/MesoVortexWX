import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

/**
 * Phase 24 — forecast sounding profile.
 *
 * The observed sounding path uses IEM RAOB (`/api/sounding/nearest`, no key).
 * The forecast path previously required `WEATHERPOWER_API_KEY`, so with no key
 * configured the panel could only ever say "NO SOUNDING PROFILE".
 *
 * This route reads a public, key-free model profile API (Open-Meteo) and maps
 * its pressure-level output to the same level shape the Skew-T/hodograph
 * consume. Nothing is interpolated into a sounding: temperature, dew point,
 * geopotential height and wind are the model's own values at each level. The
 * model is named in the response so the operator knows whose profile they are
 * reading.
 */

const PRESSURE_LEVELS = [1000, 975, 950, 925, 900, 875, 850, 825, 800, 775, 750, 700, 650, 600, 550, 500, 450, 400, 350, 300, 275, 250, 225, 200];
/** Model ids the public profile endpoint accepts. Anything else is rejected. */
const MODELS = ['gfs_seamless', 'icon_seamless', 'gem_global', 'ecmwf_ifs04'] as const;
type ModelId = typeof MODELS[number];

const MODEL_LABEL: Record<ModelId, string> = {
  gfs_seamless: 'GFS (seamless, public API)',
  icon_seamless: 'ICON (seamless, public API)',
  gem_global: 'GEM global (public API)',
  ecmwf_ifs04: 'ECMWF IFS 0.4° (public API)',
};

// Open-Meteo pressure-level wind_speed is km/h; convert to knots for the sounding.
const KMH_TO_KT = 0.5399568035;

function dewpointFromRh(tempC: number, rh: number): number {
  const gamma = Math.log((Math.max(1, Math.min(100, rh)) / 100)) + (17.62 * tempC) / (243.12 + tempC);
  return (243.12 * gamma) / (17.62 - gamma);
}

function levelValue(series: Record<string, number[]>, level: number, field: string, hourIndex: number): number | null {
  const values = series[`${field}_${level}hPa`];
  return Array.isArray(values) && Number.isFinite(values[hourIndex]) ? values[hourIndex] : null;
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const lat = Number(url.searchParams.get('lat'));
  const lon = Number(url.searchParams.get('lon'));
  const requestedValid = (url.searchParams.get('valid') || '').trim();
  const model = ((url.searchParams.get('model') || 'gfs_seamless') as ModelId);

  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) {
    return NextResponse.json(
      { available: false, error: 'DATA UNAVAILABLE - valid lat and lon are required for a forecast profile.' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } },
    );
  }
  if (!MODELS.includes(model)) {
    return NextResponse.json(
      { available: false, error: `DATA UNAVAILABLE - unsupported forecast model "${model}". Supported: ${MODELS.join(', ')}.` },
      { status: 400, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  const targetTime = requestedValid && Number.isFinite(Date.parse(requestedValid)) ? Date.parse(requestedValid) : Date.now();

  const search = new URL('https://api.open-meteo.com/v1/forecast');
  search.searchParams.set('latitude', lat.toFixed(4));
  search.searchParams.set('longitude', lon.toFixed(4));
  search.searchParams.set('models', model);
  search.searchParams.set('forecast_days', '2');
  search.searchParams.set('past_days', '1');
  search.searchParams.set('timezone', 'UTC');
  const variables = [
    'temperature',
    'dew_point',
    'geopotential_height',
    'relative_humidity',
    'wind_speed',
    'wind_direction',
  ].flatMap((field) => PRESSURE_LEVELS.map((level) => `${field}_${level}hPa`));
  search.searchParams.set('hourly', variables.join(','));

  const source = search.toString();

  try {
    const res = await fetch(source, { cache: 'no-store', signal: AbortSignal.timeout(25_000) });
    if (!res.ok) {
      const detail = await res.text().catch(() => '');
      return NextResponse.json(
        { available: false, error: `DATA UNAVAILABLE - forecast profile source returned HTTP ${res.status}${detail ? `: ${detail.slice(0, 160)}` : ''}.` },
        { status: 503, headers: { 'Cache-Control': 'no-store' } },
      );
    }
    const json = await res.json();
    const times: string[] = Array.isArray(json?.hourly?.time) ? json.hourly.time : [];
    if (!times.length) {
      return NextResponse.json(
        { available: false, error: 'DATA UNAVAILABLE - the forecast profile source returned no hourly axis.' },
        { status: 503, headers: { 'Cache-Control': 'no-store' } },
      );
    }
    let best = 0;
    let bestDelta = Number.POSITIVE_INFINITY;
    times.forEach((time, i) => {
      const delta = Math.abs(Date.parse(time) - targetTime);
      if (delta < bestDelta) { bestDelta = delta; best = i; }
    });
    const series = json.hourly as Record<string, number[]>;

    const levels: Array<Record<string, number | null>> = [];
    for (const level of PRESSURE_LEVELS) {
      const temp = levelValue(series, level, 'temperature', best);
      const raw = levelValue(series, level, 'dew_point', best);
      const rh = levelValue(series, level, 'relative_humidity', best);
      const dew = raw ?? (temp !== null && rh !== null ? Math.round(dewpointFromRh(temp, rh) * 10) / 10 : null);
      const speedKmh = levelValue(series, level, 'wind_speed', best);
      levels.push({
        pres: level,
        hght: levelValue(series, level, 'geopotential_height', best),
        tmpc: temp,
        dwpc: dew,
        drct: levelValue(series, level, 'wind_direction', best),
        // Public model wind speeds are km/h; convert once, at the source boundary.
        sknt: speedKmh === null ? null : Math.round(speedKmh * KMH_TO_KT),
      });
    }
    const usable = levels.filter((l) => l.tmpc !== null || l.dwpc !== null);
    if (!usable.length) {
      return NextResponse.json(
        { available: false, error: 'DATA UNAVAILABLE - the forecast profile returned no temperature or dew point at any pressure level.' },
        { status: 503, headers: { 'Cache-Control': 'no-store' } },
      );
    }

    return NextResponse.json(
      {
        available: true,
        source: `Model forecast profile — ${MODEL_LABEL[model]}`,
        model,
        station: 'MODEL PROFILE',
        observedAt: null,
        validAt: times[best],
        horizonHours: Math.round((Date.parse(times[best]) - Date.now()) / 3_600_000),
        levels,
        location: `${lat.toFixed(3)}, ${lon.toFixed(3)}`,
        requested: { lat, lon, valid: requestedValid || null },
        _meta: { source, product: 'Open-Meteo pressure-level profile', ok: true, model, validAt: times[best] },
      },
      { headers: { 'Cache-Control': 'public, s-maxage=600, stale-while-revalidate=1200', 'Access-Control-Allow-Origin': '*' } },
    );
  } catch (error) {
    return NextResponse.json(
      { available: false, error: `DATA UNAVAILABLE - forecast profile source unreachable: ${error instanceof Error ? error.message : String(error)}` },
      { status: 503, headers: { 'Cache-Control': 'no-store' } },
    );
  }
}