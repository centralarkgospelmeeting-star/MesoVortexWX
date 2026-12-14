import { NextResponse } from 'next/server';
import { fetchLevel2Frame, deriveKdp, momentFor, type Level2Moment, type Level2Radial, type PolarMoment } from '../../../../lib/radar/level2-polar';
import { RADAR_SITES } from '../../../../lib/radar-config';
import { getRadarCapability } from '../../../../lib/radar/capability-matrix';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/**
 * Phase 18E XSEC restoration.
 *
 * The route previously sampled the reflectivity moment only, so a cross section
 * always showed reflectivity no matter which product the operator had selected.
 * It now samples the selected Level II moment, keeps the documented 4/3-earth
 * beam-height model, and reports which products actually carry data so the UI
 * can show an honest WORKING / PARTIAL / UNAVAILABLE status per product.
 */

type Point = { lon: number; lat: number };

const EARTH_KM = 6371.0088;
const EFFECTIVE_EARTH_KM = EARTH_KM * 4 / 3;
const MAX_RANGE_KM = 460;
const MAX_COLUMNS = 180;
const MAX_SWEEPS = 24;
const FT_PER_KM = 3280.839895;

/**
 * XSEC-supported products, in terms of the Level II moment they sample.
 * KDP is derived from the PHI moment exactly as the tile route derives it.
 */
const XSEC_PRODUCTS: Record<string, {
  moment: PolarMoment;
  label: string;
  unit: string;
  /** Numeric floor below which the value is not drawn. */
  displayFloor: number | null;
}> = {
  ref: { moment: 'sr_ref', label: 'Reflectivity', unit: 'dBZ', displayFloor: 5 },
  vel: { moment: 'sr_vel', label: 'Velocity', unit: 'm/s', displayFloor: null },
  cc: { moment: 'cc', label: 'Correlation Coefficient', unit: 'unitless', displayFloor: 0.5 },
  zdr: { moment: 'zdr', label: 'Differential Reflectivity', unit: 'dB', displayFloor: -8 },
  kdp: { moment: 'kdp', label: 'Specific Differential Phase', unit: '°/km', displayFloor: -2 },
  phi: { moment: 'phi', label: 'Differential Phase', unit: 'degrees', displayFloor: 10 },
  sw: { moment: 'sw', label: 'Spectrum Width', unit: 'm/s', displayFloor: 0 },
};

function finitePoint(value: unknown): value is Point {
  if (!value || typeof value !== 'object') return false;
  const point = value as Record<string, unknown>;
  return typeof point.lon === 'number' && Number.isFinite(point.lon) && Math.abs(point.lon) <= 180
    && typeof point.lat === 'number' && Number.isFinite(point.lat) && Math.abs(point.lat) <= 90;
}

