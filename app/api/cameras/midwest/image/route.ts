import { NextRequest, NextResponse } from 'next/server';
import {
  cachedProxyFetch,
  proxyInstrumentationHeaders,
  rateLimitedImageSvg,
} from '@/lib/cameras/proxy-cache';

export const dynamic = 'force-dynamic';

/**
 * Travel Midwest camera snapshot proxy. Only cctv.travelmidwest.com JPEG
 * snapshots are proxied (prevents open-proxy abuse). Images remain
 * © their DOT owners via Travel Midwest; attribution rendered in UI.
 *
 * Phase 34A: uses the shared camera proxy cache (TTL + stale-while-revalidate
 * + request dedup) and never fails hard on HTTP 429.
 */
const MIDWEST_HOST = 'cctv.travelmidwest.com';

export async function GET(req: NextRequest) {
  const target = req.nextUrl.searchParams.get('u') || '';
  let url: URL;
  try {
    url = new URL(target);
  } catch {
    return NextResponse.json({ error: 'DATA UNAVAILABLE - invalid camera image URL' }, { status: 400 });
  }
  if (url.protocol !== 'https:' || url.hostname !== MIDWEST_HOST || !/\.(jpe?g|png)$/i.test(url.pathname)) {
    return NextResponse.json({ error: 'DATA UNAVAILABLE - camera image host not allowed' }, { status: 403 });
  }

  const result = await cachedProxyFetch(url.toString(), {
    provider: 'Travel Midwest',
    ttlMs: 30_000,
    staleTtlMs: 10 * 60_000,
    timeoutMs: 12_000,
    headers: { Accept: 'image/*' },
    validateFinalUrl: (finalUrl) => finalUrl.protocol === 'https:' && finalUrl.hostname === MIDWEST_HOST,
  });
  const headers = proxyInstrumentationHeaders(result);

  if (!result.ok) {
    if (result.rateLimited) {
      return new Response(rateLimitedImageSvg('Travel Midwest'), {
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

  const type = result.contentType || 'image/jpeg';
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
      'X-MesoVortex-Camera-Source': 'Travel Midwest',
    },
  });
}
