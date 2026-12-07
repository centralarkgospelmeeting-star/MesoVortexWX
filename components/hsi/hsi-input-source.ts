/**
 * Phase 20 — shared HSI input source.
 *
 * Loads and normalizes the five verified HSI inputs through the exact same
 * endpoints and adapters used by the existing HSI rail panel
 * (`components/hsi/HsiPanel.tsx`). Keeping the adapters identical matters more
 * than keeping them duplicated: that panel's DOM, disclosure, and context-menu
 * contracts are pinned by `scripts/test-mesoai-m1.mjs`, so this module exists
 * to give the Phase 20 dashboard one canonical input pipeline without touching
 * a verified, tested surface.
 *
 * Rules inherited from the rail panel and preserved here:
 *  - A failed or unreachable source yields `null` (unavailable), never a guess.
 *  - A successful but empty feed is a real zero, not DATA UNAVAILABLE.
 *  - Environment indices come only from the observed RAOB route.
 *  - Report counts are site-local inside a rolling one-hour window.
 */

import { distanceMeters } from '../../lib/map-tools/geo';
import { computeEnvironmentalIndices, parseSoundingLevels } from '../../lib/sounding/analysis';
import {
  lightningToInput,
  spcCategoryAtPoint,
  stormAnalysisToRadarInput,
  type EnvironmentIntensityInput,
  type GroundTruthIntensityInput,
  type LightningIntensityInput,
  type OutlookIntensityInput,
  type RadarIntensityInput,
} from '../../lib/hazard-severity';

export type HsiSite = {
  id: string;
  name: string;
  lat: number;
  lon: number;
};

export type HsiInputBundle = {
  radar: RadarIntensityInput | null;
  lightning: LightningIntensityInput | null;
  outlook: OutlookIntensityInput | null;
  environment: EnvironmentIntensityInput | null;
  reports: GroundTruthIntensityInput | null;
};

/** Which sources resolved, so the dashboard can be honest about coverage. */
export type HsiSourceResolution = Record<keyof HsiInputBundle, boolean>;

export const HSI_INPUT_SOURCE_COUNT = 5;

type LoadOptions = {
  /** Defaults mirror the rail panel: 20 s overall budget. */
  timeoutMs?: number;
  /** Called once per settled source so a progress counter stays truthful. */
  onSettled?: (resolved: HsiSourceResolution, settledCount: number) => void;
};

async function json(url: string, timeoutMs: number): Promise<any> {
  const response = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(timeoutMs) });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.json();
}

/**
 * Load all five inputs in parallel and always resolve with whatever settled.
 * A timeout resolves with partial data instead of hanging forever; the caller
 * is told whether that happened.
 */
export async function loadHsiInputs(
  site: HsiSite,
  options: LoadOptions = {}
): Promise<{ inputs: HsiInputBundle; resolved: HsiSourceResolution; timedOut: boolean }> {
  const timeoutMs = options.timeoutMs ?? 20_000;
  const resolved: HsiSourceResolution = {
    radar: false,
    lightning: false,
    outlook: false,
    environment: false,
    reports: false,
  };
  const inputs: HsiInputBundle = {
    radar: null,
    lightning: null,
    outlook: null,
    environment: null,
    reports: null,
  };
  let settled = 0;
  const markSettled = () => {
    settled += 1;
    options.onSettled?.(resolved, settled);
  };

  const settle = <K extends keyof HsiInputBundle>(key: K, value: HsiInputBundle[K]) => {
    inputs[key] = value;
    resolved[key] = true;
  };

  const radarP = json(`/api/radar/storm-analysis?site=${encodeURIComponent(site.id)}`, timeoutMs)
    .then((value) => { settle('radar', stormAnalysisToRadarInput(value)); })
    .catch(() => { resolved.radar = false; })
    .finally(markSettled);

  const lightningP = json('/api/lightning/glm?minutes=5', 12_000)
    .then((value) => { settle('lightning', lightningToInput(value)); })
    .catch(() => { resolved.lightning = false; })
    .finally(markSettled);

  const outlookP = json('/api/spc/outlooks?day=1', 12_000)
    .then((value) => { settle('outlook', { available: true, day: '1', category: spcCategoryAtPoint(value, site.lat, site.lon) }); })
    .catch(() => { resolved.outlook = false; })
    .finally(markSettled);

  // Environmental inputs come only from the verified observed RAOB route. If no
  // recent profile exists, environment stays unavailable instead of being
  // estimated from a model or climatology.
  const environmentP = json(`/api/sounding/nearest?lat=${site.lat}&lon=${site.lon}`, 18_000)
    .then((value) => {
      if (!value?.available) return;
      const levels = parseSoundingLevels(value.levels);
      const indices = computeEnvironmentalIndices(levels);
      settle('environment', {
        available: true,
        capeJkg: indices.sbcape,
        cinJkg: indices.cin,
        shear06Kt: indices.shear06,
        srh01M2S2: indices.srh01,
        stp: indices.stp,
        ehi: indices.ehi,
        lclM: indices.lclM,
        observedAt: typeof value.observedAt === 'string' ? value.observedAt : null,
      });
    })
    .catch(() => { resolved.environment = false; })
    .finally(markSettled);

  // Ground truth comes from the verified IEM local storm report feed. Counts are
  // site-local in a rolling one-hour window; a successful empty feed is a real
  // zero, not DATA UNAVAILABLE.
  const reportsP = json('/api/lsr', 12_000)
    .then((value) => {
      const features = Array.isArray(value?.features) ? value.features : [];
      const counts = { tornado: 0, hail: 0, wind: 0, flood: 0, damage: 0 };
      const cutoff = Date.now() - 60 * 60 * 1000;
      for (const feature of features) {
        const coords = feature?.geometry?.coordinates;
        if (!Array.isArray(coords) || coords.length < 2) continue;
        const lon = Number(coords[0]);
        const lat = Number(coords[1]);
        if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
        if (distanceMeters([site.lon, site.lat], [lon, lat]) > 50_000) continue;
        const props = feature?.properties || {};
        const validRaw = props.valid ?? props.valid_utc ?? props.validUTC ?? props.time;
        const validMs = typeof validRaw === 'string'
          ? Date.parse(validRaw)
          : typeof validRaw === 'number'
            ? validRaw
            : NaN;
        if (Number.isFinite(validMs) && validMs < cutoff) continue;
        const text = `${props.typetext || ''} ${props.type || ''} ${props.remark || ''}`.toLowerCase();
        if (/tornado/.test(text)) counts.tornado += 1;
        else if (/hail/.test(text)) counts.hail += 1;
        else if (/wind|gust|tstm wnd/.test(text)) counts.wind += 1;
        else if (/flood|flash/.test(text)) counts.flood += 1;
        if (/damage|structural|destroyed/.test(text)) counts.damage += 1;
      }
      settle('reports', {
        available: true,
        tornadoReports: counts.tornado,
        hailReports: counts.hail,
        windReports: counts.wind,
        floodReports: counts.flood,
        damageReports: counts.damage,
        windowMinutes: 60,
      });
    })
    .catch(() => { resolved.reports = false; })
    .finally(markSettled);

  const all = Promise.allSettled([radarP, lightningP, outlookP, environmentP, reportsP]);
  let timedOut = false;
  try {
    await Promise.race([
      all,
      new Promise<void>((resolve) => { setTimeout(() => { timedOut = true; resolve(); }, timeoutMs); }),
    ]);
  } catch {
    // loadHsiInputs always resolves; this guard is defensive only.
  }

  return { inputs, resolved, timedOut };
}