/**
 * Phase 31C - Vertical storm structure profile.
 *
 * GET /api/radar/vertical-profile?site=…&lon=…&lat=…
 *
 * Samples every elevation sweep of the live Level II volume at a single
 * point, returning reflectivity, velocity, correlation coefficient and
 * differential reflectivity for each sweep. This produces a vertical
 * slice (ground → mid-levels → upper levels) at the requested location
 * so operators can understand storm structure without manually changing
 * tilts repeatedly.
 *
 * Only real Level II gates are sampled. Missing values are null.
 * No synthetic profiles are fabricated.
 */
import { NextResponse } from 'next/server';
import { fetchLevel2Frame, momentFor, type Level2Radial, type Level2Moment } from '../../../../lib/radar/level2-polar';
import { RADAR_SITES } from '../../../../lib/radar-config';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const EARTH_KM = 6371.0088;
const EFFECTIVE_EARTH_KM = EARTH_KM * 4 / 3;
const MAX_RANGE_KM = 460;
const MAX_SWEEPS = 24;
const FT_PER_KM = 3280.839895;

const PRODUCTS: Array<{ key: string; moment: string; label: string; unit: string }> = [
  { key: 'ref', moment: 'sr_ref', label: 'Reflectivity', unit: 'dBZ' },
  { key: 'vel', moment: 'sr_vel', label: 'Velocity', unit: 'm/s' },
  { key: 'cc', moment: 'cc', label: 'Correlation Coefficient', unit: 'unitless' },
  { key: 'zdr', moment: 'zdr', label: 'Differential Reflectivity', unit: 'dB' },
];

function finitePoint(value: unknown): value is { lon: number; lat: number } {
  if (!value || typeof value !== 'object') return false;
  const p = value as Record<string, unknown>;
  return typeof p.lon === 'number' && Number.isFinite(p.lon) && Math.abs(p.lon) <= 180
    && typeof p.lat === 'number' && Number.isFinite(p.lat) && Math.abs(p.lat) <= 90;
}

