import { NextRequest, NextResponse } from 'next/server';
import {
  cachedProxyFetch,
  proxyInstrumentationHeaders,
  rateLimitedImageSvg,
} from '@/lib/cameras/proxy-cache';

export const dynamic = 'force-dynamic';

/**
 * Phase 30B/31/34A — host-restricted snapshot proxy for the regional and
 * national camera sources.
 *
 * Only hosts that actually serve still images are accepted:
 *   layers.idrivearkansas.com   (AR, PNG at /cameras/<id>.jpg)
 *   images-webcams.windy.com    (TX, JPEG)
 *   tnsnapshots.com             (TN, PNG; redirects /thumbs/x.flv.png -> /x.png)
 *   images-dis.divas.cloud      (FL, JPG at /DGI/chan-<id>_h.jpg)
 *   pws.trafficwise.org         (KY, JPG at /pullover/<id>.jpg; redirects to 511in.org)
 *   511in.org                   (KY snapshot mirror, JPG at /pullover/<id>.jpg)
 *   www.trimarc.org             (KY Memphis-area camera snapshots)
 *   snapshot.navigator.dot.ga.gov (GA, PNG at /thumbs/GDOT-CCTV-<id>.flv.png)
 *   atmsqf.iowadot.gov          (IA, JPEG at /SNAPSHOTS/PUBLIC/<region>/<id>.jpeg)
 *
 * The final URL is checked after redirects as well, so a compromised upstream
 * cannot turn this into an open proxy.
 *
 * Phase 34A: snapshots flow through the shared camera proxy cache. Fresh copies
 * are served from memory, concurrent requests share one upstream call, stale
 * copies are served while one background refresh runs, and a 429 never breaks
 * the modal — the provider is put in exponential backoff and the last cached
 * copy (or an honest "Provider temporarily rate limited" card) is returned.
 */
const IMAGE_HOSTS = new Set([
  'layers.idrivearkansas.com',
  'images-webcams.windy.com',
  'tnsnapshots.com',
  'images-dis.divas.cloud',
  'pws.trafficwise.org',
  '511in.org',
  'www.trimarc.org',
  'snapshot.navigator.dot.ga.gov',
  'atmsqf.iowadot.gov',
]);

const PROVIDER_BY_HOST: Record<string, string> = {
  'layers.idrivearkansas.com': 'AR iDrive Arkansas',
  'images-webcams.windy.com': 'TX DriveTexas (Windy)',
  'tnsnapshots.com': 'TN SmartWay',
  'images-dis.divas.cloud': 'FL511',
  'pws.trafficwise.org': 'KYTC Trafficwise',
  '511in.org': 'KY 511',
  'www.trimarc.org': 'KY Trimarc',
  'snapshot.navigator.dot.ga.gov': 'GA NaviGAtor',
  'atmsqf.iowadot.gov': 'IA DOT',
};

export async function GET(req: NextRequest) {
  const target = req.nextUrl.searchParams.get('u') || '';
  let url: URL;
  try {
    url = new URL(target);
  } catch {
    return NextResponse.json({ error: 'DATA UNAVAILABLE - invalid camera image URL' }, { status: 400 });
  }
  if (url.protocol !== 'https:' || !IMAGE_HOSTS.has(url.hostname) || !/\.(jpe?g|png)$/i.test(url.pathname)) {
    return NextResponse.json({ error: 'DATA UNAVAILABLE - camera image host not allowed' }, { status: 403 });
  }

  const provider = PROVIDER_BY_HOST[url.hostname] || url.hostname;
  const result = await cachedProxyFetch(url.toString(), {
    provider,
    ttlMs: 30_000,
    staleTtlMs: 10 * 60_000,
    timeoutMs: 12_000,
    headers: { Accept: 'image/*' },
    validateFinalUrl: (finalUrl) => finalUrl.protocol === 'https:' && IMAGE_HOSTS.has(finalUrl.hostname),
  });
  const headers = proxyInstrumentationHeaders(result);

  if (!result.ok) {
    // Never fail hard on rate limiting: show an honest placeholder that the
    // <img> element can actually render. Other failures keep the JSON error.
    if (result.rateLimited) {
      return new Response(rateLimitedImageSvg(provider), {
        status: 200,
        headers: {
          ...headers,
          'Content-Type': 'image/svg+xml; charset=utf-8',
          'Cache-Control': 'no-store',
        },
      });
    }
    return NextResponse.json({ error: 'DATA UNAVAILABLE - camera image unavailable' }, { status: 502, headers });
  }

  const type = result.contentType || '';
  if (!type.startsWith('image/')) {
    return NextResponse.json({ error: 'DATA UNAVAILABLE - camera image unavailable' }, { status: 502, headers });
  }

  return new Response(result.body as ArrayBuffer, {
    status: 200,
    headers: {
      ...headers,
      'Content-Type': type,
      'Cache-Control': result.cacheState === 'fresh'
        ? 'public, max-age=60, stale-while-revalidate=120'
        : 'public, max-age=15, stale-while-revalidate=60',
      'X-MesoVortex-Camera-Source': result.host,
    },
  });
}
