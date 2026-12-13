#!/usr/bin/env node
/**
 * Phase 30B — self-contained GOES-R GLM flash decoder.
 *
 * Why this file exists:
 * The previous decoder was a Python script that imported netCDF4. The app
 * therefore reported "GLM parser/runtime not available" on every deployment
 * without a hand-built Python venv, which is most of them. GLM-L2-LCFA files
 * are HDF5/netCDF4, and h5wasm reads them directly in Node, so the dependency
 * is now the app's own package graph instead of an operator-installed venv.
 *
 * Output contract (consumed by app/api/lightning/glm/route.ts):
 *   { available, source, generatedAt, windowMinutes, count, fileCount,
 *     filesRequested, features: FeatureCollection }
 * A decode failure is reported as available:false with the real error text;
 * no flash is ever fabricated.
 */
import * as h5wasm from 'h5wasm/node';
import { unlinkSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const BUCKET = 'https://noaa-goes19.s3.amazonaws.com';
const PREFIX = 'GLM-L2-LCFA';
const MAX_FILES = 60;
const MAX_FEATURES = 100_000;
const DOWNLOAD_CONCURRENCY = 6;
const USER_AGENT = 'MesoVortexWX/1.0 (+https://mesovortexwx.app)';
/**
 * GOES-East sees most of the Americas and both oceans. The surface is a CONUS
 * severe-weather workstation, so flashes outside this box are real but not
 * useful here and would inflate the "flash count" with Atlantic/South America
 * activity an operator cannot act on.
 */
const CONUS = { minLat: 15, maxLat: 60, minLon: -135, maxLon: -55 };

function xmlText(xml, tag) {
  const match = xml.match(new RegExp(`<${tag}>([^<]*)</${tag}>`));
  return match ? match[1] : '';
}

async function listKeys(prefix, maxKeys = 400) {
  const url = `${BUCKET}/?list-type=2&prefix=${encodeURIComponent(prefix)}&max-keys=${maxKeys}`;
  const res = await fetch(url, {
    headers: { 'User-Agent': USER_AGENT },
    signal: AbortSignal.timeout(20_000),
  });
  if (!res.ok) throw new Error(`GLM S3 listing returned ${res.status}`);
  const xml = await res.text();
  const entries = [];
  for (const block of xml.matchAll(/<Contents>([\s\S]*?)<\/Contents>/g)) {
    const key = xmlText(block[1], 'Key');
    const modified = xmlText(block[1], 'LastModified');
    const at = Date.parse(modified);
    if (key && Number.isFinite(at)) entries.push({ key, at });
  }
  return entries;
}

function promptPrefixes(now) {
  const prefixes = [];
  for (const delta of [0, -1]) {
    const t = new Date(now + delta * 3_600_000);
    const doy = String(Math.floor((t - Date.UTC(t.getUTCFullYear(), 0, 1)) / 86_400_000) + 1).padStart(3, '0');
    prefixes.push(`${PREFIX}/${t.getUTCFullYear()}/${doy}/${String(t.getUTCHours()).padStart(2, '0')}/`);
  }
  return prefixes;
}

async function fetchScan(key) {
  const url = `${BUCKET}/${key.split('/').map(encodeURIComponent).join('/')}`;
  const res = await fetch(url, {
    headers: { 'User-Agent': USER_AGENT },
    signal: AbortSignal.timeout(25_000),
  });
  if (!res.ok) throw new Error(`scan ${key.split('/').pop()} returned ${res.status}`);
  const buffer = Buffer.from(await res.arrayBuffer());
  if (buffer.length > 8_000_000) throw new Error(`scan ${key.split('/').pop()} exceeds the 8 MB safety limit`);
  return buffer;
}

function numeric(value) {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

/** GLM packs many variables as unsigned ints with scale_factor/add_offset. */
function unpack(dataset) {
  if (!dataset) return null;
  const raw = dataset.value;
  if (!raw || typeof raw.length !== 'number') return null;
  const attrs = dataset.attrs || {};
  const attrValue = (name) => {
    const entry = attrs[name];
    const value = entry ? entry.value : undefined;
    return Array.isArray(value) || ArrayBuffer.isView(value) ? value[0] : value;
  };
  const unsigned = attrValue('_Unsigned') === 'true';
  const scale = Number(attrValue('scale_factor'));
  const offset = Number(attrValue('add_offset'));
  const fill = Number(attrValue('_FillValue'));
  const hasScale = Number.isFinite(scale) && scale !== 0;
  const hasOffset = Number.isFinite(offset);
  const hasFill = Number.isFinite(fill);

  let source = raw;
  if (unsigned && raw instanceof Int16Array) {
    source = new Uint16Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength));
  } else if (unsigned && raw instanceof Int32Array) {
    source = new Uint32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength));
  }

  const out = new Float64Array(source.length);
  for (let i = 0; i < source.length; i += 1) {
    const value = source[i];
    if (hasFill && value === (unsigned && fill < 0 ? fill + 2 ** (raw.BYTES_PER_ELEMENT * 8) : fill)) {
      out[i] = Number.NaN;
      continue;
    }
    out[i] = (hasScale ? value * scale : value) + (hasOffset ? offset : 0);
  }
  return out;
}

function unitEpochMs(dataset) {
  const units = dataset?.attrs?.units?.value;
  const text = Array.isArray(units) ? units[0] : units;
  if (typeof text !== 'string') return null;
  const match = text.match(/seconds since\s+(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}:\d{2})/);
  if (!match) return null;
  const ms = Date.parse(`${match[1]}T${match[2]}Z`);
  return Number.isFinite(ms) ? ms : null;
}

