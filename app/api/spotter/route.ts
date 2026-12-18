import { NextRequest, NextResponse } from 'next/server';
import { resilientFetch } from '@/lib/recovery/resilience';

export const dynamic = 'force-dynamic';

/**
 * Spotter Network integration.
 *
 * Data source: the public Spotter Network feeds published at
 * https://www.spotternetwork.org/pages/feeds/gibson-ridge and
 * https://www.spotternetwork.org/pages/feeds/other
 *
 *   - Positions (last ~3 h, all trained members): feeds/rss-positions.xml
 *   - Reports   (last ~3 h):                      feeds/rss-reports.xml
 *
 * Both are unauthenticated and explicitly published for third-party display
 * (non-commercial use). No account or API key is required. The developer API
 * (spotternetwork.docs.apiary.io) requires per-application credentials issued
 * directly by Spotter Network, so it is deliberately not used here.
 *
 * PRIVACY: the upstream feed embeds member contact details (phone, e-mail,
 * social handles). This route drops every field except identity, position,
 * time and the public report text. Nothing else leaves the server.
 */

const POSITIONS_URL = 'https://www.spotternetwork.org/feeds/rss-positions.xml';
const REPORTS_URL = 'https://www.spotternetwork.org/feeds/rss-reports.xml';
const LSR_24H_URL = 'https://mesonet.agron.iastate.edu/data/gis/shape/4326/us/lsr_24hour.geojson';

type Mode = 'positions' | 'reports' | 'all';

type UpstreamState = {
  ok: boolean;
  status: number | null;
  count: number;
  error?: string;
};

function unescapeXml(input: string): string {
  return input
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(Number(dec)))
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/&mdash;/g, '—')
    .replace(/&ndash;/g, '–')
    .replace(/&hellip;/g, '…')
    .replace(/&[lr]squo;/g, "'")
    .replace(/&[lr]dquo;/g, '"')
    .replace(/&deg;/g, '°')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}

function decodeBody(input: string): string {
  // The report feed percent-encodes newlines inside <description>.
  return unescapeXml(input)
    .replace(/%0D%0A/gi, '\n')
    .replace(/%0A/gi, '\n')
    .replace(/%0D/gi, '\n')
    .trim();
}

