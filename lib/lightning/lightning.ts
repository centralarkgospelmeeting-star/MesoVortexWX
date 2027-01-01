/**
 * Lightning Observations client.
 *
 * GOES Geostationary Lightning Mapper (GLM):
 * https://www.goes-r.gov/
 * 
 * Public Lightning Datasets:
 * - NOAA GOES GLM: https://www.goes-r.gov/glm/
 * - NCEI GLM Archive: https://www.ncei.noaa.gov/products/geostationary-lightning-mapper
 * - NASA GHRC: https://ghrc.nsstc.nasa.gov/home/
 * 
 * Commercial Lightning Networks:
 * - Earth Networks (ENET): https://www.earthnetworks.com/
 * - Vaisala GLD360/NDLN: https://www.vaisala.com/
 * - Blitzortung: https://www.blitzortung.org/
 * - WeatherFlow: https://weatherflow.com/
 * 
 * Note: Commercial lightning data is typically licensed. Do not redistribute
 * without permission. Educational/research access may be available.
 */

export interface LightningFlash {
  timestamp: string; // ISO 8601 UTC
  latitude: number;
  longitude: number;
  energyJoules?: number; // GLM energy
  radianceWm2sr?: number; // GLM radiance
  flashAreaKm2?: number; // flash footprint area
  flashType: 'INTRA_CLOUD' | 'CLOUD_TO_GROUND' | 'UNKNOWN';
  multiplicity?: number; // number of strokes
  peakCurrentKA?: number; // kA (for CG)
  qualityFlag?: 'GOOD' | 'MARGINAL' | 'POOR';
  source: 'GLM' | 'NLDN' | 'GLD360' | 'ENET' | 'BLITZORTUNG' | 'WEATHERFLOW' | 'UNKNOWN';
  satellite?: 'GOES16' | 'GOES17' | 'GOES18' | 'GOES19';
  flashId?: string;
}

export interface LightningDensityGrid {
  grid: Array<{
    lat: number;
    lon: number;
    density: number; // flashes/km²/min
    flashCount: number;
    energyJoules?: number;
  }>;
  timestamp: string; // ISO 8601
  resolutionKm: number;
  source: string;
}

export interface LightningNetwork {
  id: string;
  name: string;
  type: 'SATELLITE' | 'GROUND_NETWORK' | 'COMMERCIAL' | 'RESEARCH';
  coverage: 'GLOBAL' | 'CONUS' | 'REGIONAL' | 'GLOBAL_OCEAN';
  latency: string; // e.g., 'real-time', '1 min', '5 min', 'delayed'
  access: 'PUBLIC' | 'ACADEMIC' | 'COMMERCIAL' | 'RESTRICTED' | 'COMMUNITY' | 'RESEARCH';
  description: string;
  website: string;
  restrictions: string;
}

