import { NextRequest, NextResponse } from 'next/server';
import { cachedProxyFetch } from '@/lib/cameras/proxy-cache';

export const dynamic = 'force-dynamic';

/**
 * Lazy per-camera stream resolution for Mississippi DOT (MDOT).
 *
 * MDOT's inventory endpoint publishes locations only; the live stream name
 * for a camera is published on the official per-site viewer page
 * (mapbubbles/camerasite.aspx?site=N, `streamname=<id>.stream` in the
 * 5-second snapshot refresher). This route fetches that official public
 * page once per popup open (cached), extracts the stream name, and returns
 * proxy URLs: HLS playlist via ./video (suffix-allowlisted *.mdottraffic.com)
 * and the refreshing snapshot via ./image. Nothing is fabricated — if the
 * official page has no stream, the answer is an honest 404.
 *
 * Verified live 2026-12-31: site=1 → streamingjxn2.mdottraffic.com
 * rtplive/010406.stream/playlist.m3u8 (200, HLS) + thumbnail JPEG (200).
 */
const MDOT_PAGE = 'https://www.mdottraffic.com/mapbubbles/camerasite.aspx';

export async function GET(req: NextRequest) {
  const siteRaw = req.nextUrl.searchParams.get('site') || '';
  const site = Number(siteRaw);
  if (!/^\d+$/.test(siteRaw) || !Number.isFinite(site) || site <= 0 || site > 100000) {
    return NextResponse.json({ error: 'DATA UNAVAILABLE - invalid ms site' }, { status: 400 });
  }

  const pageUrl = `${MDOT_PAGE}?site=${site}`;
  const result = await cachedProxyFetch(pageUrl, {
    provider: 'MDOT camerasite',
    ttlMs: 5 * 60_000,
    staleTtlMs: 20 * 60_000,
    timeoutMs: 20_000,
    headers: { Accept: 'text/html', 'User-Agent': 'Mozilla/5.0' },
    responseType: 'text',
    validateFinalUrl: (u) => u.protocol === 'https:' && u.hostname === 'www.mdottraffic.com',
  });

  if (!result.ok) {
    return NextResponse.json(
      { error: 'DATA UNAVAILABLE - MDOT camera page unavailable' },
      { status: 502, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  const html = result.body as string;
  const m = html.match(/streamname=([A-Za-z0-9_.-]+)/) || html.match(/streamname\s*=\s*['"]([A-Za-z0-9_.-]+)['"]/);
  if (!m) {
    return NextResponse.json(
      { error: 'DATA UNAVAILABLE - no stream published on the official MDOT camera page' },
      { status: 404, headers: { 'Cache-Control': 'no-store' } },
    );
  }
  const streamName = m[1];
  const hostMatch = html.match(/https:\/\/([a-z0-9.-]+\.mdottraffic\.com)/i);
  const host = hostMatch?.[1] || 'streamingjxn2.mdottraffic.com';

  const playlist = `https://${host}/rtplive/${streamName}/playlist.m3u8`;
  const thumbnail = `https://${host}/thumbnail?application=rtplive&streamname=${encodeURIComponent(streamName)}&size=352x240&format=jpg&fitmode=stretch`;

  return NextResponse.json(
    {
      site,
      streamName,
      videoUrl: `/api/cameras/regional/video?u=${encodeURIComponent(playlist)}`,
      imageUrl: `/api/cameras/regional/image?u=${encodeURIComponent(thumbnail)}`,
      mediaClass: 'LIVE_VIDEO',
      source: 'MDOT (mdottraffic.com) official camera page',
    },
    { headers: { 'Cache-Control': 'public, max-age=300, stale-while-revalidate=600' } },
  );
}