let h5ready = null;
async function parseScan(buffer) {
  if (!h5ready) h5ready = h5wasm.ready;
  await h5ready;
  const tempPath = path.join(os.tmpdir(), `mvwx-glm-${process.pid}-${Math.random().toString(36).slice(2)}.nc`);
  h5wasm.FS.writeFile(tempPath, new Uint8Array(buffer));
  let file;
  try {
    file = new h5wasm.File(tempPath, 'r');
    const dataset = (name) => {
      try { return file.get(name) || null; } catch { return null; }
    };
    const lat = unpack(dataset('flash_lat'));
    const lon = unpack(dataset('flash_lon'));
    if (!lat || !lon) return { features: [], count: 0 };
    const energy = unpack(dataset('flash_energy'));
    const area = unpack(dataset('flash_area'));
    const offsetDataset = dataset('flash_time_offset_of_first_event');
    const offset = unpack(offsetDataset);
    const offsetEpoch = unitEpochMs(offsetDataset);

    const features = [];
    const total = Math.min(lat.length, lon.length);
    for (let i = 0; i < total; i += 1) {
      const la = numeric(lat[i]);
      const lo = numeric(lon[i]);
      if (la === null || lo === null) continue;
      if (la < -90 || la > 90 || lo < -180 || lo > 180) continue;
      if (la === 0 && lo === 0) continue;
      if (la < CONUS.minLat || la > CONUS.maxLat || lo < CONUS.minLon || lo > CONUS.maxLon) continue;
      const e = energy ? numeric(energy[i]) : null;
      const a = area ? numeric(area[i]) : null;
      const sec = offset ? numeric(offset[i]) : null;
      const ms = offsetEpoch !== null && sec !== null ? offsetEpoch + sec * 1000 : null;
      features.push({
        type: 'Feature',
        geometry: { type: 'Point', coordinates: [lo, la] },
        properties: {
          energy_j: e,
          area_km2: a === null ? null : a / 1e6,
          time: ms !== null && Number.isFinite(ms) ? new Date(ms).toISOString() : null,
          source: 'NOAA GOES-R GLM',
        },
      });
    }
    return { features, count: features.length };
  } finally {
    try { file?.close(); } catch { /* already closed */ }
    try { unlinkSync(tempPath); } catch { /* best effort */ }
  }
}

async function mapLimit(items, limit, fn) {
  const results = new Array(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (true) {
      const index = next;
      next += 1;
      if (index >= items.length) return;
      results[index] = await fn(items[index], index);
    }
  });
  await Promise.all(workers);
  return results;
}

function emit(payload) {
  process.stdout.write(JSON.stringify(payload));
}

async function main() {
  const minutes = Math.max(1, Math.min(20, Number(process.argv[2]) || 5));
  const now = Date.now();
  const cutoff = now - minutes * 60_000 - 90_000;

  let listings;
  try {
    listings = (await Promise.all(promptPrefixes(now).map((prefix) => listKeys(prefix)))).flat();
  } catch (error) {
    emit({
      available: false,
      source: 'NOAA GOES-R GLM',
      reason: `DATA UNAVAILABLE - GLM archive listing failed: ${error?.message || error}`,
      features: { type: 'FeatureCollection', features: [] },
    });
    return;
  }

  const seen = new Set();
  const scans = listings
    .filter((entry) => !seen.has(entry.key) && seen.add(entry.key))
    .filter((entry) => entry.at >= cutoff)
    .sort((a, b) => a.at - b.at)
    .slice(-Math.min(MAX_FILES, minutes * 3 + 3));

  if (!scans.length) {
    emit({
      available: true,
      source: 'NOAA GOES-R GLM',
      generatedAt: new Date().toISOString(),
      windowMinutes: minutes,
      count: 0,
      fileCount: 0,
      filesRequested: 0,
      note: 'No GLM scans were published inside the requested window yet.',
      features: { type: 'FeatureCollection', features: [] },
    });
    return;
  }

  const errors = [];
  const results = await mapLimit(scans, DOWNLOAD_CONCURRENCY, async (scan) => {
    try {
      const buffer = await fetchScan(scan.key);
      return await parseScan(buffer);
    } catch (error) {
      errors.push(`${scan.key.split('/').pop()}: ${error?.message || error}`);
      return null;
    }
  });

  const features = [];
  let count = 0;
  let filesParsed = 0;
  for (const result of results) {
    if (!result) continue;
    filesParsed += 1;
    count += result.count;
    if (features.length < MAX_FEATURES) {
      features.push(...result.features.slice(0, MAX_FEATURES - features.length));
    }
  }

  if (filesParsed === 0) {
    emit({
      available: false,
      source: 'NOAA GOES-R GLM',
      reason: `DATA UNAVAILABLE - GLM decode failed for all ${scans.length} scans${errors[0] ? `: ${errors[0]}` : ''}`,
      features: { type: 'FeatureCollection', features: [] },
    });
    return;
  }

  emit({
    available: true,
    source: 'NOAA GOES-R GLM (GOES-East, noaa-goes19 S3)',
    generatedAt: new Date().toISOString(),
    windowMinutes: minutes,
    count,
    fileCount: filesParsed,
    filesRequested: scans.length,
    ...(errors.length ? { warnings: errors.slice(0, 3) } : {}),
    ...(features.length < count ? { truncated: true, featureLimit: MAX_FEATURES } : {}),
    features: { type: 'FeatureCollection', features },
  });
}

main().catch((error) => {
  emit({
    available: false,
    source: 'NOAA GOES-R GLM',
    reason: `DATA UNAVAILABLE - GLM decoder crashed: ${error?.message || error}`,
    features: { type: 'FeatureCollection', features: [] },
  });
});