export const LIGHTNING_NETWORKS: LightningNetwork[] = [
  {
    id: 'GLM_GOES16',
    name: 'GOES-16 GLM',
    type: 'SATELLITE',
    coverage: 'CONUS',
    latency: 'real-time (seconds)',
    access: 'PUBLIC',
    description: 'GOES-16 Geostationary Lightning Mapper - optical lightning detection over Americas',
    website: 'https://www.goes-r.gov/glm/',
    restrictions: 'Public domain (NOAA/NASA). Near real-time via AWS.',
  },
  {
    id: 'GLM_GOES17',
    name: 'GOES-17 GLM',
    type: 'SATELLITE',
    coverage: 'CONUS',
    latency: 'real-time (seconds)',
    access: 'PUBLIC',
    description: 'GOES-17 GLM - optical lightning detection over Pacific/Western Americas',
    website: 'https://www.goes-r.gov/glm/',
    restrictions: 'Public domain (NOAA/NASA). Near real-time via AWS.',
  },
  {
    id: 'GLM_GOES18',
    name: 'GOES-18 GLM',
    type: 'SATELLITE',
    coverage: 'CONUS',
    latency: 'real-time (seconds)',
    access: 'PUBLIC',
    description: 'GOES-18 GLM - optical lightning detection over Western Americas',
    website: 'https://www.goes-r.gov/glm/',
    restrictions: 'Public domain (NOAA/NASA). Near real-time via AWS.',
  },
  {
    id: 'GLM_GOES19',
    name: 'GOES-19 GLM',
    type: 'SATELLITE',
    coverage: 'CONUS',
    latency: 'real-time (seconds)',
    access: 'PUBLIC',
    description: 'GOES-19 GLM - optical lightning detection over Eastern Americas',
    website: 'https://www.goes-r.gov/glm/',
    restrictions: 'Public domain (NOAA/NASA). Near real-time via AWS.',
  },
  {
    id: 'NLDN',
    name: 'National Lightning Detection Network (NLDN)',
    type: 'GROUND_NETWORK',
    coverage: 'CONUS',
    latency: 'seconds to minutes',
    access: 'COMMERCIAL',
    description: 'Vaisala NLDN - ground-based CG lightning detection network',
    website: 'https://www.vaisala.com/',
    restrictions: 'Commercial license required. Vaisala NLDN data is proprietary.',
  },
  {
    id: 'GLD360',
    name: 'Vaisala GLD360',
    type: 'GROUND_NETWORK',
    coverage: 'GLOBAL',
    latency: 'seconds to minutes',
    access: 'COMMERCIAL',
    description: 'Vaisala GLD360 - global lightning detection network',
    website: 'https://www.vaisala.com/',
    restrictions: 'Commercial license required. Proprietary data.',
  },
  {
    id: 'ENET',
    name: 'Earth Networks Total Lightning Network (ENTLN)',
    type: 'COMMERCIAL',
    coverage: 'GLOBAL',
    latency: 'seconds',
    access: 'COMMERCIAL',
    description: 'Earth Networks Total Lightning Network (IC + CG)',
    website: 'https://www.earthnetworks.com/',
    restrictions: 'Commercial license required. Educational partnerships available.',
  },
  {
    id: 'BLITZORTUNG',
    name: 'Blitzortung.org',
    type: 'GROUND_NETWORK',
    coverage: 'GLOBAL',
    latency: 'seconds to minutes',
    access: 'COMMUNITY',
    description: 'Community-based lightning detection network (amateur receivers)',
    website: 'https://www.blitzortung.org/',
    restrictions: 'Community data. Quality varies. Not for operational use.',
  },
  {
    id: 'WEATHERFLOW',
    name: 'WeatherFlow Lightning',
    type: 'COMMERCIAL',
    coverage: 'CONUS',
    latency: 'seconds',
    access: 'COMMERCIAL',
    description: 'WeatherFlow Lightning Network (Tempest stations + network)',
    website: 'https://weatherflow.com/',
    restrictions: 'Commercial. API access requires subscription.',
  },
  {
    id: 'WWLLN',
    name: 'World Wide Lightning Location Network (WWLLN)',
    type: 'RESEARCH',
    coverage: 'GLOBAL',
    latency: 'minutes to hours',
    access: 'RESEARCH',
    description: 'University of Washington - global VLF lightning network',
    website: 'https://wwlln.net/',
    restrictions: 'Research/educational use. Registration required.',
  },
];

const GLM_AWS_BASE = 'https://noaa-goes16.s3.amazonaws.com';
const GLM_NCEI_BASE = 'https://www.ncei.noaa.gov/data/geostationary-lightning-mapper';

/**
 * Fetch GLM lightning flashes from AWS for GOES-16/17/18.
 * Returns flashes as GeoJSON FeatureCollection.
 */
export async function fetchGLMFlashes(
  satellite: 'GOES16' | 'GOES17' | 'GOES18' | 'GOES19',
  startTime: string, // ISO 8601
  endTime: string,
  bbox?: { west: number; south: number; east: number; north: number }
): Promise<LightningFlash[]> {
  // GLM data on AWS is in NetCDF format. For real-time access, use the NCEI archive
  // or the GOES-R GLM Level 2 product.
  // This is a placeholder - real implementation would use AWS S3 or NCEI API.
  console.warn('[GLM] Direct GLM access requires AWS S3 or NCEI API integration');
  return [];
}

