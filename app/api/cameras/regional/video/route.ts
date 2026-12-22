import { NextRequest, NextResponse } from 'next/server';
import {
  cachedProxyFetch,
  noteProviderRateLimit,
  providerBackoffRemaining,
  proxyInstrumentationHeaders,
} from '@/lib/cameras/proxy-cache';

export const dynamic = 'force-dynamic';

/**
 * Phase 31/34A — host-restricted video stream proxy for DOT camera feeds.
 *
 * Proxies HLS (.m3u8), DASH (.mpd), MP4 and Axis MJPEG (.amp) video streams
 * from verified DOT camera sources. Unlike still images, video manifests contain
 * relative URLs for segments that must be rewritten to flow through this proxy.
 *
 * Only hosts that are known to serve video streams are accepted:
 *   video.iowadot.gov              (IA, HLS playlists + segments)
 *   oktraffic.org                  (OK, Axis MJPEG via urlVar)
 *   s2.ozarkstrafficoneview.com    (MO, HLS playlists + segments)
 *   video.dot.state.mn.us          (MN, HLS live streams)
 *   *.nysdot.skyvdn.com            (NY, HLS live streams; suffix-matched)
 *   *.mdottraffic.com              (MS, HLS live streams; suffix-matched)
 *
 * Suffix-matched hosts are allowed by hostname ending rather than exact
 * match because the subdomain (s51/s52/s53..., streamingjxn4/streaming3...)
 * is allocated dynamically by the origin.
 *
 * The proxy rewrites every URI in HLS manifests (master playlists, variant
 * playlists, segment lines, EXT-X-KEY/MEDIA/MAP attributes) so the browser never
 * contacts the origin directly.
 *
 * Phase 34A: manifests and segments use the shared camera proxy cache with
 * stale-while-revalidate and request dedup. A 429 no longer fails hard — the
 * cached manifest/segment is served when available and the host enters
 * exponential backoff. MJPEG remains a live passthrough and is never cached.
 *
 * No video is fabricated: only real upstream URLs from verified DOT sources
 * are proxied. If a source doesn't publish video, no video URL is provided.
 */
const VIDEO_HOSTS = new Set([
  'video.iowadot.gov',
  'oktraffic.org',
  's2.ozarkstrafficoneview.com',
  'video.dot.state.mn.us',
]);

const VIDEO_HOST_SUFFIXES = new Set(['.nysdot.skyvdn.com', '.mdottraffic.com']);

function rewriteUri(uri: string, baseUrl: string): string {
  const abs = new URL(uri, baseUrl).toString();
  return `/api/cameras/regional/video?u=${encodeURIComponent(abs)}`;
}

/**
 * Rewrite every URI-bearing line in an HLS manifest. This includes master
 * playlist variant lines (plain URLs, not comments) as well as EXTINF segment
 * lines and URI="..." attributes on EXT-X-MEDIA/KEY/MAP tags.
 */
function parseManifest(text: string, baseUrl: string): string {
  return text
    .split(/\r?\n/)
    .map((line) => {
      const trimmed = line.trim();
      if (!trimmed) return line;
      if (trimmed.startsWith('#')) {
        return line.replace(/URI="([^"]+)"/g, (match, uri) => {
          try { return `URI="${rewriteUri(uri, baseUrl)}"`; } catch { return match; }
        });
      }
      try { return rewriteUri(trimmed, baseUrl); } catch { return line; }
    })
    .join('\n');
}

function isAllowedFormat(pathname: string, hostname: string): boolean {
  const p = pathname.toLowerCase();
  // Recognized video/manifest extensions are always allowed.
  if (p.endsWith('.m3u8') || p.endsWith('.mpd') || p.endsWith('.amp')) return true;
  if (p.includes('media.amp')) return true;
  if (/\.(mp4|webm|ogg|ts|m4s|m4v|aac|key|vtt|cmfv|cmfa)$/i.test(p)) return true;
  // Allow listed video hosts to serve stream URLs without a recognized
  // extension (e.g. oktraffic.org camera poles, MoDOT HLS streams). The
  // hostname is already validated upstream, so this cannot be used as an
  // open proxy.
  if (VIDEO_HOSTS.has(hostname) || VIDEO_HOSTS.has(url.host) ||
      Array.from(VIDEO_HOST_SUFFIXES).some((suffix) => hostname.endsWith(suffix))) {
    return true;
  }
  return false;
}

function rateLimitedJson(provider: string, host: string, retryAfterMs: number, retryCount: number) {
  return NextResponse.json(
    {
      error: 'Provider temporarily rate limited',
      provider,
      host,
      retryAfterMs,
      retryCount,
    },
    {
      status: 429,
      headers: {
        'Cache-Control': 'no-store',
        'X-MesoVortex-Provider': provider,
        'X-MesoVortex-Cache': 'rate-limited',
        'X-MesoVortex-Rate-Limited': '1',
        'X-MesoVortex-Retry-Count': String(retryCount),
        ...(retryAfterMs > 0 ? { 'Retry-After': String(Math.max(1, Math.ceil(retryAfterMs / 1000))) } : {}),
      },
    },
  );
}

