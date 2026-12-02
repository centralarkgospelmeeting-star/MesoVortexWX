import { distanceMeters } from '../map-tools/geo';

export type StormReportKind = 'Spotter' | 'mPING' | 'LSR';

export type StationStormReport = {
  id: string;
  kind: StormReportKind;
  hazard: string | null;
  notes: string | null;
  timeIso: string | null;
  lat: number | null;
  lon: number | null;
  distanceM: number | null;
  source: string | null;
};

export function stormReportKind(source: string | null | undefined): StormReportKind {
  const s = String(source || '').toLowerCase();
  if (s.includes('mping')) return 'mPING';
  if (s.includes('spotter')) return 'Spotter';
  return 'LSR';
}

/** Nearby storm reports (Spotter / mPING / LSR) for a station. Honest; no synthetic. */
export function stormReportsNearStation(
  station: { lat: number; lon: number },
  reports: any[],
  radiusM = 160934,
): StationStormReport[] {
  const out: StationStormReport[] = [];
  (reports || []).forEach((r, idx) => {
    const c = r?.geometry?.coordinates;
    const rlon = Array.isArray(c) ? Number(c[0]) : NaN;
    const rlat = Array.isArray(c) ? Number(c[1]) : NaN;
    if (!Number.isFinite(rlat) || !Number.isFinite(rlon)) return;
    const distanceM = distanceMeters([station.lon, station.lat], [rlon, rlat]);
    if (distanceM > radiusM) return;
    const source = r?.properties?.source ?? r?.properties?.sourceType ?? null;
    out.push({
      id: String(r?.properties?.id || idx),
      kind: stormReportKind(source),
      hazard: r?.properties?.hazard || r?.properties?.reportType || null,
      notes: r?.properties?.notes || null,
      timeIso: r?.properties?.timeIso || r?.properties?.time || null,
      lat: rlat, lon: rlon, distanceM, source,
    });
  });
  return out.sort((a, b) => (a.distanceM ?? Infinity) - (b.distanceM ?? Infinity));
}
