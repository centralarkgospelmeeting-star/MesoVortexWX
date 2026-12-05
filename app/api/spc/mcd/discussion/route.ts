import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

const SPC_MD_BASE = 'https://www.spc.noaa.gov/products/md';

type ParsedMcd = {
  number: string;
  title: string;
  office: string | null;
  issuedText: string | null;
  valid: string | null;
  areas: string | null;
  concerning: string | null;
  watchProbability: number | null;
  summary: string | null;
  discussion: string | null;
  forecaster: string | null;
  peakWind: string | null;
  peakHail: string | null;
  text: string;
  sourceUrl: string;
};

function decodeHtml(value: string): string {
  return value
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#(\d+);/g, (_m, code) => String.fromCharCode(Number(code)))
    .replace(/\r\n?/g, '\n');
}

function cleanText(value: string): string {
  return value.replace(/[ \t]+$/gm, '').replace(/\n{4,}/g, '\n\n\n').trim();
}

function oneLine(value: string | null | undefined): string | null {
  if (!value) return null;
  const line = value.replace(/\s+/g, ' ').trim();
  return line || null;
}

function parseMcd(number: string, html: string): ParsedMcd {
  const preMatch = html.match(/<pre[^>]*>([\s\S]*?)<\/pre>/i);
  const text = cleanText(decodeHtml(preMatch?.[1] || ''));
  const title = text.match(/Mesoscale Discussion\s+(\d{3,4})/i);
  const office = text.match(/^\s*(NWS Storm Prediction Center[^\n]*)$/im);
  const issuedText = text.match(/NWS Storm Prediction Center[^\n]*\n\s*([^\n]+)/i);
  const valid = text.match(/Valid\s+([0-9]{6}Z\s*-\s*[0-9]{6}Z)/i);
  const areas = text.match(/Areas affected\.\.\.\s*([^\n]+)/i);
  const concerning = text.match(/Concerning\.\.\.\s*([^\n]+)/i);
  const watchProbability = text.match(/Probability of Watch Issuance\.\.\.\s*(\d{1,3})\s*percent/i);
  const summary = text.match(/SUMMARY\.\.\.\s*([\s\S]*?)(?=\n\s*DISCUSSION\.\.\.)/i);
  const discussion = text.match(/DISCUSSION\.\.\.\s*([\s\S]*?)(?=\n\s*\.\.[A-Za-z0-9/.-]+\.\.|\n\s*\.\.\.Please see|\n\s*ATTN\.\.\.|$)/i);
  const forecaster = text.match(/\.\.([A-Za-z0-9/.-]+)\.\.\s+\d{2}\/\d{2}\/\d{4}/);
  const peakWind = text.match(/MOST PROBABLE PEAK WIND GUST\.\.\.\s*([^\n]+)/i);
  const peakHail = text.match(/MOST PROBABLE PEAK HAIL SIZE\.\.\.\s*([^\n]+)/i);

  return {
    number: oneLine(title?.[1]) || number,
    title: oneLine(title?.[0]) || `Mesoscale Discussion ${number}`,
    office: oneLine(office?.[1]),
    issuedText: oneLine(issuedText?.[1]),
    valid: oneLine(valid?.[1]),
    areas: oneLine(areas?.[1]),
    concerning: oneLine(concerning?.[1]),
    watchProbability: watchProbability ? Number(watchProbability[1]) : null,
    summary: summary ? cleanText(summary[1]) : null,
    discussion: discussion ? cleanText(discussion[1]) : null,
    forecaster: oneLine(forecaster?.[1]),
    peakWind: oneLine(peakWind?.[1]),
    peakHail: oneLine(peakHail?.[1]),
    text,
    sourceUrl: `${SPC_MD_BASE}/md${number}.html`,
  };
}

export async function GET(req: Request) {
  const fetchedAt = new Date().toISOString();
  const raw = new URL(req.url).searchParams.get('number') || '';
  const digits = raw.replace(/\D/g, '');
  const number = digits ? digits.slice(-4).padStart(4, '0') : '';

  if (!number) {
    return NextResponse.json(
      { ok: false, available: false, source: SPC_MD_BASE, fetchedAt, error: 'A valid SPC mesoscale discussion number is required.' },
      { status: 200, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  const sourceUrl = `${SPC_MD_BASE}/md${number}.html`;

  try {
    const res = await fetch(sourceUrl, {
      cache: 'no-store',
      headers: {
        Accept: 'text/html,application/xhtml+xml',
        'User-Agent': 'MesoVortexWX/2.0 (SPC mesoscale discussion reader)',
      },
      signal: AbortSignal.timeout(15000),
    });

    if (!res.ok) {
      return NextResponse.json(
        { ok: false, available: false, number, source: sourceUrl, fetchedAt, error: `SPC discussion returned HTTP ${res.status}.` },
        { status: 200, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    const html = await res.text();
    const parsed = parseMcd(number, html);
    if (!parsed.text) {
      return NextResponse.json(
        { ok: false, available: false, number, source: sourceUrl, fetchedAt, error: 'SPC discussion page contained no product text.' },
        { status: 200, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    return NextResponse.json(
      {
        ok: true,
        available: true,
        source: sourceUrl,
        sourcePage: 'https://www.spc.noaa.gov/products/md/',
        fetchedAt,
        ...parsed,
      },
      { headers: { 'Cache-Control': 'public, max-age=300, stale-while-revalidate=600' } }
    );
  } catch (err: any) {
    return NextResponse.json(
      {
        ok: false,
        available: false,
        number,
        source: sourceUrl,
        fetchedAt,
        error: err?.name === 'TimeoutError' ? 'SPC discussion request timed out.' : String(err?.message || err),
      },
      { status: 200, headers: { 'Cache-Control': 'no-store' } }
    );
  }
}
