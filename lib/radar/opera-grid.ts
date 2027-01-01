/**
 * OPERA composite reflectivity (EUMETNET) — ODIM HDF5 grid renderer.
 *
 * Data: https://s3.r1.cloud.eumetsat.int/openradar-24h/{YYYY}/{MM}/{DD}/OPERA/COMP/
 *       OPERA@{YYYYMMDDTHHMM}@0@DBZH.h5  (5-minute maximum-reflectivity composite)
 * Grid (from the file's own /where attributes, verified 2026-12-31):
 *   LAEA +proj=laea +lat_0=55 +lon_0=10 +x_0=1950000 +y_0=-2100000 +units=m +ellps=WGS84
 *   3800 x 4400 cells at 1000 m; corner lat/lons in the file reproduce EXACTLY
 *   under the ellipsoidal (authalic-sphere) LAEA forward formulas below, which
 *   is the georeference verification gate for serving this imagery.
 *
 * Decoding uses the app's existing h5wasm dependency (same pattern as the
 * GLM decoder in scripts/glm_fetch.mjs). Values are DBZH dBZ (gain 1,
 * offset 0, nodata -9999000 in the verified file; read from attributes,
 * never assumed). The decoded grid is cached in memory as deci-dBZ Int16.
 */

import { deflateSync } from 'node:zlib';
import { colorFromPalette, paletteById } from './tile-palettes';

// ---------------------------------------------------------------------------
// LAEA (ellipsoidal, authalic sphere — Snyder) forward + numeric inverse
// ---------------------------------------------------------------------------
const A = 6378137.0;
const F = 1 / 298.257223563;
const E2 = F * (2 - F);
const E = Math.sqrt(E2);
const LAT0 = (55 * Math.PI) / 180;
const LON0 = (10 * Math.PI) / 180;
const X0 = 1950000;
const Y0 = -2100000;

function qOf(phi: number): number {
  const s = Math.sin(phi);
  return (1 - E2) * (s / (1 - E2 * s * s) - (1 / (2 * E)) * Math.log((1 - E * s) / (1 + E * s)));
}
const QP = qOf(Math.PI / 2);
const BETA0 = Math.asin(qOf(LAT0) / QP);
const RQ = A * Math.sqrt(QP / 2);
const M0 = Math.cos(LAT0) / Math.sqrt(1 - E2 * Math.sin(LAT0) ** 2);
const D = (A * M0) / (RQ * Math.cos(BETA0));

/** lon/lat degrees -> LAEA meters (projdef frame). */
export function lonLatToLaea(lonDeg: number, latDeg: number): [number, number] {
  const phi = (latDeg * Math.PI) / 180;
  const lam = (lonDeg * Math.PI) / 180;
  const beta = Math.asin(Math.min(1, Math.max(-1, qOf(phi) / QP)));
  const dl = lam - LON0;
  const denom = 1 + Math.sin(BETA0) * Math.sin(beta) + Math.cos(BETA0) * Math.cos(beta) * Math.cos(dl);
  if (denom <= 0) return [NaN, NaN];
  const B = RQ * Math.sqrt(2 / denom);
  const x = X0 + B * D * Math.cos(beta) * Math.sin(dl);
  const y = Y0 + (B / D) * (Math.cos(BETA0) * Math.sin(beta) - Math.sin(BETA0) * Math.cos(beta) * Math.cos(dl));
  return [x, y];
}

/** LAEA meters -> lon/lat degrees (Newton inversion of the forward formulas). */
export function laeaToLonLat(X: number, Y: number): [number, number] {
  let lon = 10 + (X - X0) / 111320;
  let lat = 55 + (Y - Y0) / 110540;
  for (let it = 0; it < 8; it++) {
    const [x, y] = lonLatToLaea(lon, lat);
    const dx = X - x;
    const dy = Y - y;
    if (Math.abs(dx) < 1e-4 && Math.abs(dy) < 1e-4) break;
    const eps = 1e-6;
    const [x1, y1] = lonLatToLaea(lon + eps, lat);
    const [x2, y2] = lonLatToLaea(lon, lat + eps);
    const j00 = (x1 - x) / eps;
    const j01 = (x2 - x) / eps;
    const j10 = (y1 - y) / eps;
    const j11 = (y2 - y) / eps;
    const det = j00 * j11 - j01 * j10;
    if (!Number.isFinite(det) || det === 0) break;
    lon += (dx * j11 - dy * j01) / det;
    lat += (j00 * dy - j10 * dx) / det;
  }
  return [lon, lat];
}

