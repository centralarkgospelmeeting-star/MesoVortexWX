/**
 * AWOS observation adapter.
 *
 * Combines IEM AWOS station metadata (IS_AWOS classification) with real
 * AviationWeather.gov METAR observations. Only real stations with real
 * readings are emitted; missing values stay null. No station is invented.
 */
import { resilientFetch } from '../recovery/resilience';
import { fetchIemNetwork, type IemStation } from './iem-stations';

export interface AwosResult {
  features: any[];
  ok: boolean;
  error?: string;
  sourceLabel: string;
  source: string;
  count: number;
}

const SOURCE_LABEL = 'IEM AWOS metadata + AWC METAR';

export async function fetchAwosObservations(
  bbox: { lat0: number; lon0: number; lat1: number; lon1: number },
  network: string = 'IA_ASOS',
  signal?: AbortSignal
): Promise<AwosResult> {
  const source = `https://mesonet.agron.iastate.edu/geojson/network.py?network=${network}`;
  try {
    const stations = await fetchIemNetwork(network, signal);
    const inBbox = stations.filter(
      (s: IemStation) =>
        s.isAwos &&
        s.lat >= bbox.lat0 &&
        s.lat <= bbox.lat1 &&
        s.lon >= bbox.lon0 &&
        s.lon <= bbox.lon1
    );
    if (inBbox.length === 0) {
      return { features: [], ok: true, sourceLabel: SOURCE_LABEL, source, count: 0 };
    }

    const ids = inBbox.map((s) => s.id);
    const metaById = new Map<string, IemStation>(inBbox.map((s) => [s.id.toUpperCase(), s]));
    // Map IEM 3-letter FAA LIDs to AWC ICAO ids (K-prefix) for the METAR lookup.
    const awcIds = ids.map((id) => (id.length === 3 ? `K${id}` : id));
    const awcToIem = new Map(awcIds.map((awc, i) => [awc.toUpperCase(), ids[i]]));

    const features: any[] = [];
    for (let i = 0; i < awcIds.length; i += 20) {
      const chunk = awcIds.slice(i, i + 20);
      const metarUrl = `https://aviationweather.gov/api/data/metar?format=geojson&hours=3&ids=${chunk.join(',')}`;
      const metarResult = await resilientFetch(metarUrl, {
        provider: 'AWC METAR',
        host: 'aviationweather.gov',
        ttlMs: 300_000,
        staleTtlMs: 900_000,
        timeoutMs: 15_000,
        headers: { 'User-Agent': 'MesoVortexWX/2.0', Accept: 'application/geo+json' },
        parse: (body) => JSON.parse(body) as any,
      });
      if (!metarResult.ok || !metarResult.data) continue;
      const data = metarResult.data as any;
      for (const f of data?.features || []) {
        const p = f?.properties || {};
        const sid = String(p.icaoId || p.stationId || p.id || '').trim().toUpperCase();
        const iemId = (awcToIem.get(sid) || sid.replace(/^K/, '')).toUpperCase();
        const m = metaById.get(iemId);
        features.push({
          ...f,
          properties: {
            ...p,
            stationId: sid || p.stationId,
            siteName: m?.name || p.site || p.siteName,
            elev: m?.elevationM ?? p.elev,
            stationType: 'AWOS',
            asos: true,
            surfaceLayer: 'aviation',
            surfaceNetwork: 'awos',
            sourceLabel: SOURCE_LABEL,
            sourceUrl: metarUrl,
          },
        });
      }
    }

    return { features, ok: true, sourceLabel: SOURCE_LABEL, source, count: features.length };
  } catch (err: any) {
    return {
      features: [],
      ok: false,
      error: err?.message || 'AWOS fetch failed',
      sourceLabel: SOURCE_LABEL,
      source,
      count: 0,
    };
  }
}
