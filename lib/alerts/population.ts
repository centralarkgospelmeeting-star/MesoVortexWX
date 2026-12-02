import type { WeatherAlert } from './model';

export const POPULATION_UNAVAILABLE = 'DATA UNAVAILABLE';

export type PopulationImpact = {
  /** People inside the alert geometry. null when no population dataset/source. */
  population: number | null;
  /** People per km² inside the alert. null when no density source. */
  densityPerKm2: number | null;
  /** Critical facilities inside the alert (schools, hospitals, etc.). null when no source. */
  criticalFacilities: number | null;
  /** Names of critical facilities when a source exists. */
  criticalFacilityNames: string[];
  /** Provenance for population. */
  populationSource: string | null;
  /** Provenance for density. */
  densitySource: string | null;
  /** Provenance for critical facilities. */
  facilitiesSource: string | null;
};

/**
 * Population impact is source-scoped. There is no population or facility
 * dataset wired into the alert feed; we never fabricate counts. If NWS
 * `parameters` or `properties` carry explicit population fields, use them;
 * otherwise honest DATA UNAVAILABLE.
 */
export function populationImpact(alert: WeatherAlert): PopulationImpact {
  const params = alert.parameters || {};
  const num = (v: unknown): number | null => {
    if (typeof v === 'number' && Number.isFinite(v)) return v;
    if (Array.isArray(v) && v.length) {
      const n = Number(v[0]);
      return Number.isFinite(n) ? n : null;
    }
    if (typeof v === 'string' && v.trim() && Number.isFinite(Number(v))) return Number(v);
    return null;
  };

  const population = num((params as any).population) ?? num((params as any).POPULATION) ?? num((alert as any).population);
  const density = num((params as any).populationDensity) ?? num((params as any).density) ?? num((params as any).POPULATION_DENSITY) ?? num((alert as any).populationDensity);
  const facilities = num((params as any).criticalFacilities) ?? num((params as any).CRITICAL_FACILITIES) ?? num((alert as any).criticalFacilities);

  return {
    population,
    densityPerKm2: density,
    criticalFacilities: facilities,
    criticalFacilityNames: [],
    populationSource: population !== null ? 'alert parameters' : null,
    densitySource: density !== null ? 'alert parameters' : null,
    facilitiesSource: facilities !== null ? 'alert parameters' : null,
  };
}