// Grid geometry derived from the file /where attributes (verified):
// forward projection of the file's LL/LR/UL/UR corners lands exactly on
// X ∈ [0, 3800000], Y ∈ [-4400000, 0] — i.e. pixel (col,row) centers are at
// X = (col+0.5)*1000, Y = -4400000 + (4399-row+0.5)*1000.
export const OPERA_GRID = {
  cols: 3800,
  rows: 4400,
  cellM: 1000,
  minX: 0,
  minY: -4400000, // southern edge in projdef meters
} as const;

// ---------------------------------------------------------------------------
// Minimal PNG encoder (RGBA, filter 0, zlib) — no new dependencies
// ---------------------------------------------------------------------------
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(data: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < data.length; i++) c = CRC_TABLE[(c ^ data[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length);
  const view = new DataView(out.buffer);
  view.setUint32(0, data.length);
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
  out.set(data, 8);
  view.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)));
  return out;
}

export function encodePngRgba(width: number, height: number, rgba: Uint8Array): Buffer {
  const signature = Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = new Uint8Array(13);
  const ihdrView = new DataView(ihdr.buffer);
  ihdrView.setUint32(0, width);
  ihdrView.setUint32(4, height);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  const stride = width * 4 + 1;
  const raw = new Uint8Array(stride * height);
  for (let y = 0; y < height; y++) {
    raw[y * stride] = 0; // filter: none
    raw.set(rgba.subarray(y * width * 4, (y + 1) * width * 4), y * stride + 1);
  }
  const idat = deflateSync(raw, { level: 6 });
  return Buffer.concat([Buffer.from(signature), Buffer.from(pngChunk('IHDR', ihdr)), Buffer.from(pngChunk('IDAT', idat)), Buffer.from(pngChunk('IEND', new Uint8Array(0)))]);
}

// ---------------------------------------------------------------------------
// Composite fetch + decode (cached Deci-dBZ Int16 grid)
// ---------------------------------------------------------------------------
export type OperaGrid = {
  cols: number;
  rows: number;
  /** deci-dBZ, row-major from north (row 0 = UL edge); nodata = -32768 */
  data: Int16Array;
  frameTimeUtc: string;
  fetchedAt: number;
};

const NODATA_I16 = -32768;
let cache: { grid: OperaGrid; expiresAt: number } | null = null;
let inflight: Promise<OperaGrid | null> | null = null;

function s3UrlForSlot(slot: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  const ymd = `${slot.getUTCFullYear()}${p(slot.getUTCMonth() + 1)}${p(slot.getUTCDate())}`;
  const hm = `${p(slot.getUTCHours())}${p(slot.getUTCMinutes())}`;
  return `https://s3.r1.cloud.eumetsat.int/openradar-24h/${ymd.slice(0, 4)}/${ymd.slice(4, 6)}/${ymd.slice(6, 8)}/OPERA/COMP/OPERA@${ymd}T${hm}@0@DBZH.h5`;
}

async function fetchLatestCompositeBuffer(): Promise<{ buf: Buffer; slot: Date } | null> {
  const now = Date.now();
  // Step back in 5-minute slots until the object exists (publish lag ~2-10 min).
  for (let step = 0; step < 6; step++) {
    const slotMs = Math.floor((now - step * 5 * 60_000) / 300_000) * 300_000;
    const slot = new Date(slotMs);
    try {
      const res = await fetch(s3UrlForSlot(slot), {
        // We cache the decoded grid ourselves; Next's fetch cache rejects >2MB items.
        cache: 'no-store',
        headers: { 'User-Agent': 'MesoVortexWX/2.0 (radar-expansion)' },
        signal: AbortSignal.timeout(60_000),
      });
      if (res.ok) {
        const buf = Buffer.from(await res.arrayBuffer());
        if (buf.length > 100_000 && buf.length < 30_000_000) return { buf, slot };
      }
    } catch { /* try previous slot */ }
  }
  return null;
}