function inverse(origin: { lon: number; lat: number }, target: { lon: number; lat: number }) {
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

function beamHeightKm(slantRangeKm: number, elevationDegrees: number) {
  const elevation = elevationDegrees * Math.PI / 180;
  return Math.sqrt(
    EFFECTIVE_EARTH_KM ** 2 + slantRangeKm ** 2
      + 2 * EFFECTIVE_EARTH_KM * slantRangeKm * Math.sin(elevation),
  ) - EFFECTIVE_EARTH_KM;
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

function momentValue(
  radial: Level2Radial,
  momentName: string,
  slantRangeKm: number,
): number | null {
  const moment: Level2Moment | undefined = momentFor(radial, momentName as any);
  const data = moment?.moment_data;
  if (!data?.length) return null;
  const gateSizeKm = (moment?.gate_size && moment.gate_size > 0 ? moment.gate_size : 0.25);
  const firstGateKm = (moment?.first_gate && moment.first_gate > 0 ? moment.first_gate : 2.125);
  const gate = Math.round((slantRangeKm - firstGateKm) / gateSizeKm);
  if (gate < 0 || gate >= data.length) return null;
  const value = data[gate];
  if (value == null || !Number.isFinite(value)) return null;
  return value;
}

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const siteId = typeof params.get('site') === 'string' ? params.get('site')!.toUpperCase() : '';
  const lon = Number(params.get('lon'));
  const lat = Number(params.get('lat'));

  if (!siteId || !Number.isFinite(lon) || !Number.isFinite(lat) || Math.abs(lon) > 180 || Math.abs(lat) > 90) {
    return NextResponse.json({ error: 'Provide site, lon and lat parameters.' }, { status: 400 });
  }

  const site = RADAR_SITES.find((item) => item.network === 'NEXRAD' && (item.id === siteId || item.radarId === siteId || item.radarId === siteId.replace(/^K/, '')));
  if (!site) {
    const known = RADAR_SITES.find((item) => item.id === siteId || item.radarId === siteId);
    return NextResponse.json({
      error: known
        ? `${known.name} is a ${known.network} site; vertical profile needs the public NEXRAD Level II feed.`
        : 'Unknown radar site.',
    }, { status: 400 });
  }

  const target = { lon, lat };
  const fromRadar = inverse({ lon: site.lon, lat: site.lat }, target);
  if (fromRadar.distanceKm > MAX_RANGE_KM) {
    return NextResponse.json({
      error: `Point is ${fromRadar.distanceKm.toFixed(0)} km from ${site.radarId}; supported range is 460 km.`,
    }, { status: 422 });
  }

  try {
    const frame = await fetchLevel2Frame(site.id);
    const sweepEntries = frame.volume.listElevations().slice(0, MAX_SWEEPS);

    const levels = sweepEntries.map((elevationIndex: number) => {
      const radials = (frame.volume.data[elevationIndex] || [])
        .map((item: any) => item.record as Level2Radial | undefined)
        .filter((radial: Level2Radial | undefined): radial is Level2Radial => Boolean(radial && Number.isFinite(radial.azimuth) && Number.isFinite(radial.elevation_angle)))
        .sort((a: Level2Radial, b: Level2Radial) => (a.azimuth || 0) - (b.azimuth || 0));

      const angles = radials.map((r) => r.elevation_angle as number);
      const elevation = angles.length ? angles.reduce((sum, angle) => sum + angle, 0) / angles.length : null;
      if (elevation === null) return null;

      const radial = nearestRadial(radials, fromRadar.bearing);
      if (!radial) return null;

      const angle = radial.elevation_angle ?? elevation;
      const elevationRad = angle * Math.PI / 180;
      const groundAngle = fromRadar.distanceKm / EFFECTIVE_EARTH_KM;
      const denominator = Math.cos(elevationRad + groundAngle);
      if (denominator <= 0) return null;
      const slantRangeKm = EFFECTIVE_EARTH_KM * Math.sin(groundAngle) / denominator;
      const heightM = beamHeightKm(slantRangeKm, angle);
      const heightFt = Number.isFinite(heightM) ? Math.round(heightM * FT_PER_KM) : null;

      const sampled: Record<string, number | null> = {};
      for (const p of PRODUCTS) {
        sampled[p.key] = momentValue(radial, p.moment, slantRangeKm);
      }

      return {
        sweep: elevationIndex,
        elevationDegrees: Number(elevation.toFixed(2)),
        heightFtAboveRadar: heightFt,
        heightKmAboveRadar: heightFt != null ? Number((heightFt / 3280.839895).toFixed(2)) : null,
        rangeKm: Number(fromRadar.distanceKm.toFixed(1)),
        slantRangeKm: Number(slantRangeKm.toFixed(1)),
        tiltDegrees: Number(angle.toFixed(2)),
        values: sampled,
        hasData: Object.values(sampled).some((v) => v !== null),
      };
    }).filter((l): l is NonNullable<typeof l> => l !== null);

    const levelsWithData = levels.filter((l) => l.hasData);
    if (levelsWithData.length === 0) {
      return NextResponse.json({
        error: `No Level II gates intersected this point at ${site.radarId}.`,
        site: site.id,
      }, { status: 502 });
    }

    return NextResponse.json({
      site: site.id,
      siteName: site.name,
      scanTime: frame.time,
      source: 'NOAA NEXRAD Level II live volume (single radar)',
      point: { lon, lat },
      rangeKm: Number(fromRadar.distanceKm.toFixed(1)),
      bearingDegrees: Number(fromRadar.bearing.toFixed(1)),
      radarElevationFt: Math.round(site.elevation * 0.3048 * 10) / 10,
      beamModel: '4/3_EARTH_EFFECTIVE_RADIUS',
      heightReference: 'ABOVE_RADAR_LEVEL',
      levels: levelsWithData,
      note: 'Each level is a measured gate from an actual elevation sweep at the nearest radial to the requested point. Beam heights are 4/3-earth geometric estimates above radar level, not terrain-corrected AGL. Levels with no data are omitted, not interpolated.',
    }, { headers: { 'Cache-Control': 'no-store', 'X-MesoVortex-Source': 'NOAA-NEXRAD-Level-II' } });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unable to build vertical profile from the live Level II volume.';
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
