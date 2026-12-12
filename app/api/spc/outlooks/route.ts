import { NextResponse } from 'next/server';
import { fetchJsonWithTimeout, errorPayload } from '../../../../lib/api-utils';

export const dynamic = 'force-dynamic';

const DAY_URLS: Record<string, string> = {
  '1': 'https://www.spc.noaa.gov/products/outlook/day1otlk_cat.nolyr.geojson',
  '2': 'https://www.spc.noaa.gov/products/outlook/day2otlk_cat.nolyr.geojson',
  '3': 'https://www.spc.noaa.gov/products/outlook/day3otlk_cat.nolyr.geojson',
};

/**
 * Phase 27 SPC audit: hazard breakdowns are real SPC files
 * (day{1,2}otlk_{torn,wind,hail}.nolyr.geojson; Day 3 hazards do not
 * exist upstream). Previously any extra param was silently ignored and
 * the categorical layer returned as if it were the hazard layer.
 */
const HAZARD_FILES: Record<string, string> = {
  categorical: 'cat',
  tornado: 'torn',
  torn: 'torn',
  wind: 'wind',
  hail: 'hail',
};

export async function GET(req: Request) {
  const params = new URL(req.url).searchParams;
  const day = params.get('day') || '1';
  if (!DAY_URLS[day]) {
    return NextResponse.json(errorPayload({ type: 'FeatureCollection', features: [] }, 'SPC Convective Outlook', `Invalid day ${day}. Use 1-3.`), {
      status: 400,
      headers: { 'Cache-Control': 'no-store' },
    });
  }
  const hazard = (params.get('hazard') || 'categorical').toLowerCase();
  const hazardFile = HAZARD_FILES[hazard];
  if (!hazardFile) {
    return NextResponse.json(errorPayload({ type: 'FeatureCollection', features: [] }, 'SPC Convective Outlook', `Invalid hazard ${hazard}. Use categorical, tornado, wind, or hail.`), {
      status: 400,
      headers: { 'Cache-Control': 'no-store' },
    });
  }
  const hazardLabel = hazard === 'torn' ? 'tornado' : hazard;
  const source = hazardFile === 'cat'
    ? DAY_URLS[day]
    : `https://www.spc.noaa.gov/products/outlook/day${day}otlk_${hazardFile}.nolyr.geojson`;

  const result = await fetchJsonWithTimeout(source, {
    headers: { 'User-Agent': 'MesoVortexWX/2.0' },
    timeoutMs: 12000,
  });

  if (!result.ok) {
    return NextResponse.json(errorPayload({ type: 'FeatureCollection', features: [] }, source, result.error), {
      headers: { 'Cache-Control': 'no-store' },
    });
  }

  return NextResponse.json(
    { ...result.data, _meta: { fetchedAt: new Date().toISOString(), source, ok: true, product: `SPC ${hazardLabel} Outlook`, day, hazard: hazardLabel } },
    { headers: { 'Cache-Control': 'public, max-age=300, stale-while-revalidate=600' } }
  );
}
