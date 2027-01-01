import { NextRequest, NextResponse } from 'next/server';
import { getOperaGrid, renderOperaTile } from '@/lib/radar/opera-grid';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/**
 * OPERA composite reflectivity tiles (spec Phase 1.1).
 *
 * Renders MapLibre XYZ tiles server-side from the latest OPERA ODIM HDF5
 * composite (EUMETNET via MeteoGate/EUMETSAT S3, CC BY 4.0): each output
 * pixel is projected WebMercator -> lon/lat -> LAEA grid (verified against
 * the file's own corner coordinates) and sampled from actual observed
 * cells (2x2 max supersampling). Nodata/outside-grid pixels are transparent.
 * The decoded grid is cached in memory (Int16 deci-dBZ, refresh ≤5 min);
 * no imagery is fabricated and stale frames are labeled via headers.
 */
export async function GET(req: NextRequest, ctx: { params: Promise<{ tile: string[] }> }) {
  const { tile } = await ctx.params;
  const last = tile[tile.length - 1] || '';
  const y = Number(last.replace(/\.png$/i, ''));
  const x = Number(tile[tile.length - 2]);
  const z = Number(tile[tile.length - 3]);
  if (![z, x, y].every((n) => Number.isFinite(n) && Number.isInteger(n)) || z < 0 || z > 12 || x < 0 || y < 0) {
    return NextResponse.json({ error: 'DATA UNAVAILABLE - invalid OPERA tile coordinates' }, { status: 400 });
  }

  const grid = await getOperaGrid().catch(() => null);
  if (!grid) {
    return NextResponse.json(
      { error: 'DATA UNAVAILABLE - OPERA composite unavailable' },
      { status: 502, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  try {
    const png = renderOperaTile(grid, z, x, y);
    return new Response(png, {
      status: 200,
      headers: {
        'Content-Type': 'image/png',
        'Cache-Control': 'public, max-age=180, stale-while-revalidate=600',
        'X-Opera-Frame-Time': grid.frameTimeUtc,
        'X-MesoVortex-Radar-Source': 'OPERA/EUMETNET composite reflectivity (DBZH, ODIM HDF5 via MeteoGate)',
      },
    });
  } catch {
    return NextResponse.json({ error: 'DATA UNAVAILABLE - OPERA tile render failed' }, { status: 502 });
  }
}