async function decodeGrid(buf: Buffer, slot: Date): Promise<OperaGrid | null> {
  // Load h5wasm unbundled: webpack cannot bundle its .wasm binary / subpath
  // export. webpackIgnore keeps Node resolving the real package at runtime
  // (same entry the GLM decoder script uses).
  const h5Spec = 'h5wasm/node';
  const h5wasm: any = await import(/* webpackIgnore: true */ h5Spec);
  await h5wasm.ready;
  const tmp = `/tmp/mvwx-opera-${process.pid}-${slot.getTime()}.h5`;
  h5wasm.FS.writeFile(tmp, new Uint8Array(buf));
  let file: any = null;
  try {
    file = new h5wasm.File(tmp, 'r');
    const ds1 = file.get('dataset1');
    const dataGroup = ds1.get('data1');
    const dataDs = dataGroup.get('data');
    const what = dataGroup.get('what');
    const attr = (obj: any, name: string) => {
      const v = obj?.attrs?.[name]?.value;
      if (Array.isArray(v)) return Number(v[0]);
      if (ArrayBuffer.isView(v)) return Number((v as unknown as { [key: number]: number })[0]);
      return Number(v);
    };
    const gain = attr(what, 'gain') || 1;
    const offset = attr(what, 'offset') || 0;
    const nodata = attr(what, 'nodata');
    const raw: any = dataDs?.value;
    if (!raw || typeof raw.length !== 'number') return null;
    const cols = OPERA_GRID.cols;
    const rows = OPERA_GRID.rows;
    if (raw.length !== cols * rows) return null;
    const out = new Int16Array(raw.length);
    for (let i = 0; i < raw.length; i++) {
      const v = Number(raw[i]);
      if (!Number.isFinite(v) || v === nodata || v <= -9000) {
        out[i] = NODATA_I16;
      } else {
        out[i] = Math.max(-300, Math.min(800, Math.round((v * gain + offset) * 10)));
      }
    }
    return {
      cols,
      rows,
      data: out,
      frameTimeUtc: slot.toISOString(),
      fetchedAt: Date.now(),
    };
  } finally {
    try { file?.close?.(); } catch { /* ignore */ }
    try { h5wasm.FS.unlink(tmp); } catch { /* ignore */ }
  }
}

export async function getOperaGrid(): Promise<OperaGrid | null> {
  if (cache && Date.now() < cache.expiresAt) return cache.grid;
  if (inflight) return inflight;
  inflight = (async () => {
    try {
      const fetched = await fetchLatestCompositeBuffer();
      if (!fetched) return null;
      const grid = await decodeGrid(fetched.buf, fetched.slot);
      if (grid) cache = { grid, expiresAt: Date.now() + 4 * 60_000 };
      return grid;
    } catch (e) {
      console.error('[OPERA] grid load failed:', e instanceof Error ? `${e.name}: ${e.message}` : String(e));
      return null;
    } finally {
      inflight = null;
    }
  })();
  return inflight;
}

// ---------------------------------------------------------------------------
// Tile rendering: XYZ tile -> Mercator lon/lat per pixel -> LAEA grid sample
// ---------------------------------------------------------------------------
function tileLonLat(z: number, x: number, y: number, px: number, py: number, size = 256): [number, number] {
  const n = 2 ** z;
  const lon = ((x + px / size) / n) * 360 - 180;
  const latRad = Math.atan(Math.sinh(Math.PI * (1 - 2 * ((y + py / size) / n))));
  return [lon, (latRad * 180) / Math.PI];
}

export function renderOperaTile(grid: OperaGrid, z: number, x: number, y: number): Buffer {
  const SIZE = 256;
  const rgba = new Uint8Array(SIZE * SIZE * 4);
  const palette = paletteById('nws');
  const { cols, rows, data } = grid;
  // 2x2 supersampling (max) counters min-zoom aliasing without inventing data:
  // every output value is an actual observed grid cell value.
  for (let py = 0; py < SIZE; py++) {
    for (let px = 0; px < SIZE; px++) {
      let best = NODATA_I16;
      for (let sy = 0; sy < 2; sy++) {
        for (let sx = 0; sx < 2; sx++) {
          const [lon, lat] = tileLonLat(z, x, y, px + 0.25 + sx * 0.5, py + 0.25 + sy * 0.5, SIZE);
          const [X, Y] = lonLatToLaea(lon, lat);
          if (!Number.isFinite(X) || !Number.isFinite(Y)) continue;
          const col = Math.floor((X - OPERA_GRID.minX) / OPERA_GRID.cellM);
          const rowFromBottom = Math.floor((Y - OPERA_GRID.minY) / OPERA_GRID.cellM);
          const row = rows - 1 - rowFromBottom;
          if (col < 0 || col >= cols || row < 0 || row >= rows) continue;
          const v = data[row * cols + col];
          if (v > best) best = v;
        }
      }
      if (best === NODATA_I16) continue;
      const dbz = best / 10;
      if (dbz < 0) continue;
      const [r, g, b, a] = colorFromPalette(palette, dbz);
      const o = (py * SIZE + px) * 4;
      rgba[o] = r;
      rgba[o + 1] = g;
      rgba[o + 2] = b;
      rgba[o + 3] = a;
    }
  }
  return encodePngRgba(SIZE, SIZE, rgba);
}
