import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

/**
 * Phase 30B — SPC NSHARP skew-T proxy.
 *
 * Why a proxy: the SPC archive images are a separate origin with no CORS
 * header, so a browser canvas/fetch cannot read them. An <img> could display
 * them directly, but the app needs to know whether the station/cycle actually
 * exists before it labels the comparison as available.
 *
 * `?meta=1` resolves the closest published archive cycle and returns metadata;
 * the default response streams that cycle's GIF. Nothing is generated: if SPC
 * has no image for the station/cycle, the route answers 404 and the panel says
 * so. Station IDs in the archive are 3 letters (`OUN.gif`), while some feeds
 * return 4-letter IDs (`KOUN`), so a leading K is stripped.
 */
const INDEX_URL = 'https://www.spc.noaa.gov/exper/soundings/';
const USER_AGENT = 'MesoVortexWX/1.0 (+https://mesovortexwx.app)';
const INDEX_TTL_MS = 10 * 60_000;
const RESOLVE_TTL_MS = 5 * 60_000;

type Cycle = { cycle: string; time: number };

let indexCache: { at: number; promise: Promise<Cycle[]> } | null = null;
const resolved = new Map<string, { at: number; meta: SpcMeta }>();

type SpcMeta = {
  available: boolean;
  station: string | null;
  requestedValidAt: string | null;
  cycle: string | null;
  cycleTime: string | null;
  sameCycle: boolean;
  image: string | null;
  source: string;
  attribution: string;
  reason?: string;
};

import https from 'node:https';

function fetchIndexText(): Promise<string> {
  // The SPC archive server stalls the index body whenever a User-Agent
  // header is present, so the index is fetched without one. A fresh
  // non-keepalive agent avoids reusing a stalled pooled connection in the
  // long-lived dev server process.
  return new Promise((resolve, reject) => {
    const agent = new https.Agent({ keepAlive: false });
    const req = https.get(INDEX_URL, { agent }, (res) => {
      if (res.statusCode !== 200) {
        res.resume();
        reject(new Error(`SPC sounding index returned ${res.statusCode}`));
        return;
      }
      const chunks: Buffer[] = [];
      res.on('data', (chunk) => chunks.push(chunk));
      res.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
      res.on('error', reject);
    });
    req.on('error', reject);
  });
}

function cycleTimeMs(cycle: string): number {
  return Date.UTC(2000 + Number(cycle.slice(0, 2)), Number(cycle.slice(2, 4)) - 1, Number(cycle.slice(4, 6)), Number(cycle.slice(6, 8)));
}

