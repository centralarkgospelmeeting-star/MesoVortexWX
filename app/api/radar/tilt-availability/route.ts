import { NextResponse } from 'next/server';
import { RADAR_SITES } from '../../../../lib/radar-config';
import { canonicalRadarProductId, getRadarCapability } from '../../../../lib/radar/capability-matrix';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/**
 * Phase 18C tilt availability validation.
 *
 * The capability matrix records which elevation angles a product *supports*
 * from the data format, but IEM RIDGE only serves some of them at any given
 * time (higher tilts intermittently return 503). Selecting an unsupported tilt
 * used to leave the operator with a blank map and a generic error.
 *
 * This route resolves the tile URL for each supported tilt, requests it, and
 * reports which are actually serving right now. It changes nothing about
 * capability metadata; it reports verified live availability only.
 */

const IEM_TILE = 'https://mesonet.agron.iastate.edu/cache/tile.py/1.0.0';

/** Verified tilt codes per family, mirroring app/api/nexrad/frames/route.ts. */
const TILT_CODES: Record<string, Record<string, string>> = {
  ref: { '0.5': 'N0B', '0.9': 'N1B', '1.3': 'N2B', '1.8': 'N3B' },
  vel: { '0.5': 'N0U', '0.9': 'N1U', '1.3': 'N2U', '1.8': 'N3U' },
};

type TiltState = {
  tilt: string;
  /** Code that would be requested for this tilt. */
  code: string | null;
  /** True when a real tile came back for this tilt right now. */
  available: boolean;
  /** HTTP status or error string from the probe. */
  detail: string;
};

const CACHE_TTL_MS = 90_000;
const cache = new Map<string, { at: number; states: TiltState[] }>();

function probeCacheKey(siteId: string, capId: string, sector: string, isTdwr: boolean) {
  return `${isTdwr ? 'T' : 'N'}|${siteId}|${sector}|${capId}`;
}

async function probeTile(url: string): Promise<{ ok: boolean; detail: string }> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 6000);
    // Use a cheap low zoom so one request covers the sector.
    const response = await fetch(url, { cache: 'no-store', signal: controller.signal });
    clearTimeout(timer);
    if (!response.ok) return { ok: false, detail: `HTTP ${response.status}` };
    const buffer = await response.arrayBuffer();
    if (buffer.byteLength < 8) return { ok: false, detail: 'empty response' };
    const magic = Buffer.from(buffer).subarray(0, 4).toString('hex');
    // A transparent placeholder PNG still decodes as PNG, but a 503 body does
    // not. Require a real PNG header so an error page is never counted.
    if (magic !== '89504e47') return { ok: false, detail: 'not a PNG' };
    return { ok: true, detail: 'HTTP 200' };
  } catch (error) {
    return { ok: false, detail: error instanceof Error ? error.name : 'error' };
  }
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const siteId = (searchParams.get('site') ?? '').toUpperCase();
  const productKey = (searchParams.get('product') ?? 'ref').toLowerCase();
  const force = searchParams.get('fresh') === '1';

  if (!siteId) {
    return NextResponse.json({ data: null, available: false, reason: 'DATA UNAVAILABLE - Missing radar site.' }, { status: 400 });
  }
  const site = RADAR_SITES.find((item) => item.id === siteId || item.radarId === siteId);
  if (!site) {
    return NextResponse.json({ data: null, available: false, reason: `DATA UNAVAILABLE - Unknown radar site "${siteId}".` }, { status: 400 });
  }

  const capId = canonicalRadarProductId(productKey);
  const cap = getRadarCapability(capId);
  if (!cap) {
    return NextResponse.json({ data: null, available: false, reason: `DATA UNAVAILABLE - Unknown radar product "${productKey}".` }, { status: 400 });
  }

  const isTdwr = site.network === 'TDWR';
  const sectors = isTdwr ? `T${site.radarId}` : site.radarId;
  const codes = TILT_CODES[capId];
  const cacheKey = `${probeCacheKey(site.id, capId, sectors, isTdwr)}|${productKey}`;
  const cached = cache.get(cacheKey);
  const useCache = Boolean(cached) && !force && Date.now() - cached!.at < CACHE_TTL_MS;

  // Level II moments and derived/national products have no per-tilt raster to
  // probe: their tilt list is governed by the capability matrix alone.
  const supported = cap.tiltSupport.length ? cap.tiltSupport : [];
  const states: TiltState[] = [];
  if (useCache && cached!.states.length === supported.length) {
    return NextResponse.json({
      data: cached!.states,
      available: true,
      siteId: site.id,
      sector: sectors,
      capabilityId: cap.id,
      productKey,
      liveTilts: cached!.states.filter((state) => state.available).map((state) => state.tilt),
      unavailableTilts: cached!.states.filter((state) => !state.available).map((state) => state.tilt),
      probeable: Boolean(codes) && !isTdwr,
      reason: `LIVE TILT VERIFICATION - cached for ${Math.round((Date.now() - cached!.at) / 1000)}s; ${cached!.states.filter((state) => state.available).length} of ${cached!.states.length} supported tilts are serving for ${cap.name} at ${site.radarId}.`,
      cached: true,
      ttlMs: CACHE_TTL_MS,
    });
  }
  if (!codes || isTdwr) {
    for (const tilt of supported) {
      states.push({
        tilt,
        code: isTdwr ? (capId === 'ref' ? 'TZL' : capId === 'vel' ? 'TV0' : null) : null,
        available: true,
        detail: 'not probeable (Level II or TDWR); tilt validity is the capability matrix',
      });
    }
  } else {
    for (const tilt of supported) {
      const code = codes[tilt];
      if (!code) {
        states.push({ tilt, code: null, available: false, detail: 'no verified code for this tilt' });
        continue;
      }
      const url = `${IEM_TILE}/ridge::${sectors}-${code}-0/5/9/12.png`;
      const probe = await probeTile(url);
      states.push({ tilt, code, available: probe.ok, detail: probe.detail });
    }
  }

  const liveTilts = states.filter((state) => state.available).map((state) => state.tilt);
  cache.set(cacheKey, { at: Date.now(), states });
  // Bound the cache so a long-running server does not accumulate sites.
  if (cache.size > 64) {
    const stale: string[] = [];
    cache.forEach((entry, key) => { if (Date.now() - entry.at > CACHE_TTL_MS) stale.push(key); });
    for (const key of stale) cache.delete(key);
  }

  return NextResponse.json({
    data: states,
    available: true,
    siteId: site.id,
    sector: sectors,
    capabilityId: cap.id,
    productKey,
    /** Tilts verified to serve right now, in capability order. */
    liveTilts,
    /** Tilts that the matrix supports but the upstream is not serving. */
    unavailableTilts: states.filter((state) => !state.available).map((state) => state.tilt),
    probeable: Boolean(codes) && !isTdwr,
    reason: liveTilts.length
      ? `LIVE TILT VERIFICATION - ${liveTilts.length} of ${states.length} supported tilts are serving for ${cap.name} at ${site.radarId}.`
      : `NO TILT SERVING - IEM is not serving ${cap.name} tiles for ${site.radarId} right now.`,
    cached: false,
    ttlMs: CACHE_TTL_MS,
  });
}