/**
 * NOAA NUCAPS (NOAA Unique CrIS/ATMS Processing System) client.
 *
 * NUCAPS Documentation:
 * https://www.ospo.noaa.gov/Products/atmosphere/nucaps/
 * NUCAPS Sounding Documents: https://www.ospo.noaa.gov/Products/atmosphere/nucaps/docs/
 *
 * NUCAPS provides satellite-derived atmospheric sounding profiles from:
 * - CrIS (Cross-track Infrared Sounder) on Suomi-NPP, NOAA-20, NOAA-21
 * - ATMS (Advanced Technology Microwave Sounder) on Suomi-NPP, NOAA-20, NOAA-21
 *
 * Products:
 * - Temperature profiles
 * - Moisture profiles (water vapor)
 * - Ozone profiles
 * - Cloud properties
 * - Surface properties
 * - Trace gases (CO, CH4, CO2, N2O, HNO3, etc.)
 *
 * Quality flags indicate retrieval quality.
 * These should be displayed clearly in the UI.
 */

export interface NUCAPSProfile {
  satellite: 'SNPP' | 'NOAA20' | 'NOAA21';
  timestamp: string; // ISO 8601 UTC
  latitude: number;
  longitude: number;
  surfacePressureHpa: number;
  surfaceType: 'LAND' | 'WATER' | 'ICE' | 'SNOW' | 'UNKNOWN';
  qualityFlag: 'GOOD' | 'MARGINAL' | 'POOR';
  pressureLevels: Array<{
    pressureHpa: number;
    heightM: number;
    temperatureK: number;
    temperatureQC: 'GOOD' | 'MARGINAL' | 'POOR';
    waterVaporMixingRatio?: number; // g/kg
    waterVaporQC?: 'GOOD' | 'MARGINAL' | 'POOR';
    ozoneMixingRatio?: number; // ppmv
    ozoneQC?: 'GOOD' | 'MARGINAL' | 'POOR';
  }>;
  traceGases?: {
    CO?: { profile: number[]; QC: string[] };
    CH4?: { profile: number[]; QC: string[] };
    CO2?: { profile: number[]; QC: string[] };
    N2O?: { profile: number[]; QC: string[] };
    HNO3?: { profile: number[]; QC: string[] };
  };
  cloudProperties?: {
    cloudTopPressureHpa?: number;
    cloudTopTemperatureK?: number;
    cloudFraction?: number;
    cloudPhase?: 'LIQUID' | 'ICE' | 'MIXED' | 'UNKNOWN';
  };
  surfaceProperties?: {
    skinTemperatureK?: number;
    emissivity?: Record<string, number>;
    surfaceType: 'LAND' | 'WATER' | 'ICE' | 'SNOW';
  };
  retrievalInfo: {
    algorithmVersion: string;
    processingTime: string;
    retrievalQuality: 'GOOD' | 'MARGINAL' | 'POOR';
    dof: number; // degrees of freedom
    chiSquared: number;
  };
}

export interface NUCAPSSatellite {
  id: string;
  name: string;
  instruments: string[];
  status: 'OPERATIONAL' | 'STANDBY' | 'DECOMMISSIONED';
  equatorCrossingTime: string; // local solar time
}

export const NUCAPS_SATELLITES: NUCAPSSatellite[] = [
  {
    id: 'SNPP',
    name: 'Suomi-NPP',
    instruments: ['CrIS', 'ATMS', 'VIIRS', 'OMPS', 'CERES'],
    status: 'OPERATIONAL',
    equatorCrossingTime: '13:30',
  },
  {
    id: 'NOAA20',
    name: 'NOAA-20 (JPSS-1)',
    instruments: ['CrIS', 'ATMS', 'VIIRS', 'OMPS', 'CERES'],
    status: 'OPERATIONAL',
    equatorCrossingTime: '13:30',
  },
  {
    id: 'NOAA21',
    name: 'NOAA-21 (JPSS-2)',
    instruments: ['CrIS', 'ATMS', 'VIIRS', 'OMPS', 'CERES'],
    status: 'OPERATIONAL',
    equatorCrossingTime: '13:30',
  },
];

const NUCAPS_BASE = 'https://www.ncei.noaa.gov/data/nucaps';
const NUCAPS_THREDDS = 'https://www.ncei.noaa.gov/thredds/catalog/nucaps';

/**
 * Fetch NUCAPS profiles for a satellite and time range.
 */
export async function fetchNUCAPSProfiles(
  satellite: 'SNPP' | 'NOAA20' | 'NOAA21',
  startTime: string, // ISO 8601
  endTime: string,
  bbox?: { west: number; south: number; east: number; north: number }
): Promise<NUCAPSProfile[]> {
  try {
    const params = new URLSearchParams({
      satellite,
      start: startTime,
      end: endTime,
      format: 'json',
    });

    if (bbox) {
      params.set('bbox', `${bbox.west},${bbox.south},${bbox.east},${bbox.north}`);
    }

    const url = `https://www.ncei.noaa.gov/access/nucaps/search?${params}`;
    const response = await fetch(url, {
      headers: { 'Accept': 'application/json', 'User-Agent': 'MesoVortexWX/2.0' },
      signal: AbortSignal.timeout(30000),
    });

    if (!response.ok) {
      throw new Error(`NUCAPS search failed: ${response.status}`);
    }

    const data = await response.json();
    return parseNUCAPSResults(data);
  } catch (error) {
    console.error('[NUCAPS] Search failed:', error);
    return [];
  }
}

