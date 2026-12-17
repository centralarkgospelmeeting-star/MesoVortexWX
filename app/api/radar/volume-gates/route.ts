import { NextResponse } from 'next/server';
import {
  fetchLevel2Frame,
  momentFor,
  type Level2Radial,
  type Level2Volume,
  listVolumeKeys,
  closestVolumeKey,
} from '../../../../lib/radar/level2-polar';
import { level2DecodeWorker, volumeFromPacked, type PackedVolume } from '../../../../lib/radar/level2-worker';
import { beamHeightKm, EFFECTIVE_EARTH_KM, EARTH_KM, FT_PER_KM } from '../../../../lib/radar/level2-geometry';
import { RADAR_SITES, type RadarSite } from '../../../../lib/radar-config';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/**
 * Phase 36 — Level II volume gates for true volumetric 3D radar.
 *
 * Fetches and decodes a real NEXRAD Level II volume from the NOAA AWS S3
 * archive, then returns gate positions and values for GPU-accelerated
 * volumetric rendering. All geometry uses true radar beam geometry
 * (4/3 effective earth radius), never synthetic shapes.
 *
 * Query parameters:
 *   site         - NEXRAD site id (default KLZK)
 *   product      - ref | vel | sw | cc | zdr (default ref)
 *   sweeps       - comma-separated sweep indices (default 0,1,2,3,4)
 *   decimate     - gate/radial decimation factor (default 8)
 *   threshold    - minimum value to include (default null = all)
 *   coreThreshold - gates >= this value are marked as storm core (default null)
 *   time      - ISO timestamp; fetch the volume closest to this time (4D history)
 */

const MAX_SWEEPS = 12;
const MAX_GATES_PER_SWEEP = 120_000;
const DEFAULT_DECIMATE = 8;

const MOMENT_FOR_PRODUCT: Record<string, 'reflect' | 'velocity' | 'rho' | 'zdr' | 'spectrum' | 'phi'> = {
  ref: 'reflect',
  vel: 'velocity',
  sw: 'spectrum',
  cc: 'rho',
  zdr: 'zdr',
};

const PRODUCT_LABEL: Record<string, { label: string; unit: string }> = {
  ref: { label: 'Reflectivity', unit: 'dBZ' },
  vel: { label: 'Radial Velocity', unit: 'm/s' },
  sw: { label: 'Spectrum Width', unit: 'm/s' },
  cc: { label: 'Correlation Coefficient', unit: 'unitless' } ,
  zdr: { label: 'Differential Reflectivity', unit: 'dB' },
};

/** Convert slant range + elevation to 3D position (km, relative to radar). */
function gatePosition(slantRangeKm: number, elevationDeg: number, azimuthDeg: number): { x: number; y: number; z: number } {
  const elev = (elevationDeg * Math.PI) / 180;
  const az = (azimuthDeg * Math.PI) / 180;
  const y = beamHeightKm(slantRangeKm, elevationDeg);
  const horizontal = slantRangeKm * Math.cos(elev);
  return {
    x: horizontal * Math.sin(az), // east
    y,
    z: horizontal * Math.cos(az), // north
  };
}

/**
 * Phase 36 Priority 4: download and decode a specific historical Level II key.
 *
 * Mirrors the decode path in loadVolume (worker decode with main-thread
 * fallback) so a 4D time-history request produces the same decoded volume.
 */
