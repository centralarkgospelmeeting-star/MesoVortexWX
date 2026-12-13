import { NextRequest, NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const minutes = Math.min(180, Math.max(5, Number(searchParams.get('minutes') || 60)));
  const lat = searchParams.get('lat');
  const lon = searchParams.get('lon');
  const radiusKm = Number(searchParams.get('radiusKm') || 150);

  try {
    // Phase 30 audit: OU now requires an Authorization token (license-gated
    // API). Support MPING_API_KEY when configured; without it, fail honestly
    // with a key-required message instead of an opaque upstream 502.
    const apiKey = process.env.MPING_API_KEY || '';
    const url = `https://mping.ou.edu/mping/api/v2/reports?minutes=${minutes}`;
    const headers: Record<string, string> = { Accept: 'application/json', 'User-Agent': 'MesoVortexWX/1.0' };
    if (apiKey) headers.Authorization = `Token ${apiKey}`;
    const res = await fetch(url, {
      headers,
      next: { revalidate: 60 },
    });

    if (!res.ok) {
      if (!apiKey && (res.status === 401 || res.status === 403 || res.status === 404)) {
        return NextResponse.json(
          { error: 'DATA UNAVAILABLE - mPING API requires a license token (set MPING_API_KEY on the server).', status: res.status, _meta: { ok: false, source: 'NSSL mPING', reason: 'MISSING_ENV' } },
          { status: 503 }
        );
      }
      return NextResponse.json(
        { error: 'mPING upstream unavailable', status: res.status },
        { status: 502 }
      );
    }

    const data = await res.json();
    let features = Array.isArray(data?.features) ? data.features : Array.isArray(data) ? data : [];

    if (lat && lon && features.length) {
      const clat = Number(lat);
      const clon = Number(lon);
      if (!Number.isNaN(clat) && !Number.isNaN(clon)) {
        features = features.filter((f: any) => {
          const coords = f?.geometry?.coordinates;
          if (!coords || coords.length < 2) return false;
          const [flon, flat] = coords;
          const dLat = ((flat - clat) * Math.PI) / 180;
          const dLon = ((flon - clon) * Math.PI) / 180;
          const a =
            Math.sin(dLat / 2) ** 2 +
            Math.cos((clat * Math.PI) / 180) *
              Math.cos((flat * Math.PI) / 180) *
              Math.sin(dLon / 2) ** 2;
          const km = 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
          return km <= radiusKm;
        });
      }
    }

    return NextResponse.json({
      type: 'FeatureCollection',
      features,
      meta: {
        source: 'NSSL mPING',
        minutes,
        count: features.length,
        fetchedAt: new Date().toISOString(),
      },
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: 'mPING fetch failed', detail: String(err?.message || err) },
      { status: 500 }
    );
  }
}
