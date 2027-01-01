import { NextRequest, NextResponse } from 'next/server';
import { cachedProxyFetch, proxyInstrumentationHeaders } from '@/lib/cameras/proxy-cache';
import { FAA_IMAGE_HOST, fetchFaaLatestImage } from '@/lib/cameras/faa';

export const dynamic = 'force-dynamic';

/**
 * Lazy latest-still proxy for one FAA directional camera.
 *
 * The popup requests ?cameraId=<id>; this route resolves the newest FAA
 * image metadata server-side, then proxies the JPEG bytes from the FAA
 * static host (allowlist: images.wcams-static.faa.gov only, re-validated
 * after redirects). The capture timestamp is returned in
 * X-Faa-Image-Datetime so the UI can show the true still time — FAA stills
 * refresh every few minutes and are never presented as continuous video.
 *
 * Errors are honest JSON (502), never a fabricated image.
 */
const IMAGE_HOST_ALLOWLIST = new Set([FAA_IMAGE_HOST]);

export async function GET(req: NextRequest) {
  const cameraIdRaw = req.nextUrl.searchParams.get('cameraId') || '';
  const cameraId = Number(cameraIdRaw);
  if (!/^\d+$/.test(cameraIdRaw) || !Number.isFinite(cameraId) || cameraId <= 0) {
    return NextResponse.json(
      { error: 'DATA UNAVAILABLE - invalid FAA cameraId' },
      { status: 400 },
    );
  }

  let latest;
  try {
    latest = await fetchFaaLatestImage(cameraId);
  } catch (error) {
    return NextResponse.json(
      { error: 'DATA UNAVAILABLE - FAA image metadata unavailable', detail: (error as Error)?.message },
      { status: 502, headers: { 'Cache-Control': 'no-store' } },
    );
  }
  if (!latest) {
    return NextResponse.json(
      { error: 'DATA UNAVAILABLE - no FAA image on record for this camera' },
      { status: 404, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  let target: URL;
  try {
    target = new URL(latest.imageUri);
  } catch {
    return NextResponse.json({ error: 'DATA UNAVAILABLE - invalid FAA image URL' }, { status: 502 });
  }
  if (target.protocol !== 'https:' || !IMAGE_HOST_ALLOWLIST.has(target.hostname)) {
    return NextResponse.json({ error: 'DATA UNAVAILABLE - FAA image host not allowed' }, { status: 403 });
  }

  const result = await cachedProxyFetch(target.toString(), {
    provider: 'FAA WeatherCams images',
    ttlMs: 45_000,
    staleTtlMs: 10 * 60_000,
    timeoutMs: 15_000,
    headers: { Accept: 'image/*' },
    validateFinalUrl: (finalUrl) => finalUrl.protocol === 'https:' && IMAGE_HOST_ALLOWLIST.has(finalUrl.hostname),
  });
  const headers = proxyInstrumentationHeaders(result);

  if (!result.ok) {
    return NextResponse.json(
      { error: 'DATA UNAVAILABLE - FAA image unavailable' },
      { status: 502, headers },
    );
  }
  const type = result.contentType || '';
  if (!type.startsWith('image/')) {
    return NextResponse.json(
      { error: 'DATA UNAVAILABLE - FAA image unavailable' },
      { status: 502, headers },
    );
  }

  return new Response(result.body as ArrayBuffer, {
    status: 200,
    headers: {
      ...headers,
      'Content-Type': type,
      'Cache-Control': 'public, max-age=45, stale-while-revalidate=120',
      'X-Faa-Image-Datetime': latest.imageDatetime || '',
      'X-MesoVortex-Camera-Source': 'FAA WeatherCams (images.wcams-static.faa.gov)',
    },
  });
}
