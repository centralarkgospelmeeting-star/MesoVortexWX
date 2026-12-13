import { NextRequest, NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

/**
 * Phase 30B — host-restricted snapshot proxy for the regional camera sources.
 *
 * Only the three hosts that actually serve still images are accepted:
 *   layers.idrivearkansas.com  (AR, PNG at /cameras/<id>.jpg)
 *   images-webcams.windy.com   (TX, JPEG)
 *   tnsnapshots.com            (TN, PNG; redirects /thumbs/x.flv.png -> /x.png)
 *
 * The final URL is checked after redirects as well, so a compromised upstream
 * cannot turn this into an open proxy.
 */
const IMAGE_HOSTS = new Set([
  'layers.idrivearkansas.com',
  'images-webcams.windy.com',
  'tnsnapshots.com',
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
