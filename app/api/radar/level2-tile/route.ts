import zlib from 'node:zlib';
import { fetchLevel2Frame, level2RgbaTile, type PolarMoment } from '../../../../lib/radar/level2-polar';
import { resolvePalette, resolvePaletteForProduct, type TilePalette } from '../../../../lib/radar/tile-palettes';
import { decodePaletteStops, type PaletteFamily } from '../../../../lib/radar/palette-transfer';
import { RADAR_SITES } from '../../../../lib/radar-config';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

function crc32(data: Buffer): number {
  let crc = 0xffffffff;
  for (let i = 0; i < data.length; i++) {
    crc ^= data[i];
    for (let bit = 0; bit < 8; bit++) crc = (crc & 1) ? (0xedb88320 ^ (crc >>> 1)) : (crc >>> 1);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Buffer): Buffer {
  const name = Buffer.from(type, 'ascii');
  const length = Buffer.alloc(4); length.writeUInt32BE(data.length);
  const checksum = Buffer.alloc(4); checksum.writeUInt32BE(crc32(Buffer.concat([name, data])));
  return Buffer.concat([length, name, data, checksum]);
}

function encodePng(size: number, rgba: Uint8Array): Buffer {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0); header.writeUInt32BE(size, 4);
  header[8] = 8; header[9] = 6;
  const scanlines = Buffer.alloc(size * (1 + size * 4));
  for (let row = 0; row < size; row++) {
    const outputOffset = row * (1 + size * 4);
    Buffer.from(rgba.buffer, rgba.byteOffset + row * size * 4, size * 4).copy(scanlines, outputOffset + 1);
  }
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', header),
    pngChunk('IDAT', zlib.deflateSync(scanlines, { level: 3 })),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function problem(message: string, status = 404, action?: string) {
  return Response.json({ data: null, available: false, error: message, reason: message, action: action ?? null }, {
    status,
    headers: { 'Cache-Control': 'no-store', 'X-MesoVortex-Data': 'unavailable' },
  });
}

function integerParam(value: string | null): number | undefined {
  if (!value || !/^\d+$/.test(value)) return undefined;
  const result = Number(value);
  return Number.isSafeInteger(result) ? result : undefined;
}

/**
 * Phase 21D: rendered-tile cache.
 *
 * Measured: a tile from an already-loaded volume renders in 0.02 s, but a
 * full viewport is ~48 tiles, so a palette change or a pan back to a visited
 * area re-renders ~1 s of CPU. The cache is keyed by the **scan time** of the
 * volume the tile came from, so a new scan can never be answered with a tile
 * rendered from an older one — the moment the volume changes, the key changes
 * and every tile is re-rendered.
 */
const TILE_CACHE = new Map<string, { at: number; png: Buffer }>();
const TILE_CACHE_MAX = 512;
const TILE_CACHE_TTL_MS = 120_000;

function cachedTilePng(key: string): Buffer | null {
  const hit = TILE_CACHE.get(key);
  if (!hit || Date.now() - hit.at > TILE_CACHE_TTL_MS) {
    if (hit) TILE_CACHE.delete(key);
    return null;
  }
  // Refresh recency so an LRU boundary does not evict the tiles in view.
  TILE_CACHE.delete(key);
  TILE_CACHE.set(key, hit);
  return hit.png;
}

function storeTilePng(key: string, png: Buffer): void {
  TILE_CACHE.set(key, { at: Date.now(), png });
  while (TILE_CACHE.size > TILE_CACHE_MAX) {
    const oldest = TILE_CACHE.keys().next().value;
    if (oldest === undefined || oldest === key) break;
    TILE_CACHE.delete(oldest);
  }
}

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const siteId = (params.get('site') || '').toUpperCase();
  const requestedProduct = (params.get('product') || '').toLowerCase();
  const product = (requestedProduct === 'gate_to_gate_shear' ? 'gate' : requestedProduct) as PolarMoment;
  const tilt = Number(params.get('tilt') || '0.5');
  const z = integerParam(params.get('z'));
  const x = integerParam(params.get('x'));
  const y = integerParam(params.get('y'));
  const site = RADAR_SITES.find((item) => item.network === 'NEXRAD' && (item.id === siteId || item.radarId === siteId || item.radarId === siteId.replace(/^K/, '')));

  if (!site) return problem(`Unknown NEXRAD radar site "${siteId}".`, 404, 'Choose a NEXRAD site from the radar selector.');
  if (!['cc', 'min_cc', 'zdr', 'kdp', 'sw', 'gate', 'sr_ref', 'sr_vel', 'phi'].includes(product)) {
    return problem(`Unsupported Level II radar moment "${product}".`, 404, 'Choose a product this radar measures.');
  }
  if (!Number.isFinite(tilt) || tilt < 0 || tilt > 20) return problem('Invalid elevation angle.', 404, 'Choose a supported elevation angle.');
  if (z === undefined || x === undefined || y === undefined || z > 16 || x >= 2 ** z || y >= 2 ** z) {
    return problem('Invalid XYZ tile coordinates.', 404, 'Reload the map and try again.');
  }

  // Phase 18C: the selected color table is applied server-side, so the
  // preference changes the image instead of only a stored string.
  // Phase 24B: a custom palette carries its own stops (validated) and is only
  // applied to the family it was imported for, exactly like the built-ins.
  const requestedPaletteId = params.get('palette');
  const momentFamily: PaletteFamily = product === 'sr_vel'
    ? 'velocity'
    : ['cc', 'min_cc', 'zdr', 'kdp', 'sw', 'phi'].includes(product)
      ? 'polarimetric'
      : 'reflectivity';
  const decoded = decodePaletteStops(params.get('paletteStops'));
  let palette: TilePalette;
  let paletteApplied = 'built-in';
  if (decoded) {
    const customId = String(requestedPaletteId || 'custom');
    const customPalette: TilePalette = {
      id: customId as TilePalette['id'],
      label: customId,
      appliesTo: decoded.family,
      stops: decoded.stops,
    };
    palette = customPalette;
    paletteApplied = decoded.family === momentFamily ? 'custom' : 'family-fallback';
    if (decoded.family !== momentFamily) {
      const fallback = resolvePaletteForProduct(null, momentFamily);
      palette = fallback ?? palette;
    }
  } else {
    palette = resolvePaletteForProduct(String(requestedPaletteId || ''), momentFamily);
    if (String(requestedPaletteId || '') && params.get('paletteStops')) paletteApplied = 'custom-rejected';
  }
  // Phase 18D clutter filter: a reflectivity dBZ floor for the display. 0 or
  // absent means no filtering, which is the default.
  const rawFloor = Number(params.get('clutter') || 0);
  const clutterFloorDbz = Number.isFinite(rawFloor) ? Math.max(0, Math.min(45, Math.round(rawFloor))) : 0;

  try {
    const startedAt = Date.now();
    const frame = await fetchLevel2Frame(site.id);
    const frameMs = Date.now() - startedAt;
    const cacheKey = `${site.id}|${product}|${tilt}|${palette?.id ?? 'none'}|${paletteApplied}|${palette?.stops?.length ?? 0}|${clutterFloorDbz}|${z}/${x}/${y}|${frame.time}`;
    const hitPng = cachedTilePng(cacheKey);
    const renderStartedAt = Date.now();
    const png = hitPng ?? encodePng(256, level2RgbaTile(frame, product, tilt, z, x, y, 256, palette, clutterFloorDbz));
    const renderMs = Date.now() - renderStartedAt;
    if (!hitPng) storeTilePng(cacheKey, png);
    const timings = frame.timings;
    const timingParts = [
      `level2-fetch;dur=${frameMs}`,
      ...(timings ? [`level2-index;dur=${timings.indexMs}`, `level2-download;dur=${timings.downloadMs}`, `level2-decode;dur=${timings.decodeMs}`] : []),
      `tile-render;dur=${renderMs}`,
      `total;dur=${Date.now() - startedAt}`,
    ];
    return new Response(png, {
      headers: {
        'Content-Type': 'image/png',
        'Cache-Control': 'public, max-age=30, stale-while-revalidate=30',
        // Phase 22: the cold-site audit is measurable from the response itself.
        // On a cold scan the response separates the S3 key listing, the scan
        // download, the worker decode and the tile render; on a warm scan only
        // fetch/render remain.
        'Server-Timing': timingParts.join(', '),
        'X-MesoVortex-Fetch-Ms': String(frameMs),
        'X-MesoVortex-Render-Ms': String(renderMs),
        ...(timings ? {
          'X-MesoVortex-Index-Ms': String(timings.indexMs),
          'X-MesoVortex-Download-Ms': String(timings.downloadMs),
          'X-MesoVortex-Decode-Ms': String(timings.decodeMs),
        } : {}),
        'X-MesoVortex-Cache': hitPng ? 'hit' : 'miss',
        'X-MesoVortex-Source': 'NOAA-NEXRAD-Level-II',
        'X-MesoVortex-Product': product.toUpperCase(),
        'X-MesoVortex-Site': site.id,
        'X-MesoVortex-Time': frame.time,
        'X-MesoVortex-Tilt': String(tilt),
        'X-MesoVortex-KDP-Method': product === 'kdp' ? '7-gate-linear-fit-of-unwrapped-PHI/2; RHO>=0.80' : 'not-applicable',
        'X-MesoVortex-GATE-Method': product === 'gate' ? 'absolute adjacent-range-gate velocity difference, m/s converted to knots' : 'not-applicable',
        'X-MesoVortex-MCC-Method': product === 'min_cc' ? 'minimum valid RHOHV across available elevation cuts; 4/3-earth beam-range correction; app-derived' : 'not-applicable',
        'X-MesoVortex-Palette': palette.id,
        'X-MesoVortex-Palette-Applied': paletteApplied,
        'X-MesoVortex-Clutter-Floor-Dbz': String(clutterFloorDbz),
        'X-MesoVortex-Resolution-Method': product === 'sr_ref'
          ? 'raw Level II reflectivity gates; 0.5-degree azimuth, 250 m gate spacing (super-resolution feed)'
          : product === 'sr_vel'
            ? 'raw Level II radial velocity, m/s, folded to the per-radial Nyquist interval'
            : product === 'phi'
              ? 'raw Level II differential phase in degrees, masked below 10 degrees (clear air)'
              : 'not-applicable',
      },
    });
  } catch (error) {
    const detail = error instanceof Error ? error.message : 'Unknown tile error';
    return problem(
      `Level II ${product.toUpperCase()} tile unavailable for ${site.id}: ${detail}`,
      502,
      'The upstream Level II feed did not return a scan for this site. Try again shortly, or choose another radar site.',
    );
  }
}