export async function GET(req: NextRequest) {
  const target = req.nextUrl.searchParams.get('u') || '';
  let url: URL;
  try {
    url = new URL(target);
  } catch {
    return NextResponse.json({ error: 'DATA UNAVAILABLE - invalid video URL' }, { status: 400 });
  }

  // Check hostname (without port) and host (with port) for flexibility.
  const hostname = url.hostname;
  const host = url.host;
  const hostAllowed =
    VIDEO_HOSTS.has(hostname) ||
    VIDEO_HOSTS.has(host) ||
    Array.from(VIDEO_HOST_SUFFIXES).some((suffix) => hostname.endsWith(suffix));
  if (url.protocol !== 'https:' || !hostAllowed) {
    return NextResponse.json({ error: 'DATA UNAVAILABLE - video host not allowed' }, { status: 403 });
  }

  const pathname = url.pathname.toLowerCase();
  const isHls = pathname.endsWith('.m3u8');
  const isDash = pathname.endsWith('.mpd');
  const isMjpeg = pathname.endsWith('.amp') || pathname.includes('media.amp');

  if (!isAllowedFormat(url.pathname, hostname)) {
    return NextResponse.json({ error: 'DATA UNAVAILABLE - unsupported video format' }, { status: 400 });
  }

  const provider = hostname === 'video.iowadot.gov'
    ? 'IA DOT'
    : hostname === 's2.ozarkstrafficoneview.com'
      ? 'MoDOT'
      : 'ODOT oktraffic';

  // MJPEG is a live, unbounded stream: pass it through, never cache it.
  if (isMjpeg) {
    const remaining = providerBackoffRemaining(host);
    if (remaining > 0) return rateLimitedJson(provider, host, remaining, 1);

    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 15_000);
    try {
      const upstream = await fetch(url.toString(), {
        headers: { 'User-Agent': 'MesoVortexWX/1.0', Accept: '*/*' },
        redirect: 'follow',
        cache: 'no-store',
        signal: ctrl.signal,
      });
      clearTimeout(timer);
      if (upstream.status === 429) {
        const backoff = noteProviderRateLimit(host, Number(upstream.headers.get('retry-after') || '0'));
        return rateLimitedJson(provider, host, backoff.retryAfterMs, backoff.retryCount);
      }
      if (!upstream.ok || !upstream.body) {
        return NextResponse.json({ error: 'DATA UNAVAILABLE - video unavailable' }, { status: 502 });
      }
      return new Response(upstream.body, {
        headers: {
          'Content-Type': upstream.headers.get('content-type') || 'multipart/x-mixed-replace',
          'Cache-Control': 'no-store',
          'X-MesoVortex-Provider': provider,
          'X-MesoVortex-Camera-Source': hostname,
          'Access-Control-Allow-Origin': '*',
        },
      });
    } catch {
      clearTimeout(timer);
      return NextResponse.json({ error: 'DATA UNAVAILABLE - video unreachable' }, { status: 502 });
    }
  }

  const isManifest = isHls || isDash;

  const result = await cachedProxyFetch(url.toString(), {
    provider,
    ttlMs: isManifest ? 10_000 : 5 * 60_000,
    staleTtlMs: isManifest ? 60_000 : 15 * 60_000,
    timeoutMs: 15_000,
    headers: { Accept: '*/*' },
    responseType: isManifest ? 'text' : 'buffer',
    validateFinalUrl: (finalUrl) =>
      finalUrl.protocol === 'https:' &&
      (VIDEO_HOSTS.has(finalUrl.hostname) ||
        Array.from(VIDEO_HOST_SUFFIXES).some((suffix) => finalUrl.hostname.endsWith(suffix))),
  });
  const headers = proxyInstrumentationHeaders(result);

  if (!result.ok) {
    if (result.rateLimited) {
      return NextResponse.json(
        { error: 'Provider temporarily rate limited', provider, host, retryAfterMs: result.retryAfterMs, retryCount: result.retryCount },
        { status: 429, headers: { ...headers, 'Cache-Control': 'no-store' } },
      );
    }
    return NextResponse.json({ error: 'DATA UNAVAILABLE - video unavailable' }, { status: 502, headers });
  }

  if (isManifest) {
    const text = typeof result.body === 'string' ? result.body : '';
    const rewritten = parseManifest(text, url.toString());
    return new Response(rewritten, {
      headers: {
        ...headers,
        'Content-Type': result.contentType || (isHls ? 'application/vnd.apple.mpegurl' : 'application/dash+xml'),
        'Cache-Control': 'public, max-age=10, stale-while-revalidate=60',
        'X-MesoVortex-Camera-Source': hostname,
        'Access-Control-Allow-Origin': '*',
      },
    });
  }

  // HLS/DASH segment or direct media file.
  const fallbackType = pathname.endsWith('.ts')
    ? 'video/mp2t'
    : pathname.endsWith('.m4s')
      ? 'video/iso.segment'
      : 'application/octet-stream';
  return new Response(result.body as ArrayBuffer, {
    headers: {
      ...headers,
      'Content-Type': result.contentType || fallbackType,
      'Cache-Control': 'public, max-age=300, stale-while-revalidate=900',
      'X-MesoVortex-Camera-Source': hostname,
      'Access-Control-Allow-Origin': '*',
    },
  });
}
