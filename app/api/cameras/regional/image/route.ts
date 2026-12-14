import { NextRequest, NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

/**
 * Phase 30B/31 — host-restricted snapshot proxy for the regional and national
 * camera sources.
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
  try {
    const upstream = await fetch(url.toString(), {
      headers: { 'User-Agent': 'MesoVortexWX/1.0', Accept: 'image/*' },
      redirect: 'follow',
      cache: 'no-store',
      signal: AbortSignal.timeout(15_000),
    });
    let finalHost = '';
    try { finalHost = new URL(upstream.url).hostname; } catch { finalHost = ''; }
    const type = upstream.headers.get('content-type') || '';
    if (!upstream.ok || !type.startsWith('image/') || !IMAGE_HOSTS.has(finalHost)) {
      return NextResponse.json({ error: 'DATA UNAVAILABLE - camera image unavailable' }, { status: 502 });
    }
    return new Response(await upstream.arrayBuffer(), {
      headers: {
        'Content-Type': type,
        'Cache-Control': 'public, max-age=60, stale-while-revalidate=120',
        'X-MesoVortex-Camera-Source': finalHost,
      },
    });
  } catch {
    return NextResponse.json({ error: 'DATA UNAVAILABLE - camera image unreachable' }, { status: 502 });
  }
}