function readTag(item: string, tag: string): string | null {
  const re = new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`, 'i');
  const match = item.match(re);
  if (!match) return null;
  return decodeBody(match[1]).trim() || null;
}

/**
 * Spotter Network descriptions use a flat "(Label) value" layout, e.g.
 *   "(Reported By) Jon Durr (Time) 2017-03-01 09:08:56 UTC (Notes) ..."
 *   "(Reported At) 2026-11-21 01:24:51 (Name) Drake Greaud"
 * Values may themselves contain parentheses, so only labels on a known
 * allow-list are treated as separators.
 */
const KNOWN_LABELS = [
  'reported at',
  'reported by',
  'time',
  'notes',
  'name',
  'movement',
  'report',
  // Recognised here only so their values can be discarded explicitly.
  'email',
  'phone',
  'im',
  'twitter',
  'web',
  'ham',
  'note',
];

function parseLabeledDescription(description: string): Record<string, string> {
  const out: Record<string, string> = {};
  const labelPattern = new RegExp(
    `\\((${KNOWN_LABELS.map((l) => l.replace(/ /g, '\\s+')).join('|')})\\)`,
    'gi'
  );

  const matches = allMatches(description, labelPattern);
  for (let i = 0; i < matches.length; i++) {
    const label = matches[i][1].toLowerCase().replace(/\s+/g, ' ').trim();
    const valueStart = (matches[i].index ?? 0) + matches[i][0].length;
    const valueEnd = i + 1 < matches.length ? matches[i + 1].index ?? description.length : description.length;
    out[label] = description.slice(valueStart, valueEnd).trim().replace(/^"|"$/g, '').trim();
  }

  // No recognised labels -> whole description is free text.
  if (matches.length === 0) {
    const fallback = description.replace(/^"|"$/g, '').trim();
    if (fallback) out.notes = fallback;
  }
  return out;
}

/** Spotter Network timestamps are UTC even when the feed omits the suffix. */
function toUtcIso(raw: string | undefined | null): string | null {
  if (!raw) return null;
  const cleaned = raw.replace(/\s*UTC\s*$/i, '').trim();
  const withZone = /[zZ]|[+-]\d{2}:?\d{2}$/.test(cleaned) ? cleaned : `${cleaned}Z`;
  const parsed = new Date(withZone.replace(' ', 'T'));
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
}

function isValidCoord(lat: number, lon: number): boolean {
  return Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180;
}

function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

/** Map the SN report headline to a stable hazard group. */
function hazardGroup(reportType: string): string {
  const t = reportType.toLowerCase();
  if (t.includes('tornado')) return 'Tornado';
  if (t.includes('funnel')) return 'Funnel Cloud';
  if (t.includes('wall cloud')) return 'Wall Cloud';
  if (t.includes('hail')) return 'Hail';
  if (t.includes('wind')) return 'Wind';
  if (t.includes('flood')) return 'Flooding';
  if (t.includes('rain') || t.includes('snow') || t.includes('ice') || t.includes('fog') || t.includes('visibility')) {
    return 'Precipitation';
  }
  return 'Other';
}

function splitHeadline(title: string): { reportType: string; location?: string } {
  // Some upstream titles omit the space before "near" ("High Wind 50 mphnear ...").
  const match = title.match(/^(.*?)\s*near\s+(.+)$/i);
  if (match) {
    const reportType = match[1].trim().replace(/[:\s]+$/, '');
    return { reportType: reportType || 'Report', location: match[2].trim() };
  }
  const reportType = title.trim().replace(/[:\s]+$/, '');
  return { reportType: reportType || 'Report' };
}

function lsrHazard(typeText: string, typeCode: string): string {
  const t = `${typeText || ''} ${typeCode || ''}`.toLowerCase();
  if (t.includes('tornado')) return 'Tornado';
  if (t.includes('funnel')) return 'Funnel Cloud';
  if (t.includes('wall cloud')) return 'Wall Cloud';
  if (t.includes('hail')) return 'Hail';
  if (t.includes('flood') || t.includes('flash')) return 'Flooding';
  if (t.includes('wind') || t.includes('gust') || t.includes('tstm wnd') || typeCode === 'D' || typeCode === 'G') return 'Wind';
  return 'Other';
}

function lsrReportType(typeText: string, mag: unknown): string {
  const base = (typeText || 'Report').trim();
  if (mag === null || mag === undefined || mag === '') return base;
  const n = Number(mag);
  if (Number.isFinite(n) && n > 0) {
    // Keep magnitude as reported; units vary by LSR type in IEM feed.
    return `${base} (${n})`;
  }
  return base;
}

function extractItems(xml: string): string[] {
  return allMatches(xml, /<item>([\s\S]*?)<\/item>/gi).map((m) => m[1]);
}

/** RegExp matchAll without depending on the project's ES target. */
function allMatches(input: string, pattern: RegExp): RegExpExecArray[] {
  const flags = pattern.flags.includes('g') ? pattern.flags : `${pattern.flags}g`;
  const re = new RegExp(pattern.source, flags);
  const out: RegExpExecArray[] = [];
  let match: RegExpExecArray | null;
  while ((match = re.exec(input)) !== null) {
    out.push(match);
    if (match.index === re.lastIndex) re.lastIndex++;
  }
  return out;
}

async function fetchFeed(url: string): Promise<string> {
  const result = await resilientFetch(url, {
    provider: 'Spotter Network',
    host: 'www.spotternetwork.org',
    ttlMs: 300_000,
    staleTtlMs: 900_000,
    timeoutMs: 10_000,
    headers: {
      Accept: 'application/rss+xml, application/xml, text/xml;q=0.9, */*;q=0.8',
      'User-Agent': 'MesoVortexWX/1.0 (+https://mesovortex-wx.vercel.app)',
    },
    parse: (body) => body as string,
  });
  if (!result.ok || !result.data) {
    throw Object.assign(new Error(result.error || `Upstream returned HTTP ${result.upstreamStatus ?? 'unknown'}`), { status: result.upstreamStatus });
  }
  return result.data;
}

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const requestedMode = (searchParams.get('mode') || 'all').toLowerCase();
  const mode: Mode = requestedMode === 'positions' || requestedMode === 'reports' ? requestedMode : 'all';

  const lat = searchParams.get('lat');
  const lon = searchParams.get('lon');
  const radiusKm = Number(searchParams.get('radiusKm') || 0);
  const wantRadius = lat !== null && lon !== null && Number.isFinite(Number(lat)) && Number.isFinite(Number(lon)) && radiusKm > 0;

  const features: any[] = [];
  const upstream: { positions?: UpstreamState; reports?: UpstreamState; lsr?: UpstreamState } = {};
  const notes: string[] = [];

  const jobs: Promise<void>[] = [];

  if (mode !== 'reports') {
    jobs.push(
      (async () => {
        try {
          const xml = await fetchFeed(POSITIONS_URL);
          const items = extractItems(xml);
          let count = 0;

          for (const item of items) {
            const title = readTag(item, 'title');
            const latRaw = readTag(item, 'geo:lat');
            const lonRaw = readTag(item, 'geo:long');
            const latNum = latRaw === null ? NaN : Number(latRaw);
            const lonNum = lonRaw === null ? NaN : Number(lonRaw);
            if (!isValidCoord(latNum, lonNum)) continue;

            // Description is parsed only for the timestamp; contact fields are
            // dropped here and never serialised to the client.
            const fields = parseLabeledDescription(readTag(item, 'description') || '');
            const timeIso = toUtcIso(fields['reported at'] || fields.time);
            const publicId = readTag(item, 'public_id');
            const name = title || fields.name || 'Spotter';

            features.push({
              type: 'Feature',
              geometry: { type: 'Point', coordinates: [lonNum, latNum] },
              properties: {
                id: publicId ? `sn-pos-${publicId}` : `sn-pos-${latNum.toFixed(4)}-${lonNum.toFixed(4)}`,
                kind: 'position',
                name,
                timeIso,
                ageMinutes: timeIso ? Math.max(0, Math.round((Date.now() - Date.parse(timeIso)) / 60000)) : null,
              },
            });
            count++;
          }

          upstream.positions = { ok: true, status: 200, count };
        } catch (err: any) {
          upstream.positions = {
            ok: false,
            status: err?.status ?? null,
            count: 0,
            error: String(err?.message || err),
          };
        }
      })()
    );
  }

  if (mode !== 'positions') {
    jobs.push(
      (async () => {
        try {
          const xml = await fetchFeed(REPORTS_URL);
          const items = extractItems(xml);
          let count = 0;

          for (const item of items) {
            const title = readTag(item, 'title') || '';
            const latRaw = readTag(item, 'geo:lat');
            const lonRaw = readTag(item, 'geo:long');
            const latNum = latRaw === null ? NaN : Number(latRaw);
            const lonNum = lonRaw === null ? NaN : Number(lonRaw);
            if (!isValidCoord(latNum, lonNum)) continue;

            const fields = parseLabeledDescription(readTag(item, 'description') || '');
            const { reportType, location } = splitHeadline(title);
            const timeIso = toUtcIso(fields.time || fields['reported at']);
            const guid = readTag(item, 'guid') || '';
            const reportId = guid.match(/[?&]id=(\d+)/)?.[1];
            const url = /^https?:\/\/(www\.)?spotternetwork\.org\//i.test(guid) ? guid : undefined;

            features.push({
              type: 'Feature',
              geometry: { type: 'Point', coordinates: [lonNum, latNum] },
              properties: {
                id: reportId ? `sn-rep-${reportId}` : `sn-rep-${latNum.toFixed(4)}-${lonNum.toFixed(4)}`,
                kind: 'report',
                name: fields['reported by'] || 'Spotter',
                reportType,
                hazard: hazardGroup(reportType),
                location,
                notes: fields.notes && fields.notes.toLowerCase() !== 'none' ? fields.notes : undefined,
                timeIso,
                ageMinutes: timeIso ? Math.max(0, Math.round((Date.now() - Date.parse(timeIso)) / 60000)) : null,
                url,
              },
            });
            count++;
          }

          upstream.reports = { ok: true, status: 200, count };
        } catch (err: any) {
          upstream.reports = {
            ok: false,
            status: err?.status ?? null,
            count: 0,
            error: String(err?.message || err),
          };
        }
      })()
    );

    jobs.push(
      (async () => {
        try {
          const controller = new AbortController();
          const timeout = setTimeout(() => controller.abort(), 12_000);
          let json: any;
          try {
            const res = await fetch(LSR_24H_URL, {
              cache: 'no-store',
              signal: controller.signal,
              headers: { Accept: 'application/geo+json, application/json;q=0.9, */*;q=0.8', 'User-Agent': 'MesoVortexWX/1.0 (+https://mesovortex-wx.vercel.app)' },
            });
            if (!res.ok) throw Object.assign(new Error(`Upstream returned HTTP ${res.status}`), { status: res.status });
            json = await res.json();
          } finally {
            clearTimeout(timeout);
          }

          const lsrFeatures = Array.isArray(json?.features) ? json.features : [];
          let count = 0;
          for (const f of lsrFeatures) {
            const p = f?.properties || {};
            const coords = f?.geometry?.coordinates;
            const lonNum = Array.isArray(coords) ? Number(coords[0]) : Number(p.LON);
            const latNum = Array.isArray(coords) ? Number(coords[1]) : Number(p.LAT);
            if (!isValidCoord(latNum, lonNum)) continue;

            const typeText = String(p.TYPETEXT || p.type || 'Report').trim();
            const typeCode = String(p.TYPECODE || '').trim();
            const validRaw = String(p.VALID || '').trim();
            // IEM VALID is usually YYYYMMDDHHmm (UTC)
            let timeIso: string | undefined;
            const m = validRaw.match(/^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})/);
            if (m) {
              timeIso = `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:00Z`;
              const t = Date.parse(timeIso);
              if (!Number.isFinite(t)) timeIso = undefined;
            }

            const city = String(p.CITY || '').trim();
            const county = String(p.COUNTY || '').trim();
            const state = String(p.STATE || '').trim();
            const place = [city, [county, state].filter(Boolean).join(', ')].filter(Boolean).join(', ');
            const remark = String(p.REMARK || '').trim();
            const wfo = String(p.WFO || '').trim();
            const src = String(p.SOURCE || '').trim();
            const mag = p.MAG;
            const reportType = lsrReportType(typeText, mag);

            features.push({
              type: 'Feature',
              geometry: { type: 'Point', coordinates: [lonNum, latNum] },
              properties: {
                id: `lsr-${wfo}-${validRaw}-${latNum.toFixed(4)}-${lonNum.toFixed(4)}-${typeCode}`,
                kind: 'report',
                name: src || 'NWS Local Storm Report',
                reportType,
                hazard: lsrHazard(typeText, typeCode),
                location: place || undefined,
                notes: remark || undefined,
                timeIso,
                ageMinutes: timeIso ? Math.max(0, Math.round((Date.now() - Date.parse(timeIso)) / 60000)) : null,
                source: 'NWS LSR',
                network: 'NWS Local Storm Report',
                wfo: wfo || undefined,
                url: 'https://mesonet.agron.iastate.edu/lsr/',
              },
            });
            count++;
          }

          upstream.lsr = { ok: true, status: 200, count };
        } catch (err: any) {
          upstream.lsr = {
            ok: false,
            status: err?.status ?? null,
            count: 0,
            error: String(err?.message || err),
          };
        }
      })()
    );
  }

  await Promise.all(jobs);

  // Reports first so they draw/label above plain positions.
  features.sort((a, b) => {
    if (a.properties.kind !== b.properties.kind) return a.properties.kind === 'report' ? -1 : 1;
    return (b.properties.ageMinutes ?? 1e9) - (a.properties.ageMinutes ?? 1e9);
  });

  let output = features;
  if (wantRadius) {
    const cLat = Number(lat);
    const cLon = Number(lon);
    output = output
      .map((f) => {
        const [fLon, fLat] = f.geometry.coordinates;
        return { f, km: haversineKm(cLat, cLon, fLat, fLon) };
      })
      .filter(({ km }) => km <= radiusKm)
      .map(({ f, km }) => ({
        ...f,
        properties: { ...f.properties, distanceKm: Math.round(km) },
      }));
  }

  const positionCount = output.filter((f) => f.properties.kind === 'position').length;
  const reportCount = output.filter((f) => f.properties.kind === 'report').length;

  const anyOk = Boolean(upstream.positions?.ok || upstream.reports?.ok || upstream.lsr?.ok);
  if (!upstream.positions?.ok && !upstream.reports?.ok && !upstream.lsr?.ok) {
    notes.push('Spotter/report feeds are unreachable right now.');
  }
  if (upstream.reports?.ok && (upstream.reports.count ?? 0) === 0) {
    notes.push('No Spotter Network reports in the last 3 hours.');
  }
  if (upstream.lsr?.ok && (upstream.lsr.count ?? 0) === 0) {
    notes.push('No NWS Local Storm Reports in the last 24 hours.');
  }
  if (upstream.positions && !upstream.positions.ok && (upstream.reports?.ok || upstream.lsr?.ok)) {
    notes.push('Spotter position feed unavailable; showing reports only.');
  }
  if (upstream.reports && !upstream.reports.ok && upstream.positions?.ok) {
    notes.push('Spotter Network report feed unavailable.');
  }
  if (upstream.lsr && !upstream.lsr.ok) {
    notes.push('NWS/LSR report feed unavailable.');
  }

  const body = {
    type: 'FeatureCollection' as const,
    features: output,
    meta: {
      source: 'Spotter Network + IEM/NWS Local Storm Reports',
      attribution: 'SpotterNetwork.org (non-commercial) + Iowa Environmental Mesonet/NWS LSR',
      mode,
      available: anyOk,
      counts: { positions: positionCount, reports: reportCount, total: output.length },
      fetchedAt: new Date().toISOString(),
      upstream,
      privacy: 'Spotter Network member contact details (phone, e-mail, social handles) are stripped server-side.',
      notes: notes.length ? notes : undefined,
    },
  };

  return NextResponse.json(body, {
    status: 200,
    headers: {
      'Cache-Control': 'public, s-maxage=30, stale-while-revalidate=60',
      'Access-Control-Allow-Origin': '*',
    },
  });
}
