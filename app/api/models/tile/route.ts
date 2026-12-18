import { NextResponse } from 'next/server';
import { getModelById, MODEL_CATALOG } from '@/lib/model-registry';
export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/**
 * Phase 37B P0 — Forecast model tile API.
 *
 * Serves verified model fields from their authoritative sources:
 *   - GDPS / GDPS-GEML: MSC GeoMet WMS (ECCC)
 *   - HRRR: Iowa Environmental Mesonet TMS
 *
 * Only READY_NOW fields with verified WMS/tile sources are served. No
 * synthetic or unverified model data is offered.
 *
 * Query parameters:
 *   model     - Model ID (e.g., 'gdps', 'gdps-geml', 'hrrr')
 *   field     - Field ID (e.g., 'temp', 'wind', 'ref')
 *   z/x/y     - Tile coordinates
 *   hour      - Forecast hour (optional, defaults to latest verified run)
 */

const DEFAULT_TTL_MS = 300_000;

function getModelField(modelId: string, fieldId: string) {
  const model = getModelById(modelId);
  if (!model) return null;
  const field = model.fields.find((f) => f.id === fieldId && f.status === 'READY_NOW');
  if (!field) return null;
  return { model, field };
}

function buildWmsUrl(field: any, z: number, x: number, y: number): string | null {
  const baseUrl = field.wmsBaseUrl || 'https://geo.weather.gc.ca/geomet';
  const layer = field.wmsLayer;
  if (!layer || !baseUrl) return null;

  // Web Mercator (EPSG:3857) bounds in meters
  const worldWidthM = 2 * Math.PI * 6378137; // ~40075016.68
  const worldHeightM = 2 * Math.PI * 6378137; // ~40075016.68 (approximate)
  const tileWidthM = worldWidthM / Math.pow(2, z);
  const tileHeightM = worldHeightM / Math.pow(2, z);
  const minX = -worldWidthM / 2 + x * tileWidthM;
  const maxX = -worldWidthM / 2 + (x + 1) * tileWidthM;
  const maxY = worldHeightM / 2 - y * tileHeightM;
  const minY = worldHeightM / 2 - (y + 1) * tileHeightM;

  const bbox = `${minX.toFixed(2)},${minY.toFixed(2)},${maxX.toFixed(2)},${maxY.toFixed(2)}`;

  const url = new URL(baseUrl);
  url.searchParams.set('SERVICE', 'WMS');
  url.searchParams.set('VERSION', '1.3.0');
  url.searchParams.set('REQUEST', 'GetMap');
  url.searchParams.set('LAYERS', layer);
  url.searchParams.set('STYLES', '');
  url.searchParams.set('CRS', 'EPSG:3857');
  url.searchParams.set('BBOX', bbox);
  url.searchParams.set('WIDTH', '256');
  url.searchParams.set('HEIGHT', '256');
  url.searchParams.set('FORMAT', 'image/png');
  url.searchParams.set('TRANSPARENT', 'true');

  return url.toString();
}

function buildTmsUrl(field: any, z: number, x: number, y: number): string | null {
  const template = field.tileUrlTemplate;
  if (!template) return null;
  return template
    .replace('{z}', String(z))
    .replace('{x}', String(x))
    .replace('{y}', String(y));
}

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const modelId = (params.get('model') || '').toLowerCase();
  const fieldId = (params.get('field') || '').toLowerCase();
  const z = Number(params.get('z'));
  const x = Number(params.get('x'));
  const y = Number(params.get('y'));

  const modelInfo = getModelField(modelId, fieldId);
  if (!modelInfo) {
    return NextResponse.json(
      {
        available: false,
        error: `Model field "${modelId}/${fieldId}" not available or not READY_NOW`,
      },
      { status: 404, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  const { model, field } = modelInfo;

  const url = field.wmsLayer
    ? buildWmsUrl(field, z, x, y)
    : buildTmsUrl(field, z, x, y);

  if (!url) {
    return NextResponse.json(
      {
        available: false,
        error: `No verified tile source for ${modelId}/${fieldId}`,
      },
      { status: 404, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  try {
    const response = await fetch(url, {
      headers: {
        'User-Agent': 'MesoVortexWX/1.0',
        Accept: 'image/png, */*',
      },
      cache: 'no-store',
      signal: AbortSignal.timeout(15_000),
    });

    if (!response.ok) {
      return NextResponse.json(
        {
          available: false,
          error: `Model tile upstream returned HTTP ${response.status}`,
        },
        { status: 502, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    const buffer = await response.arrayBuffer();

    return new Response(buffer, {
      headers: {
        'Content-Type': response.headers.get('content-type') || 'image/png',
        'Cache-Control': `public, max-age=${DEFAULT_TTL_MS / 1000}, stale-while-revalidate=900`,
        'X-MesoVortex-Model': modelId,
        'X-MesoVortex-Field': fieldId,
        'X-MesoVortex-Source': model.source,
        'X-MesoVortex-Data': 'model-tile',
      },
    });
  } catch (error) {
    return NextResponse.json(
      {
        available: false,
        error: `Model tile unavailable: ${error instanceof Error ? error.message : String(error)}`,
      },
      { status: 502, headers: { 'Cache-Control': 'no-store' } }
    );
  }
}
