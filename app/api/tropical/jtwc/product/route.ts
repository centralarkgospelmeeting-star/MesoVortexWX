import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

const USER_AGENT = 'MesoVortexWX/2.0 (tropical products; contact@mesovortexwx.internal)';

export async function GET(req: Request) {
  const target = new URL(req.url).searchParams.get('url');
  const fetchedAt = new Date().toISOString();

  if (!target) {
    return NextResponse.json(
      { ok: false, error: 'A JTWC product URL is required.', fetchedAt },
      { status: 200, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  let url: URL;
  try {
    url = new URL(target);
  } catch {
    return NextResponse.json(
      { ok: false, error: 'Invalid JTWC product URL.', fetchedAt },
      { status: 200, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  // Official JTWC text products only.
  if (!/(^|\.)metoc\.navy\.mil$/i.test(url.hostname)) {
    return NextResponse.json(
      { ok: false, source: url.toString(), error: 'Only official metoc.navy.mil product URLs are accepted.', fetchedAt },
      { status: 200, headers: { 'Cache-Control': 'no-store' } }
    );
  }
  if (!/(\.txt)$/i.test(url.pathname)) {
    return NextResponse.json(
      { ok: false, source: url.toString(), error: 'Only JTWC .txt product files are read by this reader.', fetchedAt },
      { status: 200, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  try {
    const res = await fetch(url.toString(), {
      cache: 'no-store',
      headers: { 'User-Agent': USER_AGENT, Accept: 'text/plain, */*;q=0.8' },
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) {
      return NextResponse.json(
        { ok: false, source: url.toString(), error: `JTWC product HTTP ${res.status}`, fetchedAt },
        { status: 200, headers: { 'Cache-Control': 'no-store' } }
      );
    }
    const text = (await res.text()).replace(/\r\n?/g, '\n').replace(/[ \t]+$/gm, '').trim();
    if (!text) {
      return NextResponse.json(
        { ok: false, source: url.toString(), error: 'The JTWC product contained no text.', fetchedAt },
        { status: 200, headers: { 'Cache-Control': 'no-store' } }
      );
    }
    return NextResponse.json(
      { ok: true, source: url.toString(), text, fetchedAt },
      { headers: { 'Cache-Control': 'public, max-age=300, stale-while-revalidate=600' } }
    );
  } catch (err: any) {
    return NextResponse.json(
      {
        ok: false,
        source: url.toString(),
        error: err?.name === 'TimeoutError' ? 'JTWC product request timed out.' : String(err?.message || err),
        fetchedAt,
      },
      { status: 200, headers: { 'Cache-Control': 'no-store' } }
    );
  }
}