function parseNUCAPSResults(data: any): NUCAPSProfile[] {
  if (!data?.profiles || !Array.isArray(data.profiles)) return [];

  return data.profiles
    .filter((p: any) => p.latitude !== undefined && p.longitude !== undefined)
    .map((p: any) => ({
      satellite: p.satellite || 'UNKNOWN',
      timestamp: p.time || p.observation_time,
      latitude: Number(p.latitude),
      longitude: Number(p.longitude),
      surfacePressureHpa: Number(p.surface_pressure) || 1013.25,
      surfaceType: p.surface_type || 'UNKNOWN',
      qualityFlag: p.quality_flag || 'UNKNOWN',
      pressureLevels: (p.levels || []).map((l: any) => ({
        pressureHpa: Number(l.pressure) || 0,
        heightM: Number(l.height) || 0,
        temperatureK: Number(l.temperature) || 0,
        temperatureQC: l.temp_qc || 'UNKNOWN',
        waterVaporMixingRatio: l.wv_mixing_ratio !== undefined ? Number(l.wv_mixing_ratio) : undefined,
        waterVaporQC: l.wv_qc,
        ozoneMixingRatio: l.o3_mixing_ratio !== undefined ? Number(l.o3_mixing_ratio) : undefined,
        ozoneQC: l.o3_qc,
      })),
      traceGases: p.trace_gases ? {
        CO: p.trace_gases.CO ? { profile: p.trace_gases.CO.profile, QC: p.trace_gases.CO.qc } : undefined,
        CH4: p.trace_gases.CH4 ? { profile: p.trace_gases.CH4.profile, QC: p.trace_gases.CH4.qc } : undefined,
        CO2: p.trace_gases.CO2 ? { profile: p.trace_gases.CO2.profile, QC: p.trace_gases.CO2.qc } : undefined,
        N2O: p.trace_gases.N2O ? { profile: p.trace_gases.N2O.profile, QC: p.trace_gases.N2O.qc } : undefined,
        HNO3: p.trace_gases.HNO3 ? { profile: p.trace_gases.HNO3.profile, QC: p.trace_gases.HNO3.qc } : undefined,
      } : undefined,
      cloudProperties: p.cloud ? {
        cloudTopPressureHpa: p.cloud.top_pressure !== undefined ? Number(p.cloud.top_pressure) : undefined,
        cloudTopTemperatureK: p.cloud.top_temperature !== undefined ? Number(p.cloud.top_temperature) : undefined,
        cloudFraction: p.cloud.fraction !== undefined ? Number(p.cloud.fraction) : undefined,
        cloudPhase: p.cloud.phase,
      } : undefined,
      surfaceProperties: p.surface ? {
        skinTemperatureK: p.surface.skin_temp !== undefined ? Number(p.surface.skin_temp) : undefined,
        emissivity: p.surface.emissivity,
        surfaceType: p.surface.type,
      } : undefined,
      retrievalInfo: p.retrieval_info ? {
        algorithmVersion: p.retrieval_info.version,
        processingTime: p.retrieval_info.time,
        retrievalQuality: p.retrieval_info.quality,
        dof: Number(p.retrieval_info.dof) || 0,
        chiSquared: Number(p.retrieval_info.chi2) || 0,
      } : {
        algorithmVersion: 'unknown',
        processingTime: new Date().toISOString(),
        retrievalQuality: 'UNKNOWN',
        dof: 0,
        chiSquared: 0,
      },
    }));
}

/**
 * Fetch NUCAPS profiles for a geographic area and time.
 */
export async function fetchNUCAPSByArea(
  satellite: 'SNPP' | 'NOAA20' | 'NOAA21',
  bbox: { west: number; south: number; east: number; north: number },
  hours: number = 6
): Promise<NUCAPSProfile[]> {
  const endTime = new Date();
  const startTime = new Date(Date.now() - hours * 3600000);
  return fetchNUCAPSProfiles(satellite, startTime.toISOString(), endTime.toISOString(), bbox);
}

/**
 * Fetch NUCAPS profiles for a specific satellite and time.
 */
export async function fetchNUCAPSByTime(
  satellite: 'SNPP' | 'NOAA20' | 'NOAA21',
  time: string,
  bbox?: { west: number; south: number; east: number; north: number }
): Promise<NUCAPSProfile[]> {
  const endTime = new Date(time);
  const startTime = new Date(new Date(time).getTime() - 6 * 3600000);
  return fetchNUCAPSProfiles(satellite, startTime.toISOString(), endTime.toISOString(), bbox);
}

/**
 * Get NUCAPS satellite info.
 */
export function getNUCAPSSatellite(satelliteId: string): NUCAPSSatellite | undefined {
  return NUCAPS_SATELLITES.find(s => s.id === satelliteId);
}

/**
 * List NUCAPS satellites.
 */
export function listNUCAPSSatellites(): NUCAPSSatellite[] {
  return [...NUCAPS_SATELLITES];
}

/**
 * Quality flag descriptions for UI display.
 */
export const NUCAPS_QC_DESCRIPTIONS: Record<string, string> = {
  'GOOD': 'High confidence retrieval',
  'MARGINAL': 'Reduced confidence - use with caution',
  'POOR': 'Low confidence - not recommended for quantitative use',
  'UNKNOWN': 'Quality not assessed',
};

/**
 * Quality flag colors for UI.
 */
export const NUCAPS_QC_COLORS: Record<string, string> = {
  'GOOD': '#22c55e', // green
  'MARGINAL': '#fbbf24', // amber
  'POOR': '#ef4444', // red
  'UNKNOWN': '#64748b', // slate
};