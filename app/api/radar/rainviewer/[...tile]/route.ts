import { NextRequest, NextResponse } from 'next/server';
import { cachedProxyFetch, proxyInstrumentationHeaders } from '@/lib/cameras/proxy-cache';

export const dynamic = 'force-dynamic';

/**
 * RainViewer worldwide composite tile proxy (spec Priority 2).
 *
 * RainViewer's free Weather Maps API publishes timestamped radar frames at
 * {host}/v2/radar/{frameHash}/256/{z}/{x}/{y}/2/1_1.png. The frame hash
 * rotates every ~10 minutes, so tiles cannot be referenced by a static URL.
 * This route resolves the latest PAST frame (nowcast is discontinued on the
 * free tier — 0 nowcast frames observed 2026-12-31) and proxies the PNG.
 *
 * Discipline: metadata cached 60 s (matches RainViewer's update cadence),
 * tiles cached 120 s, provider attribution/illegal-use terms honored by
 * proxying (no bulk harvesting), zoom passed through (provider enforces
 * its own free-tier limits). Frames are observations — never forecasts.
 *
 * URL shape for MapLibre: /api/radar/rainviewer/{z}/{x}/{y}.png
 */
const RV_META_URL = 'https://api.rainviewer.com/public/weather-maps.json';

async function latestFramePath(): Promise<{ host: string; path: string; time: number } | null> {
  const result = await cachedProxyFetch(RV_META_URL, {
    provider: 'RainViewer',
    ttlMs: 60_000,
    staleTtlMs: 10 * 60_000,
    timeoutMs: 15_000,
    headers: { Accept: 'application/json', 'User-Agent': 'MesoVortexWX/2.0' },
    responseType: 'text',
  });
  if (!result.ok) return null;
  try {
    const data = JSON.parse(result.body as string);
    const past = Array.isArray(data?.radar?.past) ? data.radar.past : [];
    const latest = past[past.length - 1];
    if (!latest?.path) return null;
    return {
      host: String(data.host || 'https://tilecache.rainviewer.com').replace(/\/$/, ''),
      path: String(latest.path),
      time: Number(latest.time) || 0,
    };
  } catch {
    return null;
  }
}

export async function GET(req: NextRequest, ctx: { params: Promise<{ tile: string[] }> }) {
  const { tile } = await ctx.params;
  // Expect [..., z, x, y.png]
  const last = tile[tile.length - 1] || '';
  const y = Number(last.replace(/\.png$/i, ''));
  const x = Number(tile[tile.length - 2]);
  const z = Number(tile[tile.length - 3]);
  if (![z, x, y].every((n) => Number.isFinite(n) && Number.isInteger(n)) || z < 0 || z > 14 || x < 0 || y < 0) {
    return NextResponse.json({ error: 'DATA UNAVAILABLE - invalid RainViewer tile coordinates' }, { status: 400 });
  }

  const frame = await latestFramePath();
  if (!frame) {
    return NextResponse.json({ error: 'DATA UNAVAILABLE - RainViewer frame metadata unavailable' }, { status: 502 });
  }

  const tileUrl = `${frame.host}${frame.path}/256/${z}/${x}/${y}/2/1_1.png`;
  const result = await cachedProxyFetch(tileUrl, {
    provider: 'RainViewer tiles',
    ttlMs: 120_000,
    staleTtlMs: 10 * 60_000,
    timeoutMs: 15_000,
    headers: { Accept: 'image/png', 'User-Agent': 'MesoVortexWX/2.0' },
    validateFinalUrl: (u) => u.protocol === 'https:' && u.hostname.endsWith('rainviewer.com'),
  });
  const headers = proxyInstrumentationHeaders(result);
  if (!result.ok) {
    return NextResponse.json(
      { error: 'DATA UNAVAILABLE - RainViewer tile unavailable' },
      { status: result.upstreamStatus && result.upstreamStatus >= 400 && result.upstreamStatus < 500 ? result.upstreamStatus : 502, headers },
    );
  }
  const type = result.contentType || '';
  if (!type.startsWith('image/')) {
    return NextResponse.json({ error: 'DATA UNAVAILABLE - RainViewer tile unavailable' }, { status: 502, headers });
  }
  return new Response(result.body as ArrayBuffer, {
    status: 200,
    headers: {
      ...headers,
      'Content-Type': type,
      'Cache-Control': 'public, max-age=120, stale-while-revalidate=600',
      'X-RainViewer-Frame-Time': frame.time ? new Date(frame.time * 1000).toISOString() : '',
      'X-MesoVortex-Radar-Source': 'RainViewer (worldwide composite, observed past frame)',
    },
  });
}