function parseIndex(html: string): Cycle[] {
  const seen = new Set<string>();
  const cycles: Cycle[] = [];
  for (const match of Array.from(html.matchAll(/\/exper\/soundings\/(\d{8})_OBS\//g), (entry) => entry[1])) {
    const cycle = match;
    if (seen.has(cycle)) continue;
    const time = cycleTimeMs(cycle);
    if (!Number.isFinite(time)) continue;
    seen.add(cycle);
    cycles.push({ cycle, time });
  }
  return cycles.sort((a, b) => b.time - a.time);
}

async function cycles(): Promise<Cycle[]> {
  if (indexCache && Date.now() - indexCache.at < INDEX_TTL_MS) return indexCache.promise;
  const promise = (async () => {
    const html = await fetchIndexText();
    const parsed = parseIndex(html);
    if (!parsed.length) throw new Error('SPC sounding index listed no observed cycles');
    return parsed;
  })();
  indexCache = { at: Date.now(), promise };
  try {
    return await promise;
  } catch (error) {
    indexCache = null;
    throw error;
  }
}

function normalizeStation(raw: string | null): string | null {
  if (!raw) return null;
  const value = raw.trim().toUpperCase();
  if (!/^[A-Z][A-Z0-9]{2,3}$/.test(value)) return null;
  return value.length === 4 && value.startsWith('K') ? value.slice(1) : value;
}

function imageUrl(cycle: string, station: string): string {
  return `https://www.spc.noaa.gov/exper/soundings/${cycle}_OBS/${station}.gif`;
}

async function exists(url: string): Promise<boolean> {
  try {
    const res = await fetch(url, {
      method: 'HEAD',
      headers: { 'User-Agent': USER_AGENT },
      cache: 'no-store',
      signal: AbortSignal.timeout(12_000),
    });
    return res.ok && (res.headers.get('content-type') || '').includes('image');
  } catch {
    return false;
  }
}

async function resolve(cycleParam: string | null, station: string, validAt: string | null): Promise<SpcMeta> {
  const requestedValidAt = validAt && Number.isFinite(Date.parse(validAt)) ? new Date(validAt).toISOString() : null;
  const key = `${station}|${requestedValidAt ?? ''}|${cycleParam ?? ''}`;
  const hit = resolved.get(key);
  if (hit && Date.now() - hit.at < RESOLVE_TTL_MS) return hit.meta;

  const base = {
    station,
    requestedValidAt,
    source: 'NOAA Storm Prediction Center sounding archive (NSHARP)',
    attribution: 'SPC / NWS radiosonde archive',
  };
  const unavailable = (reason: string): SpcMeta => ({
    ...base,
    available: false,
    cycle: null,
    cycleTime: null,
    sameCycle: false,
    image: null,
    reason,
  });

  let candidates: Cycle[];
  try {
    const all = await cycles();
    if (cycleParam && /^\d{8}$/.test(cycleParam)) {
      const match = all.find((entry) => entry.cycle === cycleParam);
      const t = cycleTimeMs(cycleParam);
      candidates = match ? [match] : [{ cycle: cycleParam, time: t }];
    } else if (requestedValidAt) {
      const target = Date.parse(requestedValidAt);
      candidates = all
        .filter((entry) => Math.abs(entry.time - target) <= 36 * 3_600_000)
        .sort((a, b) => Math.abs(a.time - target) - Math.abs(b.time - target))
        .slice(0, 5);
      if (!candidates.length) candidates = all.slice(0, 3);
    } else {
      candidates = all.slice(0, 3);
    }
  } catch (error) {
    return unavailable(`SPC archive index unavailable: ${(error as Error)?.message || error}`);
  }

  for (const candidate of candidates) {
    const url = imageUrl(candidate.cycle, station);
    if (!(await exists(url))) continue;
    const target = requestedValidAt ? Date.parse(requestedValidAt) : NaN;
    const sameCycle = Number.isFinite(target) ? Math.abs(candidate.time - target) <= 90 * 60_000 : false;
    const meta: SpcMeta = {
      ...base,
      available: true,
      cycle: candidate.cycle,
      cycleTime: new Date(candidate.time).toISOString(),
      sameCycle,
      image: `/api/sounding/spc?meta=0&station=${station}&cycle=${candidate.cycle}`,
    };
    resolved.set(key, { at: Date.now(), meta });
    while (resolved.size > 200) {
      const oldest = resolved.keys().next().value;
      if (oldest === undefined || oldest === key) break;
      resolved.delete(oldest);
    }
    return meta;
  }

  const reason = requestedValidAt
    ? `SPC has no archived ${station} image within 36h of the requested valid time`
    : `SPC has no archived ${station} image in the latest cycles`;
  return unavailable(reason);
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const station = normalizeStation(searchParams.get('station'));
  if (!station) {
    return NextResponse.json({ available: false, reason: 'A 3-letter RAOB station ID is required' }, { status: 400 });
  }
  const metaMode = searchParams.get('meta') === '1';
  const cycleParam = searchParams.get('cycle');
  const validAt = searchParams.get('valid');

  if (metaMode) {
    const meta = await resolve(cycleParam, station, validAt);
    return NextResponse.json(meta, { status: 200, headers: { 'Cache-Control': 'no-store' } });
  }

  // Image mode: require a resolved cycle or resolve one now. This avoids
  // streaming HTML error pages as if they were a chart.
  let cycle = cycleParam && /^\d{8}$/.test(cycleParam) ? cycleParam : null;
  if (!cycle) {
    const meta = await resolve(null, station, validAt);
    if (!meta.available || !meta.cycle) {
      return NextResponse.json({ available: false, station, reason: meta.reason ?? 'SPC image unavailable' }, { status: 404 });
    }
    cycle = meta.cycle;
  }
  try {
    const upstream = await fetch(imageUrl(cycle, station), {
      headers: { 'User-Agent': USER_AGENT, Accept: 'image/*' },
      cache: 'no-store',
      signal: AbortSignal.timeout(20_000),
    });
    const type = upstream.headers.get('content-type') || '';
    if (!upstream.ok || !type.startsWith('image/')) {
      return NextResponse.json({ available: false, station, cycle, reason: `SPC returned ${upstream.status} for ${station}.gif` }, { status: 404 });
    }
    return new NextResponse(await upstream.arrayBuffer(), {
      status: 200,
      headers: {
        'Content-Type': type,
        'Cache-Control': 'public, max-age=600, stale-while-revalidate=3600',
        'X-SPC-Cycle': cycle,
        'X-SPC-Station': station,
      },
    });
  } catch (error) {
    return NextResponse.json({ available: false, station, cycle, reason: `SPC image fetch failed: ${(error as Error)?.message || error}` }, { status: 502 });
  }
}
