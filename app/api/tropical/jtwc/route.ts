import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

const JTWC_RSS = 'https://www.metoc.navy.mil/jtwc/rss/jtwc.rss';
const USER_AGENT = 'MesoVortexWX/2.0 (tropical products; contact@mesovortexwx.internal)';

type JtwcProduct = {
  label: string;
  href: string | null;
};

type JtwcItem = {
  title: string;
  link: string;
  description: string;
  published: string | null;
  category: string | null;
  guid: string | null;
  /** Real product links extracted from the official RSS description markup. */
  products: {
    warningText: string | null;
    prognosticReasoning: string | null;
    warningGraphic: string | null;
    satelliteImagery: string[];
    jmvData: string | null;
    googleEarth: string | null;
  };
  storm: string | null;
  warningNumber: string | null;
  issuedAt: string | null;
};

function decodeXml(value: string): string {
  return value
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&/gi, '&')
    .replace(/</gi, '<')
    .replace(/>/gi, '>')
    .replace(/"/gi, '"')
    .replace(/'|&apos;/gi, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

function field(item: string, tag: string): string {
  const match = item.match(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`, 'i'));
  return match ? decodeXml(match[1]) : '';
}

function linksFromDescription(description: string): JtwcProduct[] {
  const products: JtwcProduct[] = [];
  const matcher = /<a\s+[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
  let match: RegExpExecArray | null;
  while ((match = matcher.exec(description))) {
    const href = match[1].trim();
    const label = decodeXml(match[2] || '');
    if (!/^https?:\/\//i.test(href)) continue;
    try {
      const url = new URL(href);
      if (!/(^|\.)metoc\.navy\.mil$/i.test(url.hostname)) continue;
      products.push({ label, href: url.toString() });
    } catch {
      // Ignore links that do not parse; official product URLs only.
    }
  }
  return products;
}

function parseItem(raw: string): JtwcItem {
  const title = field(raw, 'title') || 'JTWC product';
  const link = field(raw, 'link') || 'https://www.metoc.navy.mil/jtwc/';
  const description = raw.match(/<description>([\s\S]*?)<\/description>/i)?.[1] ?? '';
  const descriptionText = field(raw, 'description');
  const published = field(raw, 'pubDate') || null;
  const category = field(raw, 'category') || null;
  const guid = field(raw, 'guid') || null;

  const products = linksFromDescription(description);
  const pick = (needle: RegExp): string | null => products.find((p) => needle.test(p.label))?.href ?? null;
  const storm = descriptionText.match(/Tropical Cyclone\s+([0-9]{2}[A-Z])\s*(?:\(([^)]+)\))?/i);
  const issuedAt = descriptionText.match(/Issued at\s+([0-9]{2}\/[0-9]{4}Z)/i);

  return {
    title,
    link,
    description: descriptionText,
    published,
    category,
    guid,
    storm: storm ? (storm[2] ? `${storm[1]} (${storm[2].toUpperCase()})` : storm[1]) : null,
    warningNumber: storm ? storm[1] : null,
    issuedAt: issuedAt ? issuedAt[1] : null,
    products: {
      warningText: pick(/warning text/i),
      prognosticReasoning: pick(/prognostic reasoning/i),
      warningGraphic: pick(/warning graphic/i),
      satelliteImagery: products.filter((p) => /satellite imagery/i.test(p.label)).map((p) => p.href as string).slice(0, 4),
      jmvData: pick(/jmv|data/i),
      googleEarth: pick(/google earth|overlay/i),
    },
  };
}

function hasNoWarnings(description: string): boolean {
  return /No Current Tropical Cyclone Warnings/i.test(description);
}

export async function GET() {
  const generatedAt = new Date().toISOString();
  try {
    const response = await fetch(JTWC_RSS, {
      cache: 'no-store',
      headers: { 'User-Agent': USER_AGENT, Accept: 'application/rss+xml, application/xml;q=0.9, */*;q=0.8' },
      signal: AbortSignal.timeout(15_000),
    });
    if (!response.ok) {
      return NextResponse.json(
        {
          available: false,
          source: 'Joint Typhoon Warning Center (JTWC) public RSS',
          url: JTWC_RSS,
          generatedAt,
          products: [],
          error: `JTWC feed HTTP ${response.status}`,
        },
        { status: 200, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    const xml = await response.text();
    const raws = xml.match(/<item>[\s\S]*?<\/item>/gi) || [];
    const items = raws
      .map(parseItem)
      .filter((item) => !hasNoWarnings(item.description));
    const activeItems = items.filter((item) => item.storm || item.products.warningText || item.products.prognosticReasoning);

    return NextResponse.json(
      {
        available: true,
        source: 'Joint Typhoon Warning Center (JTWC) public RSS',
        url: JTWC_RSS,
        generatedAt,
        products: items,
        activeCount: activeItems.length,
        activeProducts: activeItems,
      },
      { headers: { 'Cache-Control': 'no-store, max-age=0' } }
    );
  } catch (err: any) {
    return NextResponse.json(
      {
        available: false,
        source: 'Joint Typhoon Warning Center (JTWC) public RSS',
        url: JTWC_RSS,
        generatedAt,
        products: [],
        error: err?.name === 'TimeoutError' ? 'JTWC feed request timed out.' : String(err?.message || err),
      },
      { status: 200, headers: { 'Cache-Control': 'no-store' } }
    );
  }
}