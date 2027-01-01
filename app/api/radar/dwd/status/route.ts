import { NextResponse } from 'next/server';
import { cachedProxyFetch } from '@/lib/cameras/proxy-cache';

export const dynamic = 'force-dynamic';

/**
 * DWD Open Data radar availability (§5) — metadata/availability only.
 *
 * DWD publishes radar composites as per-elevation HDF5 bundles
 * (weather/radar/composite/rv/composite_rv_LATEST.tar, ~5.7 MB, updated
 * every 5 min) and RADOLAN grids (weather/radar/radolan/rw/*.hdf5).
 * Rendering them correctly requires verified RADOLAN stereographic
 * georeferencing — that verification is a separate task, so this route
 * reports product availability/timestamps honestly and serves NO imagery.
 * No scraping beyond the public directory listings DWD itself publishes.
 */

type ProductInfo = {
  id: string;
  label: string;
  directoryUrl: string;
  latestFile: string | null;
  fileTimestampUtc: string | null;
  updateMinutes: number | null;
};

function parseFileTimestamp(name: string): string | null {
  // composite_rv_20270101_0350_000-hd5 / raa01-rw_10000-2701010220-dwd---bin.hdf5
  const m = name.match(/(\d{4})(\d{2})(\d{2})_(\d{2})(\d{2})/) || name.match(/-(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})-/);
  if (!m) return null;
  const [, a, b, c, hh, mm] = m;
  const year = a.length === 4 ? Number(a) : 2000 + Number(a);
  const iso = `${year}-${b}-${c}T${hh}:${mm}:00Z`;
  return Number.isFinite(Date.parse(iso)) ? iso : null;
}

async function latestFromListing(directoryUrl: string): Promise<{ file: string | null; ts: string | null }> {
  const result = await cachedProxyFetch(directoryUrl, {
    provider: 'DWD Open Data',
    ttlMs: 5 * 60_000,
    staleTtlMs: 20 * 60_000,
    timeoutMs: 20_000,
    headers: { Accept: 'text/html', 'User-Agent': 'MesoVortexWX/2.0' },
    responseType: 'text',
  });
  if (!result.ok) return { file: null, ts: null };
  const html = result.body as string;
  // Prefer the explicit *_LATEST alias when present; else the lexicographically last timestamped file.
  const hrefs = Array.from(html.matchAll(/href="([^"]+)"/g)).map((m) => m[1]).filter((h) => !h.startsWith('../') && h !== '.' && h !== '/');
  const latestAlias = hrefs.find((h) => /LATEST/i.test(h));
  const file = latestAlias || [...hrefs].sort().pop() || null;
  return { file, ts: file ? parseFileTimestamp(file) : null };
}

export async function GET() {
  const defs: Array<Omit<ProductInfo, 'latestFile' | 'fileTimestampUtc'> & { dir: string }> = [
    {
      id: 'dwd-rv-composite',
      label: 'DWD Reflectivity Composite (RV, per-elevation HDF5 bundles)',
      directoryUrl: 'https://opendata.dwd.de/weather/radar/composite/rv/',
      dir: 'https://opendata.dwd.de/weather/radar/composite/rv/',
      updateMinutes: 5,
    },
    {
      id: 'dwd-radolan-rw',
      label: 'DWD RADOLAN RW (precipitation, HDF5)',
      directoryUrl: 'https://opendata.dwd.de/weather/radar/radolan/rw/',
      dir: 'https://opendata.dwd.de/weather/radar/radolan/rw/',
      updateMinutes: 10,
    },
  ];

  const products: ProductInfo[] = [];
  for (const d of defs) {
    const { file, ts } = await latestFromListing(d.dir).catch(() => ({ file: null, ts: null }));
    products.push({
      id: d.id,
      label: d.label,
      directoryUrl: d.directoryUrl,
      latestFile: file,
      fileTimestampUtc: ts,
      updateMinutes: d.updateMinutes,
    });
  }

  const anyAvailable = products.some((p) => p.latestFile);
  return NextResponse.json(
    {
      available: anyAvailable,
      provider: 'Deutscher Wetterdienst (DWD) Open Data',
      products,
      imagery: 'UNAVAILABLE - HDF5 rendering pending RADOLAN georeference verification (see docs/RADAR-EXPANSION.md)',
      attribution: 'DWD Open Data (CC BY 4.0)',
      fetchedAt: new Date().toISOString(),
    },
    { headers: { 'Cache-Control': 'public, max-age=300, stale-while-revalidate=600' } },
  );
}
