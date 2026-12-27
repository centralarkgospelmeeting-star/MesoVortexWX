import { fetchLevel2Frame, level2Availability, type PolarMoment } from '../../../../lib/radar/level2-polar';
import { level2MomentForProduct } from '../../../../lib/radar/level2-product-map';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const MOMENTS: PolarMoment[] = ['cc', 'min_cc', 'zdr', 'kdp', 'sw', 'gate', 'sr_ref', 'sr_vel', 'phi', 'ref'];

/**
 * Phase 22 — radar availability probe.
 *
 * The tile route already returns an honest JSON reason when it fails, but
 * MapLibre only exposes the HTTP status to the client, so a 502 was rendered as
 * a generic "Data unavailable for this region". This route gives the client the
 * measured reason and a recommended action without re-downloading or
 * re-decoding: the shared volume cache (and the Phase 22 negative cache) make it
 * cheap, even during an upstream outage.
 *
 * `warm=1` turns the probe into a predictive-warming call: it resolves the
 * volume and the default tile index ahead of the operator's click, so the first
 * radar image is a cache hit.
 */
export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const siteId = (params.get('site') || '').toUpperCase();
  // Accept either the Level II moment (`sr_ref`) or the operator-facing product
  // key (`super_res_ref`) so a client mistake can never produce a misleading
  // "unsupported moment" explanation during a real outage.
  const requested = (params.get('product') || 'sr_ref').toLowerCase();
  const product = (level2MomentForProduct(requested) ?? requested) as PolarMoment;
  const tilt = Number(params.get('tilt') || '0.5');
  const warm = params.get('warm') === '1';

  if (!siteId) {
    return Response.json(
      { available: false, reason: 'DATA UNAVAILABLE — Missing radar site.', action: 'Provide a NEXRAD site identifier.', scanTime: null },
      { status: 400, headers: { 'Cache-Control': 'no-store' } },
    );
  }
  if (!MOMENTS.includes(product)) {
    return Response.json(
      { available: false, reason: `DATA UNAVAILABLE — Unsupported Level II moment "${product}".`, action: 'Choose a product this radar measures.', scanTime: null },
      { status: 400, headers: { 'Cache-Control': 'no-store' } },
    );
  }
  if (!Number.isFinite(tilt) || tilt < 0 || tilt > 20) {
    return Response.json(
      { available: false, reason: 'DATA UNAVAILABLE — Invalid elevation angle.', action: 'Choose a supported elevation angle.', scanTime: null },
      { status: 400, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  if (warm) {
    try {
      const frame = await fetchLevel2Frame(siteId);
      return Response.json(
        { available: true, warmed: true, site: frame.site.id, scanTime: frame.time, reason: null, action: null },
        { headers: { 'Cache-Control': 'no-store' } },
      );
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      return Response.json(
        {
          available: false,
          warmed: false,
          site: siteId,
          scanTime: null,
          reason: `DATA UNAVAILABLE — ${siteId}: ${detail}`,
          action: 'The upstream Level II feed did not return a scan. Try again in a minute or choose another site.',
        },
        { headers: { 'Cache-Control': 'no-store' } },
      );
    }
  }

  const result = await level2Availability(siteId, product, tilt);
  return Response.json(
    { ...result, site: siteId.toUpperCase(), product, tilt },
    { headers: { 'Cache-Control': 'no-store' } },
  );
}
