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
 *   public.carsprogram.org      (MN/NY preview stills at /cameras/<state>/<id>; no file extension)
 *   nyctmc.org                  (NYC DOT stills at /api/cameras/<uuid>/image; no file extension)
 *   www.dot.nd.gov              (ND stills at /travel-info/cameras/*.jpg)
 *   sd.cdn.iteris-atis.com      (SD stills at /camera_images/<id>/<view>/latest.jpg)
 *
 * Some preview endpoints serve images without a file extension in the URL
 * (public.carsprogram.org camera paths, nyctmc.org API camera paths).
 * Those are allowed explicitly; the content-type is still verified after
 * the fetch so only real images are served.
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
  'public.carsprogram.org',
  'nyctmc.org',
  'www.dot.nd.gov',
  'sd.cdn.iteris-atis.com',
  'cctv.travelmidwest.com',
  'www.lakecountypassage.com',
  'traffic.houstontranstar.org',
  'www.houstontranstar.org',
  'cameras.alertcalifornia.org',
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
  'public.carsprogram.org': 'MN/NY 511x preview',
  'nyctmc.org': 'NYC DOT',
  'www.dot.nd.gov': 'ND DOT',
  'sd.cdn.iteris-atis.com': 'SD 511',
  'cctv.travelmidwest.com': 'IL IDOT (Travel Midwest)',
  'www.lakecountypassage.com': 'IL Lake County Passage',
  'traffic.houstontranstar.org': 'TX DriveTexas (Houston TranStar)',
  'www.houstontranstar.org': 'TX DriveTexas (Houston TranStar)',
  'cameras.alertcalifornia.org': 'ALERTCalifornia (UCSD)',
};

export async function GET(req: NextRequest) {
  const target = req.nextUrl.searchParams.get('u') || '';
  let url: URL;
  try {
    url = new URL(target);
  } catch {
    return NextResponse.json({ error: 'DATA UNAVAILABLE - invalid camera image URL' }, { status: 400 });
  }
  const hasImageExtension = /\.(jpe?g|png)$/i.test(url.pathname);
  // Preview stills from public.carsprogram.org and nyctmc.org carry no file
  // extension in the URL but serve real images (verified content-type below).
  const isPreviewEndpoint =
    (url.hostname === 'public.carsprogram.org' && url.pathname.startsWith('/cameras/')) ||
    (url.hostname === 'nyctmc.org' && url.pathname.startsWith('/api/cameras/')) ||
    (url.hostname === 'cctv.travelmidwest.com' && url.pathname.startsWith('/snapshots/')) ||
    // MDOT snapshot refresher (extension-less /thumbnail?…&format=jpg),
    // served from dynamically-allocated *.mdottraffic.com streaming hosts.
    (url.hostname.endsWith('.mdottraffic.com') && url.pathname === '/thumbnail');
  const hostAllowed = IMAGE_HOSTS.has(url.hostname) || url.hostname.endsWith('.mdottraffic.com');
  if (url.protocol !== 'https:' || !hostAllowed || !(hasImageExtension || isPreviewEndpoint)) {
    return NextResponse.json({ error: 'DATA UNAVAILABLE - camera image host not allowed' }, { status: 403 });
  }

  const provider = PROVIDER_BY_HOST[url.hostname] || url.hostname;
  const result = await cachedProxyFetch(url.toString(), {
    provider,
    ttlMs: 30_000,
    staleTtlMs: 10 * 60_000,
    timeoutMs: 12_000,
    headers: { Accept: 'image/*' },
    validateFinalUrl: (finalUrl) =>
      finalUrl.protocol === 'https:' &&
      (IMAGE_HOSTS.has(finalUrl.hostname) || finalUrl.hostname.endsWith('.mdottraffic.com')),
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
