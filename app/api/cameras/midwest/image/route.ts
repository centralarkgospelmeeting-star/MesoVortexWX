import { NextRequest, NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

/**
 * Travel Midwest camera snapshot proxy. Only cctv.travelmidwest.com JPEG
 * snapshots are proxied (prevents open-proxy abuse). Images remain
 * © their DOT owners via Travel Midwest; attribution rendered in UI.
 */
export async function GET(req: NextRequest) {
  const target = req.nextUrl.searchParams.get('u') || '';
  let url: URL;
  try {
    url = new URL(target);
  } catch {
    return NextResponse.json({ error: 'DATA UNAVAILABLE - invalid camera image URL' }, { status: 400 });
  }
  if (url.hostname !== 'cctv.travelmidwest.com' || !/\.(jpe?g|png)$/i.test(url.pathname)) {
    return NextResponse.json({ error: 'DATA UNAVAILABLE - camera image host not allowed' }, { status: 403 });
  }
  try {
    const upstream = await fetch(url.toString(), {
      headers: { 'User-Agent': 'MesoVortexWX/1.0' },
      next: { revalidate: 60 },
    });
    if (!upstream.ok) {
      return NextResponse.json({ error: 'DATA UNAVAILABLE - camera image unavailable' }, { status: 502 });
    }
    const buffer = await upstream.arrayBuffer();
    return new Response(buffer, {
      headers: {
        'Content-Type': upstream.headers.get('content-type') || 'image/jpeg',
        'Cache-Control': 'public, max-age=60, stale-while-revalidate=120',
        'X-MesoVortex-Camera-Source': 'Travel Midwest',
      },
    });
  } catch {
    return NextResponse.json({ error: 'DATA UNAVAILABLE - camera image unreachable' }, { status: 502 });
  }
}
