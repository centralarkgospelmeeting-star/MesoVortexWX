import { NextResponse } from 'next/server';
import { listVolumeKeys, closestVolumeKey } from '../../../../lib/radar/level2-polar';
import { RADAR_SITES, type RadarSite } from '../../../../lib/radar-config';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/**
 * Phase 36 Priority 4 — 4D radar time-history listing.
 *
 * Returns the available NEXRAD Level II volume scan times for a site, newest
 * first, across today and yesterday. Used by the 3D Radar timeline controls to
 * step backward/forward through real archived scans. No intermediate scans are
 * fabricated; each entry is an actual provider volume timestamp.
 *
 * Query parameters:
 *   site   - NEXRAD site id (default KLZK)
 *   limit  - maximum number of entries to return (default 24)
 */

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const siteId = (searchParams.get('site') || 'KLZK').toUpperCase();
  const limit = Math.max(1, Math.min(72, Number(searchParams.get('limit')) || 24));

  const site: RadarSite | undefined = RADAR_SITES.find(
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

  let keys;
  try {
    keys = await listVolumeKeys(site.id);
  } catch (error) {
    return NextResponse.json(
      { available: false, error: `Unable to list Level II volumes for ${site.id}: ${error instanceof Error ? error.message : String(error)}` },
      { status: 502, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  const entries = keys.slice(0, limit).map(({ key, time }) => ({
    key,
    time: time.toISOString(),
    label: time.toISOString().slice(0, 16).replace('T', ' ') + ' UTC',
  }));

  return NextResponse.json(
    {
      available: true,
      site: site.id,
      siteName: site.name,
      count: entries.length,
      entries,
      source: 'NOAA NEXRAD Level II (unidata-nexrad-level2 S3)',
    },
    { headers: { 'Cache-Control': 'no-store', 'X-MesoVortex-Data': 'live-noaa-nexrad-level2-history' } },
  );
}