/**
 * Fetch lightning data from NCEI GLM archive.
 */
export async function fetchGLMFromNCEI(
  satellite: 'GOES16' | 'GOES17' | 'GOES18' | 'GOES19',
  startTime: string,
  endTime: string,
  bbox?: { west: number; south: number; east: number; north: number }
): Promise<LightningFlash[]> {
  // NCEI GLM archive access
  const params = new URLSearchParams({
    satellite,
    start: startTime,
    end: endTime,
    format: 'json',
  });
  if (bbox) {
    params.set('bbox', `${bbox.west},${bbox.south},${bbox.east},${bbox.north}`);
  }

  try {
    const response = await fetch(`https://www.ncei.noaa.gov/access/glm/search?${params}`, {
      headers: { 'Accept': 'application/json', 'User-Agent': 'MesoVortexWX/2.0' },
      signal: AbortSignal.timeout(30000),
    });
    if (!response.ok) return [];
    const data = await response.json();
    return parseGLMData(data);
  } catch (error) {
    console.error('[GLM NCEI] Fetch failed:', error);
    return [];
  }
}

function parseGLMData(data: any): LightningFlash[] {
  if (!data?.flashes || !Array.isArray(data.flashes)) return [];
  return data.flashes
    .map((flash: any) => ({
      timestamp: flash.time,
      latitude: Number(flash.lat),
      longitude: Number(flash.lon),
      energyJoules: flash.energy,
      radianceWm2sr: flash.radiance,
      flashAreaKm2: flash.area,
      flashType: flash.type || 'UNKNOWN',
      multiplicity: flash.multiplicity,
      peakCurrentKA: flash.peak_current,
      qualityFlag: flash.quality,
      source: 'GLM',
      satellite: flash.satellite,
      flashId: flash.flash_id,
    }))
    .filter((fl: LightningFlash) => fl.latitude !== undefined && fl.longitude !== undefined);
}

/**
 * Fetch lightning density grid from GLM.
 */
export async function fetchGLMLightningDensity(
  satellite: 'GOES16' | 'GOES17' | 'GOES18' | 'GOES19',
  bbox: { west: number; south: number; east: number; north: number },
  resolutionKm: number = 10,
  minutes: number = 5
): Promise<LightningDensityGrid> {
  // This would query the GLM density product
  // Placeholder implementation
  return {
    grid: [],
    timestamp: new Date().toISOString(),
    resolutionKm,
    source: `GLM-${minutes}min`,
  };
}

/**
 * Get lightning network info.
 */
export function getLightningNetwork(id: string): LightningNetwork | undefined {
  return LIGHTNING_NETWORKS.find(n => n.id === id);
}

/**
 * List all lightning networks.
 */
export function listLightningNetworks(): LightningNetwork[] {
  return [...LIGHTNING_NETWORKS];
}

/**
 * Get lightning networks by type.
 */
export function getLightningNetworksByType(type: LightningNetwork['type']): LightningNetwork[] {
  return LIGHTNING_NETWORKS.filter(n => n.type === type);
}

/**
 * Get lightning networks by access level.
 */
export function getLightningNetworksByAccess(access: LightningNetwork['access']): LightningNetwork[] {
  return LIGHTNING_NETWORKS.filter(n => n.access === access);
}

/**
 * Get public/free lightning networks.
 */
export function getPublicLightningNetworks(): LightningNetwork[] {
  return LIGHTNING_NETWORKS.filter(n => n.access === 'PUBLIC' || n.access === 'COMMUNITY' || n.access === 'RESEARCH');
}

/**
 * Get commercial lightning networks (require license).
 */
export function getCommercialLightningNetworks(): LightningNetwork[] {
  return LIGHTNING_NETWORKS.filter(n => n.access === 'COMMERCIAL');
}