async function loadVolumeAtTime(site: RadarSite, key: string, time: Date) {
  const url = `${'https://unidata-nexrad-level2.s3.amazonaws.com'}/${key.split('/').map(encodeURIComponent).join('/')}`;
  const res = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(25_000) });
  if (!res.ok) throw new Error(`Level II scan download returned ${res.status}`);
  if (Number(res.headers.get('content-length') || 0) > 50_000_000) throw new Error('Level II scan exceeds the 50 MB safety limit');
  const buffer = Buffer.from(await res.arrayBuffer());
  if (buffer.length > 50_000_000) throw new Error('Level II scan exceeds the 50 MB safety limit');

  const decodeStartedAt = Date.now();
  let volume;
  if (!level2DecodeWorker.unavailable) {
    const arrayBuffer = buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength) as ArrayBuffer;
    const packed: PackedVolume = await level2DecodeWorker.decode(arrayBuffer, time.toISOString());
    volume = volumeFromPacked(packed) as unknown as Level2Volume;
  } else {
    const { Level2Radar } = require('nexrad-level-2-data') as {
      Level2Radar: new (file: Buffer, options: { logger: false }) => Level2Volume;
    };
    volume = new Level2Radar(buffer, { logger: false });
  }
  if (!volume.listElevations().length) throw new Error('Downloaded Level II volume contains no radar elevations');
  const scanTimeISO = time.toISOString(); // provider scan metadata parsed from the S3 key filename
  return { volume, time: scanTimeISO, site };
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const siteId = (searchParams.get('site') || 'KLZK').toUpperCase();
  const product = (searchParams.get('product') || 'ref').toLowerCase();
  const sweepParam = searchParams.get('sweeps') || '0,1,2,3,4';
  const decimate = Math.max(1, Math.min(64, Number(searchParams.get('decimate')) || DEFAULT_DECIMATE));
  const threshold = searchParams.get('threshold');
  const thresholdValue = threshold == null ? null : Number(threshold);
  const coreThreshold = searchParams.get('coreThreshold');
  const coreThresholdValue = coreThreshold == null ? null : Number(coreThreshold);
  const timeParam = searchParams.get('time');
  const targetTime = timeParam == null ? null : new Date(timeParam);

  const site = RADAR_SITES.find(
    (candidate) =>
      candidate.network === 'NEXRAD' &&
      (candidate.id === siteId || candidate.radarId === siteId || candidate.radarId === siteId.replace(/^K/, '')),
  );
  if (!site) {
    return NextResponse.json(
      { available: false, error: `Unknown NEXRAD site "${siteId}"` },
      { status: 404, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  const moment = MOMENT_FOR_PRODUCT[product];
  if (!moment) {
    return NextResponse.json(
      { available: false, error: `Unsupported 3D product "${product}"` },
      { status: 400, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  let frame;
  try {
    if (targetTime) {
      const keys = await listVolumeKeys(site.id);
      const picked = closestVolumeKey(keys, targetTime);
      if (!picked) {
        return NextResponse.json(
          { available: false, error: `No Level II volumes found for ${site.id}` },
          { status: 502, headers: { 'Cache-Control': 'no-store' } },
        );
      }
      const loaded = await loadVolumeAtTime(site, picked.key, picked.time);
      frame = { volume: loaded.volume, time: loaded.time, site };
    } else {
      frame = await fetchLevel2Frame(site.id);
    }
  } catch (error) {
    return NextResponse.json(
      { available: false, error: `Unable to load Level II volume for ${site.id}: ${error instanceof Error ? error.message : String(error)}` },
      { status: 502, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  const volume = frame.volume as Level2Volume;
  const elevations = volume.listElevations();
  if (!elevations.length) {
    return NextResponse.json(
      { available: false, error: `Level II volume for ${site.id} contains no elevation sweeps` },
      { status: 502, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  const sweepIndices = sweepParam
    .split(',')
    .map((s) => Number.parseInt(s.trim(), 10))
    .filter((n) => Number.isFinite(n) && n >= 0 && n < elevations.length)
    .slice(0, MAX_SWEEPS);
  if (sweepIndices.length === 0) sweepIndices.push(0);

  const productInfo = PRODUCT_LABEL[product];

  const sweepsOut: Array<{
    index: number;
    elevationDegrees: number;
    gateCount: number;
    coreGateCount: number;
    positions: number[]; // Flat [x, y, z, x, y, z, ...]
    values: number[]; // Flat [v, v, v, ...]
    corePositions: number[]; // Flat [x, y, z, ...] for storm-core gates
    coreValues: number[]; // Flat [v, v, ...] for storm-core gates
  }> = [];

  for (const sweepIndex of sweepIndices) {
    const sweepData = volume.data[sweepIndex];
    if (!sweepData) continue;
    const elevationDeg = typeof sweepData[0]?.record?.elevation_angle === 'number' ? sweepData[0].record.elevation_angle : elevations[sweepIndex];

    const positions: number[] = [];
    const values: number[] = [];
    const corePositions: number[] = [];
    const coreValues: number[] = [];
    let gateCount = 0;
    let coreGateCount = 0;

    for (let r = 0; r < sweepData.length; r += decimate) {
      const item = sweepData[r];
      const record = item?.record as Level2Radial | undefined;
      if (!record) continue;
      const azimuth = typeof record.azimuth === 'number' ? record.azimuth : 0;
      const momentData = record[moment];
      if (!momentData || Array.isArray(momentData) || !('moment_data' in momentData)) continue;

      const gateSize = typeof momentData.gate_size === 'number' ? momentData.gate_size : 0.25;
      const firstGate = typeof momentData.first_gate === 'number' ? momentData.first_gate : 0.25;
      const data = momentData.moment_data;
      if (!data) continue;

      for (let g = 0; g < data.length; g += decimate) {
        const value = data[g];
        if (value == null || !Number.isFinite(value)) continue;
        if (thresholdValue != null && value < thresholdValue) continue;

        const slantRangeKm = firstGate + g * gateSize;
        const pos = gatePosition(slantRangeKm, elevationDeg, azimuth);
        positions.push(pos.x, pos.y, pos.z);
        values.push(value);
        gateCount += 1;

        if (coreThresholdValue != null && value >= coreThresholdValue) {
          corePositions.push(pos.x, pos.y, pos.z);
          coreValues.push(value);
          coreGateCount += 1;
        }

        if (positions.length / 3 >= MAX_GATES_PER_SWEEP) break;
      }
      if (positions.length / 3 >= MAX_GATES_PER_SWEEP) break;
    }

    sweepsOut.push({
      index: sweepIndex,
      elevationDegrees: Number.isFinite(elevationDeg) ? elevationDeg : 0,
      gateCount,
      coreGateCount,
      positions,
      values,
      corePositions,
      coreValues,
    });
  }

  const totalGates = sweepsOut.reduce((sum, s) => sum + s.gateCount, 0);
  const totalCoreGates = sweepsOut.reduce((sum, s) => sum + s.coreGateCount, 0);

  return NextResponse.json(
    {
      available: true,
      site: site.id,
      siteName: site.name,
      radarLat: site.lat,
      radarLon: site.lon,
      radarElevationFt: site.elevation,
      scanTime: frame.time,
      product,
      productLabel: productInfo.label,
      unit: productInfo.unit,
      decimate,
      threshold: thresholdValue,
      coreThreshold: coreThresholdValue,
      sweeps: sweepsOut,
      totalGates,
      totalCoreGates,
      source: 'NOAA NEXRAD Level II (unidata-nexrad-level2 S3)',
      geometry: {
        beamModel: '4/3_EARTH_EFFECTIVE_RADIUS',
        earthRadiusKm: EARTH_KM,
        effectiveEarthRadiusKm: EFFECTIVE_EARTH_KM,
        heightReference: 'ABOVE_RADAR_LEVEL',
        note: 'Heights are geometric estimates above radar level, not terrain-corrected AGL.',
      },
    },
    { headers: { 'Cache-Control': 'no-store', 'X-MesoVortex-Data': 'live-noaa-nexrad-level2-3d' } },
  );
}
