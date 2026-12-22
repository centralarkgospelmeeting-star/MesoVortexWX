/**
 * Phase 39 - SHARPpy Sounding Analysis Types
 *
 * TypeScript interfaces for the SHARPpy sounding analysis service.
 * These types mirror the Python Pydantic models in sharppy_service/app.py.
 */

export interface SoundingLevel {
  pressure: number;       // hPa
  height?: number;        // m AGL
  tempC?: number;         // Temperature (C)
  dwpc?: number;          // Dewpoint (C)
  windDirDeg?: number;    // Wind direction (degrees)
  windSpdKt?: number;     // Wind speed (knots)
}

export interface SoundingRequest {
  siteId?: string;
  siteName?: string;
  lat: number;
  lon: number;
  elevationM?: number;
  observedAt?: string;    // ISO 8601
  source?: string;        // 'RAOB', 'HRRR', 'RAP', 'GFS', 'GDPS', etc.
  levels: SoundingLevel[];
}

export interface SoundingParameters {
  sbcape?: number;        // Surface-Based CAPE (J/kg)
  mlcape?: number;        // Mixed-Layer CAPE (J/kg)
  mucape?: number;        // Most Unstable CAPE (J/kg)
  sbcin?: number;         // Surface-Based CIN (J/kg)
  mlcin?: number;         // Mixed-Layer CIN (J/kg)
  mucin?: number;         // Most Unstable CIN (J/kg)
  lcl?: number;           // Lifted Condensation Level (hPa)
  lfc?: number;           // Level of Free Convection (hPa)
  el?: number;            // Equilibrium Level (hPa)
  bulkShear06?: number;   // 0-6 km Bulk Shear (knots)
  srh01?: number;         // 0-1 km Storm Relative Helicity (m^2/s^2)
  srh03?: number;         // 0-3 km Storm Relative Helicity (m^2/s^2)
  pwat?: number;          // Precipitable Water (inches)
  liftedIndex?: number;   // Lifted Index (C)
  showalterIndex?: number;// Showalter Index (C)
  kIndex?: number;        // K-Index
  totalsIndex?: number;   // Total Totals Index
  scp?: number;           // Supercell Composite Parameter
  stp?: number;           // Significant Tornado Parameter
}

export interface SkewTTrace {
  pressure: number[];     // hPa
  temperature: number[];  // C
  dewpoint: number[];     // C
  parcelTrace: number[];  // C
  windBarbs: WindBarb[];
}

export interface WindBarb {
  pressure: number;   // hPa
  direction: number;  // degrees
  speed: number;      // knots
}

export interface HodographLevel {
  height: number;   // km AGL
  u: number;        // East wind component (knots)
  v: number;        // North wind component (knots)
}

export interface HodographData {
  levels: HodographLevel[];         // Ground-relative wind profile
  stormRelative: HodographLevel[];  // Storm-relative wind profile
}

export interface SoundingResponse {
  available: boolean;
  siteId?: string;
  siteName?: string;
  lat?: number;
  lon?: number;
  elevationM?: number;
  observedAt?: string;
  source?: string;
  parameters?: SoundingParameters;
  skewt?: SkewTTrace;
  hodograph?: HodographData;
  error?: string;
}

/**
 * SHARPpy service configuration
 */
export const SHARPPY_SERVICE_URL = process.env.NEXT_PUBLIC_SHARPPY_SERVICE_URL ||
  'http://localhost:8000';

/**
 * Call the SHARPpy service to analyze a sounding.
 */
export async function analyzeSounding(request: SoundingRequest): Promise<SoundingResponse> {
  const response = await fetch(`${SHARPPY_SERVICE_URL}/api/skewt`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(request),
  });

  if (!response.ok) {
    const errorText = await response.text().catch(() => 'Unknown error');
    throw new Error(`SHARPpy service error: ${response.status} ${errorText}`);
  }

  return response.json();
}

/**
 * Check SHARPpy service health.
 */
export async function checkSharppyHealth(): Promise<{ status: string; sharppy_available: boolean }> {
  const response = await fetch(`${SHARPPY_SERVICE_URL}/api/health`);
  if (!response.ok) {
    throw new Error(`SHARPpy service health check failed: ${response.status}`);
  }
  return response.json();
}

/**
 * Get SHARPpy capabilities.
 */
export async function getSharppyCapabilities(): Promise<{ capabilities: Array<{ id: string; name: string; units: string }>; sharppy_available: boolean }> {
  const response = await fetch(`${SHARPPY_SERVICE_URL}/api/capabilities`);
  if (!response.ok) {
    throw new Error(`SHARPpy capabilities request failed: ${response.status}`);
  }
  return response.json();
}