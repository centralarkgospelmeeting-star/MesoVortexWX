import { resilientFetch } from '../recovery/resilience';

export type GoesBird = 'goes-east' | 'goes-west';
export type GoesHistoryProduct = 'GeoColor' | 'CMIPC' | 'CMIPF' | 'CMIPM' | 'ABI-L1b-RadC' | 'ABI-L1b-RadF' | 'GLM-L2-LCFA';
export type GoesFrame = {
  key: string;
  url: string;
  timestamp: string | null;
  sizeBytes: number | null;
  product: string;
  source: 'NOAA GOES AWS S3';
};

export type GoesArchiveInventory = {
  available: boolean;
  bird: GoesBird;
  bucket: string;
  product: string;
  prefix: string;
  frames: GoesFrame[];
  totalListed: number;
  start: string | null;
  end: string | null;
  note?: string;
  error: string | null;
};

const BUCKETS: Record<GoesBird, string> = {
  'goes-east': 'noaa-goes19',
  'goes-west': 'noaa-goes18',
};

function productPrefix(product: GoesHistoryProduct): { prefix: string; keyProduct: string } {
  switch (product) {
    case 'CMIPC': return { prefix: 'ABI-L2-CMIPC', keyProduct: 'CMIPC' };
    case 'CMIPF': return { prefix: 'ABI-L2-CMIPF', keyProduct: 'CMIPF' };
    case 'CMIPM': return { prefix: 'ABI-L2-CMIPM', keyProduct: 'CMIPM' };
    case 'ABI-L1b-RadC': return { prefix: 'ABI-L1b-RadC', keyProduct: 'ABI-L1b-RadC' };
    case 'ABI-L1b-RadF': return { prefix: 'ABI-L1b-RadF', keyProduct: 'ABI-L1b-RadF' };
    case 'GLM-L2-LCFA': return { prefix: 'GLM-L2-LCFA', keyProduct: 'GLM-L2-LCFA' };
    case 'GeoColor':
    default: return { prefix: 'ABI-L2-CMIPC', keyProduct: 'GeoColor-source-CMIPC' };
  }
}

function timestampFromKey(key: string): string | null {
  // GOES keys contain YYYYDDDHHMMSS segments, e.g. ..._20261203120000_...
  const m = key.match(/[_s](\d{14})(?=_|$)/);
  if (!m) return null;
  const d = m[1];
  const year = Number(d.slice(0, 4));
  const doy = Number(d.slice(4, 7));
  const hh = d.slice(7, 9); const mm = d.slice(9, 11); const ss = d.slice(11, 13);
  if (!Number.isFinite(year) || !Number.isFinite(doy)) return null;
  const date = new Date(Date.UTC(year, 0, 1 + doy - 1, Number(hh), Number(mm), Number(ss)));
  return date.toISOString();
}

function dayPrefix(dateIso: string | null | undefined): string | null {
  if (!dateIso) return null;
  const d = new Date(dateIso);
  if (Number.isNaN(d.getTime())) return null;
  const year = d.getUTCFullYear();
  const start = Date.UTC(year, 0, 1);
  const doy = Math.floor((d.getTime() - start) / 86400000) + 1;
  const hh = String(d.getUTCHours()).padStart(2, '0');
  return `${year}/${String(doy).padStart(3, '0')}/${hh}`;
}

/** Fetch GOES S3 ListObjectsV2 inventory. No synthetic frames. */
export async function fetchGoesArchiveInventory(opts: {
  bird: GoesBird;
  product?: GoesHistoryProduct;
  start?: string | null;
  end?: string | null;
  limit?: number;
}): Promise<GoesArchiveInventory> {
  const bird = opts.bird;
  const product = opts.product || 'CMIPC';
  const { prefix: productPfx, keyProduct } = productPrefix(product);
  const bucket = BUCKETS[bird];
  const limit = Math.max(1, Math.min(100, opts.limit ?? 24));
  // Default to the current UTC day. Listing the bare product prefix makes S3
  // start at the oldest objects lexicographically, which produced a misleading
  // multi-year-old timeline instead of the latest archive.
  const day = dayPrefix(opts.start) || dayPrefix(new Date().toISOString());
  const listPrefix = day ? `${productPfx}/${day}` : `${productPfx}/`;
  const url = `https://${bucket}.s3.amazonaws.com/?list-type=2&prefix=${encodeURIComponent(listPrefix)}&max-keys=${limit}`;
  try {
    const result = await resilientFetch(url, {
      provider: 'NOAA GOES AWS S3',
      host: `${bucket}.s3.amazonaws.com`,
      ttlMs: 300_000,
      staleTtlMs: 900_000,
      timeoutMs: 15_000,
      headers: { 'User-Agent': 'MesoVortexWX/1.0' },
      parse: (body) => body as string,
    });
    if (!result.ok || !result.data) throw new Error(result.error || `S3 HTTP error`);
    const xml = result.data as string;
    // Pair Key/Size from the same <Contents> entry; S3 emits Size only for
    // objects, so separately scanning every <Key> and <Size> can misalign rows
    // when a common-prefix key appears before files.
    const objects = Array.from(xml.matchAll(/<Contents>[\s\S]*?<\/Contents>/g)).map((match) => {
      const chunk = match[0];
      const key = /<Key>([^<]+)<\/Key>/.exec(chunk)?.[1] ?? null;
      const size = /<Size>(\d+)<\/Size>/.exec(chunk)?.[1] ?? null;
      return key === null ? null : { key, size: size === null ? null : Number(size) };
    }).filter((entry): entry is { key: string; size: number | null } => entry !== null);
    const frames: GoesFrame[] = objects
      .filter((entry) => entry.key.endsWith('.nc') || entry.key.endsWith('.nc4') || entry.key.endsWith('.gz') || entry.key.endsWith('.png'))
      .slice(0, limit)
      .map((entry) => ({ key: entry.key, url: `https://${bucket}.s3.amazonaws.com/${entry.key}`, timestamp: timestampFromKey(entry.key), sizeBytes: entry.size, product: keyProduct, source: 'NOAA GOES AWS S3' }));
    const sorted = frames.sort((a, b) => (Date.parse(a.timestamp || '') - Date.parse(b.timestamp || '')) || a.key.localeCompare(b.key));
    return {
      available: sorted.length > 0,
      bird, bucket, product: keyProduct, prefix: listPrefix,
      frames: sorted,
      totalListed: sorted.length,
      start: sorted[0]?.timestamp ?? null,
      end: sorted[sorted.length - 1]?.timestamp ?? null,
      note: day ? `Latest UTC day listing: ${day}` : 'Listing product prefix',
      error: sorted.length ? null : 'DATA UNAVAILABLE - no frames listed for prefix',
    };
  } catch (err) {
    return { available: false, bird, bucket, product: keyProduct, prefix: listPrefix, frames: [], totalListed: 0, start: null, end: null, error: `DATA UNAVAILABLE - ${String((err as Error)?.message || err)}` };
  }
}
