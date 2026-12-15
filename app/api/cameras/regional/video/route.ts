import { NextRequest, NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

/**
 * Phase 31 — host-restricted video stream proxy for DOT camera feeds.
 *
 * Proxies HLS (.m3u8), DASH (.mpd), MP4, and Axis MJPEG (.amp) video streams
 * from verified DOT camera sources. Unlike still images, video manifests contain
 * relative URLs for segments that must be rewritten to flow through this proxy.
 *
 * Only hosts that are known to serve video streams are accepted:
 *   video.iowadot.gov          (IA, HLS .m3u8 playlists)
 *   video.iowadot.gov:80       (IA, HLS alternate port)
 *   oklahomacity:6969          (OK, Axis MJPEG via urlVar)
 *
 * The proxy rewrites relative segment URLs in HLS/DASH manifests to go through
 * this proxy rather than hitting the origin directly (which would fail due to CORS).
 *
 * No video is fabricated: only real upstream URLs from verified DOT sources
 * are proxied. If a source doesn't publish video, no video URL is provided.
 */
const VIDEO_HOSTS = new Set([
  'video.iowadot.gov',
  'oktraffic.org',
]);

function parseManifest(url: string, baseUrl: string): string {
  // Rewrite relative URLs in HLS/DASH manifests to go through this proxy
  const base = new URL(baseUrl);
  return url
    .replace(/#EXT-X-MEDIA:.*URI="([^"]+)"/g, (match, uri) => {
      try {
        const abs = new URL(uri, baseUrl).toString();
        return match.replace(uri, `/api/cameras/regional/video?u=${encodeURIComponent(abs)}`);
      } catch { return match; }
    })
    .replace(/#EXTINF:[^\n]*\n([^\n]+)/g, (match, line) => {
      try {
        const abs = new URL(line.trim(), baseUrl).toString();
        return match.replace(line.trim(), `/api/cameras/regional/video?u=${encodeURIComponent(abs)}`);
      } catch { return match; }
    });
}

export async function GET(req: NextRequest) {
  const target = req.nextUrl.searchParams.get('u') || '';
  let url: URL;
  try {
    url = new URL(target);
  } catch {
    return NextResponse.json({ error: 'DATA UNAVAILABLE - invalid video URL' }, { status: 400 });
  }

  // Check hostname (without port) and host (with port) for flexibility
  const hostname = url.hostname;
  const host = url.host;
  if (url.protocol !== 'https:' || (!VIDEO_HOSTS.has(hostname) && !VIDEO_HOSTS.has(host))) {
    return NextResponse.json({ error: 'DATA UNAVAILABLE - video host not allowed' }, { status: 403 });
  }

  const pathname = url.pathname.toLowerCase();
  const isHls = pathname.endsWith('.m3u8');
  const isDash = pathname.endsWith('.mpd');
  const isMp4 = pathname.match(/\.(mp4|webm|ogg)(\?|$)/i);
  // Axis MJPEG streams use .amp extension
  const isMjpeg = pathname.endsWith('.amp') || pathname.includes('media.amp');

  if (!isHls && !isDash && !isMp4 && !isMjpeg) {
    return NextResponse.json({ error: 'DATA UNAVAILABLE - unsupported video format' }, { status: 400 });
  }

  try {
    const upstream = await fetch(url.toString(), {
      headers: { 'User-Agent': 'MesoVortexWX/1.0', Accept: '*/*' },
      redirect: 'follow',
      cache: 'no-store',
      signal: AbortSignal.timeout(15_000),
    });

    if (!upstream.ok) {
      return NextResponse.json({ error: 'DATA UNAVAILABLE - video unavailable' }, { status: 502 });
    }

    const contentType = upstream.headers.get('content-type') || '';

    // For HLS/DASH manifests, rewrite relative segment URLs
    if (isHls || isDash) {
      const text = await upstream.text();
      const rewritten = parseManifest(text, url.toString());
      return new Response(rewritten, {
        headers: {
          'Content-Type': contentType,
          'Cache-Control': 'public, max-age=30, stale-while-revalidate=60',
          'X-MesoVortex-Camera-Source': url.hostname,
          'Access-Control-Allow-Origin': '*',
        },
      });
    }

    // For MP4 and other direct video files (including Axis MJPEG), proxy the body
    const buffer = await upstream.arrayBuffer();
    return new Response(buffer, {
      headers: {
        'Content-Type': contentType,
        'Cache-Control': 'public, max-age=60, stale-while-revalidate=120',
        'X-MesoVortex-Camera-Source': url.hostname,
      },
    });
  } catch {
    return NextResponse.json({ error: 'DATA UNAVAILABLE - video unreachable' }, { status: 502 });
  }
}