function inverse(origin: Point, target: Point) {
  const rad = Math.PI / 180;
  const p1 = origin.lat * rad;
  const p2 = target.lat * rad;
  const dLat = (target.lat - origin.lat) * rad;
  const rawDLon = (target.lon - origin.lon) * rad;
  const dLon = ((rawDLon + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(p1) * Math.cos(p2) * Math.sin(dLon / 2) ** 2;
  const distanceKm = EARTH_KM * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  const y = Math.sin(dLon) * Math.cos(p2);
  const x = Math.cos(p1) * Math.sin(p2) - Math.sin(p1) * Math.cos(p2) * Math.cos(dLon);
  return { distanceKm, bearing: (Math.atan2(y, x) / rad + 360) % 360 };
}

/**
 * Beam height above radar level for a 4/3-effective-earth model.
 * This is a geometric estimate, not terrain-corrected AGL.
 */
function beamHeightKm(slantRangeKm: number, elevationDegrees: number) {
  const elevation = elevationDegrees * Math.PI / 180;
  return Math.sqrt(
    EFFECTIVE_EARTH_KM ** 2 + slantRangeKm ** 2
      + 2 * EFFECTIVE_EARTH_KM * slantRangeKm * Math.sin(elevation),
  ) - EFFECTIVE_EARTH_KM;
}

function interpolatePoint(a: Point, b: Point, fraction: number): Point {
  // Sample at equal great-circle distance intervals rather than linearly in
  // latitude/longitude, which does not preserve distance or bearing.
  const { distanceKm, bearing } = inverse(a, b);
  const angularDistance = (distanceKm / EARTH_KM) * fraction;
  const bearingRad = bearing * Math.PI / 180;
  const lat1 = a.lat * Math.PI / 180;
  const lon1 = a.lon * Math.PI / 180;
  const sinLat2 = Math.sin(lat1) * Math.cos(angularDistance)
    + Math.cos(lat1) * Math.sin(angularDistance) * Math.cos(bearingRad);
  const lat2 = Math.asin(Math.max(-1, Math.min(1, sinLat2)));
  const lon2 = lon1 + Math.atan2(
    Math.sin(bearingRad) * Math.sin(angularDistance) * Math.cos(lat1),
    Math.cos(angularDistance) - Math.sin(lat1) * Math.sin(lat2),
  );
  const lonDegrees = ((lon2 * 180 / Math.PI + 540) % 360) - 180;
  return { lon: lonDegrees, lat: lat2 * 180 / Math.PI };
}

function nearestRadial(radials: Level2Radial[], bearing: number): Level2Radial | undefined {
  let best: Level2Radial | undefined;
  let difference = Infinity;
  for (const radial of radials) {
    if (!Number.isFinite(radial.azimuth)) continue;
    const delta = Math.abs((radial.azimuth as number) - bearing);
    const wrapped = Math.min(delta, 360 - delta);
    if (wrapped < difference) { best = radial; difference = wrapped; }
  }
  return difference <= 1.1 ? best : undefined;
}

/** KDP values for a radial, cached so the 7-gate fit runs once per radial. */
const kdpCache = new WeakMap<Level2Radial, Map<number, Float32Array>>();
function kdpFor(radial: Level2Radial, gateSizeKm: number): Float32Array | null {
  const phase = radial.phi?.moment_data;
  if (!phase?.length) return null;
  let byGateSize = kdpCache.get(radial);
  if (!byGateSize) {
    byGateSize = new Map();
    kdpCache.set(radial, byGateSize);
  }
  const cached = byGateSize.get(gateSizeKm);
  if (cached) return cached;
  const derived = deriveKdp(phase, gateSizeKm);
  byGateSize.set(gateSizeKm, derived);
  return derived;
}

/**
 * Sample the selected moment for one radial at a slant range.
 * Returns the native unit of that moment, or null when the gate is absent.
 */
function momentValue(
  radial: Level2Radial,
  product: string,
  slantRangeKm: number,
  spec: typeof XSEC_PRODUCTS[string],
): number | null {
  const moment: Level2Moment | undefined = momentFor(radial, spec.moment);
  const data = moment?.moment_data;
  if (!data?.length) return null;
  const gateSizeKm = (moment?.gate_size && moment.gate_size > 0 ? moment.gate_size : 0.25);
  const firstGateKm = (moment?.first_gate && moment.first_gate > 0 ? moment.first_gate : 2.125);
  const gate = Math.round((slantRangeKm - firstGateKm) / gateSizeKm);
  if (gate < 0 || gate >= data.length) return null;
  if (spec.moment === 'kdp') {
    const derived = kdpFor(radial, gateSizeKm);
    const value = derived ? derived[gate] : Number.NaN;
    if (!Number.isFinite(value)) return null;
    // KDP outside the physically plausible range is noise, not signal.
    if (value < -10 || value > 20) return null;
    // Same polarimetric-quality gate the tile renderer uses: phase gradients in
    // poorly correlated gates are not physically meaningful.
    const rho = radial.rho?.moment_data?.[gate];
    if (rho == null || !Number.isFinite(rho) || rho < 0.8) return null;
    return value;
  }
  const value = data[gate];
  if (value == null || !Number.isFinite(value)) return null;
  // PHI below 10 degrees is clear air; the tile route masks it the same way.
  if (spec.moment === 'phi' && value < 10) return null;
  if (spec.displayFloor !== null && value < spec.displayFloor) return null;
  return value;
}

export async function POST(request: Request) {
  let body: any;
  try { body = await request.json(); } catch { return NextResponse.json({ error: 'Request body must be valid JSON.' }, { status: 400 }); }
  const siteId = typeof body?.site === 'string' ? body.site.toUpperCase() : '';
  const productKey = typeof body?.product === 'string' ? body.product.toLowerCase() : 'ref';
  const requestedTilt = typeof body?.tilt === 'string' || typeof body?.tilt === 'number' ? String(body.tilt) : null;
  const start = body?.start;
  const end = body?.end;
  const columns = Number.isInteger(body?.columns) ? Math.max(24, Math.min(MAX_COLUMNS, body.columns)) : 120;

  const spec = XSEC_PRODUCTS[productKey];
  if (!spec) {
    return NextResponse.json({
      error: `DATA UNAVAILABLE - XSEC supports ${Object.keys(XSEC_PRODUCTS).join(', ')}; "${productKey}" is not one of them.`,
      supportedProducts: Object.keys(XSEC_PRODUCTS),
    }, { status: 400 });
  }
  if (!finitePoint(start) || !finitePoint(end)) {
    return NextResponse.json({ error: 'Provide start and end points as { lon, lat } coordinates.' }, { status: 400 });
  }
  const site = RADAR_SITES.find((item) => item.network === 'NEXRAD' && (item.id === siteId || item.radarId === siteId || item.radarId === siteId.replace(/^K/, '')));
  if (!site) {
    // Level II is published for NEXRAD sites; TDWR has no public Level II here.
    const known = RADAR_SITES.find((item) => item.id === siteId || item.radarId === siteId);
    return NextResponse.json({
      error: known
        ? `DATA UNAVAILABLE - ${known.name} is a ${known.network} site; XSEC needs the public NEXRAD Level II feed.`
        : 'DATA UNAVAILABLE - Unknown radar site.',
    }, { status: 400 });
  }

  const length = inverse(start, end).distanceKm;
  if (length < 0.1 || length > 300) return NextResponse.json({ error: 'Cross-section line must be between 0.1 and 300 km.' }, { status: 400 });
  const fromRadarStart = inverse({ lon: site.lon, lat: site.lat }, start).distanceKm;
  const fromRadarEnd = inverse({ lon: site.lon, lat: site.lat }, end).distanceKm;
  if (Math.min(fromRadarStart, fromRadarEnd) > MAX_RANGE_KM || Math.max(fromRadarStart, fromRadarEnd) > MAX_RANGE_KM + length) {
    return NextResponse.json({ error: 'The selected transect is outside the supported 460 km radar range.' }, { status: 422 });
  }

  const bearingDegrees = inverse(start, end).bearing;

  try {
    const frame = await fetchLevel2Frame(site.id);
    const sweepEntries = frame.volume.listElevations().slice(0, MAX_SWEEPS);
    const sweeps = sweepEntries.map((elevationIndex: number, index: number) => {
      const radials = (frame.volume.data[elevationIndex] || [])
        .map((item: any) => item.record as Level2Radial | undefined)
        .filter((radial: Level2Radial | undefined): radial is Level2Radial => Boolean(radial && Number.isFinite(radial.azimuth) && Number.isFinite(radial.elevation_angle)))
        .sort((a: Level2Radial, b: Level2Radial) => (a.azimuth || 0) - (b.azimuth || 0));
      const angles = radials.map((radial) => radial.elevation_angle as number);
      const elevation = angles.length ? angles.reduce((sum: number, angle: number) => sum + angle, 0) / angles.length : null;
      // Phase 18E: sweeps with no data for the selected moment are dropped
      // rather than plotted as empty rows, so a product that only exists in some
      // elevation cuts reports the cuts it actually has.
      const hasMoment = radials.some((radial) => (momentFor(radial, spec.moment)?.moment_data?.length ?? 0) > 0);
      return { index, radials, elevation, hasMoment };
    }).filter((sweep: { radials: Level2Radial[]; elevation: number | null; hasMoment: boolean }) => sweep.elevation !== null && sweep.radials.length > 0 && sweep.hasMoment);
    if (!sweeps.length) {
      const cap = getRadarCapability(XSEC_PRODUCTS[productKey].moment === 'kdp' ? 'kdp' : productKey);
      return NextResponse.json({
        error: `DATA UNAVAILABLE - no ${spec.label} gates found in the ${site.radarId} Level II volume for this transect.`,
        product: productKey,
        availability: cap?.availability ?? 'UNAVAILABLE',
      }, { status: 502 });
    }

    const grid = sweeps.map((sweep: { radials: Level2Radial[]; elevation: number | null; index: number }) => {
      const values: Array<number | null> = [];
      const heightsFt: Array<number | null> = [];
      const rangesKm: Array<number | null> = [];
      for (let column = 0; column < columns; column++) {
        const point = interpolatePoint(start, end, column / (columns - 1));
        const { distanceKm, bearing } = inverse({ lon: site.lon, lat: site.lat }, point);
        if (distanceKm > MAX_RANGE_KM) { values.push(null); heightsFt.push(null); rangesKm.push(null); continue; }
        const radial = nearestRadial(sweep.radials, bearing);
        if (!radial) { values.push(null); heightsFt.push(null); rangesKm.push(null); continue; }
        const angle = radial.elevation_angle ?? sweep.elevation ?? 0;
        // Convert ground distance to beam slant range using the 4/3-earth model.
        const elevationRad = angle * Math.PI / 180;
        const groundAngle = distanceKm / EFFECTIVE_EARTH_KM;
        const denominator = Math.cos(elevationRad + groundAngle);
        if (denominator <= 0) { values.push(null); heightsFt.push(null); rangesKm.push(null); continue; }
        const slantRangeKm = EFFECTIVE_EARTH_KM * Math.sin(groundAngle) / denominator;
        const heightM = beamHeightKm(slantRangeKm, angle);
        values.push(momentValue(radial, productKey, slantRangeKm, spec));
        heightsFt.push(Number.isFinite(heightM) ? Math.round(heightM * FT_PER_KM) : null);
        rangesKm.push(Math.round(distanceKm * 10) / 10);
      }
      return {
        elevationDegrees: Number((sweep.elevation as number).toFixed(2)),
        values,
        reflectivityDbz: values,
        beamHeightFtAboveRadar: heightsFt,
        rangeKm: rangesKm,
      };
    });

    const valid = grid.reduce((sum: number, sweep: { values: Array<number | null> }) => sum + sweep.values.filter((v) => v !== null).length, 0);
    if (!valid) {
      return NextResponse.json({
        error: `No ${spec.label} gates intersected this transect. Move the line closer to the radar or try a different azimuth.`,
        product: productKey,
      }, { status: 502 });
    }

    // Nearest sweep to the operator's selected tilt, for marking in the UI.
    const selectedTilt = requestedTilt !== null && Number.isFinite(Number(requestedTilt)) ? Number(requestedTilt) : null;
    const nearestSweepIndex = selectedTilt === null
      ? null
      : grid.reduce((best: number | null, sweep: { elevationDegrees: number }, index: number) => {
        if (best === null) return index;
        return Math.abs(sweep.elevationDegrees - selectedTilt) < Math.abs(grid[best].elevationDegrees - selectedTilt) ? index : best;
      }, null);

    return NextResponse.json({
      site: site.id, siteName: site.name, scanTime: frame.time,
      source: 'NOAA NEXRAD Level II live volume (single radar)',
      liveOnly: true,
      product: productKey,
      productLabel: spec.label,
      unit: spec.unit,
      selectedTilt,
      nearestSweepIndex,
      transectSampling: 'GREAT_CIRCLE_EQUAL_DISTANCE',
      heightReference: 'ABOVE_RADAR_LEVEL',
      beamModel: '4/3_EARTH_EFFECTIVE_RADIUS',
      radarElevationFt: Math.round(site.elevation * 0.3048 * 10) / 10,
      bearingDegrees: Number(bearingDegrees.toFixed(1)),
      lengthKm: Number(length.toFixed(2)), columns,
      sweepsSampled: grid.length,
      note: `Each plotted value is a measured ${spec.label} gate (${spec.unit}) from the nearest available radial in an actual elevation sweep. Beam heights are 4/3-earth geometric estimates above radar level (radar elevation ${Math.round(site.elevation * 0.3048)} ft), not terrain-corrected AGL and not a gridded Cartesian volume; gaps are left blank rather than filled.`,
      sweeps: grid,
    }, { headers: { 'Cache-Control': 'no-store', 'X-MesoVortex-Source': 'NOAA-NEXRAD-Level-II' } });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unable to build cross section from the live Level II volume.';
    return NextResponse.json({ error: message, product: productKey }, { status: 502 });
  }
}