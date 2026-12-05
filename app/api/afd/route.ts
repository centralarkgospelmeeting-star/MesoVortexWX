import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

const NWS_API = 'https://api.weather.gov';
const LOCATIONS_URL = `${NWS_API}/products/types/AFD/locations`;
const USER_AGENT = 'MesoVortexWX/2.0 (operational products; contact@mesovortexwx.internal)';

type Locations = Record<string, string>;

async function fetchJson(url: string, timeoutMs = 12000): Promise<{ ok: true; data: any } | { ok: false; error: string }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      cache: 'no-store',
      signal: controller.signal,
      headers: {
        Accept: 'application/ld+json, application/json;q=0.9, */*;q=0.8',
        'User-Agent': USER_AGENT,
      },
    });
    if (!res.ok) return { ok: false, error: `Upstream HTTP ${res.status}` };
    return { ok: true, data: await res.json() };
  } catch (err: any) {
    return { ok: false, error: err?.name === 'AbortError' ? `Timeout after ${timeoutMs}ms` : String(err?.message || err) };
  } finally {
    clearTimeout(timer);
  }
}

function normalizeText(value: unknown): string {
  return String(value ?? '')
    .replace(/\r\n?/g, '\n')
    .replace(/[ \t]+$/gm, '')
    .replace(/\n{4,}/g, '\n\n\n')
    .trim();
}

function officeFromForecastOffice(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const match = /\/offices\/([A-Z]{3})\/?$/i.exec(value.trim());
  return match ? match[1].toUpperCase() : null;
}

function resolveOfficeFromPayload(payload: any): string | null {
  return officeFromForecastOffice(payload?.properties?.forecastOffice) ?? officeFromForecastOffice(payload?.forecastOffice);
}

async function resolveOffice(lat: number, lon: number): Promise<string | null> {
  const result = await fetchJson(`${NWS_API}/points/${lat.toFixed(4)},${lon.toFixed(4)}`, 10000);
  if (!result.ok) return null;
  return resolveOfficeFromPayload(result.data);
}

async function latestProduct(office: string): Promise<any | null> {
  const result = await fetchJson(`${NWS_API}/products/types/AFD/locations/${office}`, 12000);
  if (!result.ok) return null;
  const graph = Array.isArray(result.data?.['@graph']) ? result.data['@graph'] : [];
  const products = graph.filter((entry: any) => entry?.id && String(entry?.productCode || 'AFD').toUpperCase() === 'AFD');
  if (!products.length) return null;
  products.sort((a: any, b: any) => Date.parse(b.issuanceTime || 0) - Date.parse(a.issuanceTime || 0));
  return products[0];
}

export async function GET(req: Request) {
  const fetchedAt = new Date().toISOString();
  const params = new URL(req.url).searchParams;

  if (params.get('list') === '1') {
    const result = await fetchJson(LOCATIONS_URL, 12000);
    if (!result.ok) {
      return NextResponse.json(
        { ok: false, source: LOCATIONS_URL, fetchedAt, error: result.error, locations: {} },
        { status: 200, headers: { 'Cache-Control': 'no-store' } }
      );
    }
    const raw = result.data?.locations;
    const locations: Locations = {};
    if (raw && typeof raw === 'object') {
      for (const [office, name] of Object.entries(raw)) {
        if (/^[A-Z]{3}$/.test(office) && typeof name === 'string') locations[office] = name;
      }
    }
    return NextResponse.json(
      { ok: true, source: LOCATIONS_URL, fetchedAt, locations },
      { headers: { 'Cache-Control': 'public, max-age=3600, stale-while-revalidate=7200' } }
    );
  }

  const requestedOffice = (params.get('office') || '').trim().toUpperCase();
  const lat = Number(params.get('lat'));
  const lon = Number(params.get('lon'));

  let office: string | null = /^[A-Z]{3}$/.test(requestedOffice) ? requestedOffice : null;
  let resolvedFrom: 'request' | 'point' | null = office ? 'request' : null;

  if (!office && Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180) {
    office = await resolveOffice(lat, lon);
    resolvedFrom = office ? 'point' : null;
  }

  if (!office) {
    return NextResponse.json(
      {
        ok: false,
        source: LOCATIONS_URL,
        fetchedAt,
        error: 'No AFD office selected and the map point could not be resolved to a Weather Forecast Office.',
      },
      { status: 200, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  const summary = await latestProduct(office);
  if (!summary?.id) {
    return NextResponse.json(
      {
        ok: false,
        office,
        resolvedFrom,
        source: `${NWS_API}/products/types/AFD/locations/${office}`,
        fetchedAt,
        error: `No recent Area Forecast Discussion is available for ${office}.`,
      },
      { status: 200, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  const product = await fetchJson(`${NWS_API}/products/${summary.id}`, 12000);
  if (!product.ok) {
    return NextResponse.json(
      {
        ok: false,
        office,
        resolvedFrom,
        productId: summary.id,
        source: `${NWS_API}/products/${summary.id}`,
        fetchedAt,
        error: product.error,
      },
      { status: 200, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  const text = normalizeText(product.data?.productText);
  if (!text) {
    return NextResponse.json(
      {
        ok: false,
        office,
        resolvedFrom,
        productId: summary.id,
        source: `${NWS_API}/products/${summary.id}`,
        fetchedAt,
        error: 'The upstream AFD product contained no text.',
      },
      { status: 200, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  const issuingOffice = String(product.data?.issuingOffice || summary.issuingOffice || office).toUpperCase();
  const wfo = issuingOffice.replace(/^K/, '').slice(-3) || office;

  return NextResponse.json(
    {
      ok: true,
      office,
      wfo,
      resolvingOffice: issuingOffice,
      resolvedFrom,
      productId: summary.id,
      productName: String(product.data?.productName || 'Area Forecast Discussion'),
      productCode: String(product.data?.productCode || 'AFD'),
      wmoCollectiveId: product.data?.wmoCollectiveId || summary.wmoCollectiveId || null,
      issuanceTime: product.data?.issuanceTime || summary.issuanceTime || null,
      text,
      source: `${NWS_API}/products/${summary.id}`,
      sourcePage: `https://forecast.weather.gov/product.php?site=${encodeURIComponent(wfo)}&issuedby=${encodeURIComponent(wfo)}&product=AFD&format=CI&version=1&glossary=0`,
      fetchedAt,
    },
    { headers: { 'Cache-Control': 'public, max-age=120, stale-while-revalidate=300' } }
  );
}
