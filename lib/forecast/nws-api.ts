/**
 * National Weather Service API client.
 *
 * NWS API Documentation: https://www.weather.gov/documentation/services-web-api
 * API Base: https://api.weather.gov/
 *
 * Key endpoints:
 * - /points/{lat},{lon} - Forecast office and grid info
 * - /gridpoints/{office}/{grid X},{grid Y}/forecast - Zone forecast
 * - /gridpoints/{office}/{grid X},{grid Y}/forecast/hourly - Hourly forecast
 * - /gridpoints/{office}/{grid X},{grid Y}/forecast/grid - Grid forecast
 * - /zones/{zoneId}/forecast - Zone forecast
 * - /alerts/active - Active alerts
 * - /alerts/active?zone={zoneId} - Alerts for zone
 * - /stations/{stationId}/observations - Station observations
 * - /products/types/{productType}/locations/{office} - Product listings
 */

export interface NWSPointMetadata {
  properties: {
    forecastOffice: string;
    gridId: string;
    gridX: number;
    gridY: number;
    forecast: string;
    forecastHourly: string;
    forecastGridData: string;
    observationStations: string;
    relativeLocation: {
      type: 'Feature';
      geometry: { type: 'Point'; coordinates: [number, number] };
      properties: {
        city: string;
        state: string;
        distance: { value: number; unitCode: string };
        bearing: { value: number; unitCode: string };
      };
    };
    forecastZone: string;
    county: string;
    fireWeatherZone: string;
    timeZone: string;
    radarStation: string;
  };
}

export interface NWSForecast {
  properties: {
    updated: string;
    units: 'us' | 'si';
    forecastGenerator: string;
    generatedAt: string;
    updateTime: string;
    validTimes: string;
    elevation: { value: number; unitCode: string };
    periods: NWSForecastPeriod[];
  };
}

export interface NWSForecastPeriod {
  number: number;
  name: string;
  startTime: string;
  endTime: string;
  isDaytime: boolean;
  temperature: number;
  temperatureUnit: 'F' | 'C';
  temperatureTrend?: string;
  probabilityOfPrecipitation: { value: number | null; unitCode: string };
  dewpoint: { value: number | null; unitCode: string };
  relativeHumidity: { value: number | null; unitCode: string };
  windSpeed: string;
  windDirection: string;
  icon: string;
  shortForecast: string;
  detailedForecast: string;
}

export interface NWSGridForecast {
  properties: {
    updated: string;
    validTimes: string;
    temperature: {
      values: Array<{ validTime: string; value: number }>;
      uom: string;
    };
    maxTemperature?: { values: Array<{ validTime: string; value: number }>; uom: string };
    minTemperature?: { values: Array<{ validTime: string; value: number }>; uom: string };
    probabilityOfPrecipitation: { values: Array<{ validTime: string; value: number }>; uom: string };
    dewpoint: { values: Array<{ validTime: string; value: number }>; uom: string };
    relativeHumidity: { values: Array<{ validTime: string; value: number }>; uom: string };
    windSpeed: { values: Array<{ validTime: string; value: number }>; uom: string };
    windDirection: { values: Array<{ validTime: string; value: number }>; uom: string };
    windGust?: { values: Array<{ validTime: string; value: number }>; uom: string };
    skyCover?: { values: Array<{ validTime: string; value: number }>; uom: string };
    weather?: { values: Array<{ validTime: string; value: string }>; uom: string };
    quantitativePrecipitation?: { values: Array<{ validTime: string; value: number }>; uom: string };
    snowfallAmount?: { values: Array<{ validTime: string; value: number }>; uom: string };
    iceAccumulation?: { values: Array<{ validTime: string; value: number }>; uom: string };
    weatherCodes?: { values: Array<{ validTime: string; value: string }>; uom: string };
  };
}

export interface NWSAlert {
  id: string;
  type: 'Feature';
  geometry: any;
  properties: {
    id: string;
    areaDesc: string;
    geocode: { UGC: string[] };
    affectedZones: string[];
    effective: string;
    onset: string;
    expires: string;
    ends: string;
    status: 'Actual' | 'Exercise' | 'System' | 'Test' | 'Draft';
    messageType: 'Alert' | 'Update' | 'Cancel' | 'Ack' | 'Error';
    urgency: 'Immediate' | 'Expected' | 'Future' | 'Past' | 'Unknown';
    severity: 'Extreme' | 'Severe' | 'Moderate' | 'Minor' | 'Unknown';
    certainty: 'Observed' | 'Likely' | 'Possible' | 'Unlikely' | 'Unknown';
    severity2: 'Extreme' | 'Severe' | 'Moderate' | 'Minor' | 'Unknown';
    urgency2: 'Immediate' | 'Expected' | 'Future' | 'Past' | 'Unknown';
    certainty2: 'Observed' | 'Likely' | 'Possible' | 'Unlikely' | 'Unknown';
    event: string;
    senderName: string;
    sender: string;
    sent: string;
    category: 'Met' | 'Geo' | 'Safety' | 'Security' | 'Rescue' | 'Fire' | 'Health' | 'Env' | 'Transport' | 'Infra' | 'CBRNE' | 'Other';
    vtec: string;
    significance: string;
    phenomena: string;
    office: string;
  };
}

export interface NWSStation {
  id: string;
  type: 'Feature';
  geometry: { type: 'Point'; coordinates: [number, number] };
  properties: {
    stationIdentifier: string;
    name: string;
    timeZone: string;
    state: string;
    county: string;
    elevation: { value: number; unitCode: string };
    location: string;
  };
}

export interface NWSObservation {
  id: string;
  type: 'Feature';
  geometry: { type: 'Point'; coordinates: [number, number] };
  properties: {
    stationId: string;
    stationName: string;
    timestamp: string;
    temperature: { value: number | null; unitCode: string };
    dewpoint: { value: number | null; unitCode: string };
    windDirection: { value: number | null; unitCode: string };
    windSpeed: { value: number | null; unitCode: string };
    windGust: { value: number | null; unitCode: string };
    barometricPressure: { value: number | null; unitCode: string };
    seaLevelPressure: { value: number | null; unitCode: string };
    visibility: { value: number | null; unitCode: string };
    maxTemperatureLast24Hours: { value: number | null; unitCode: string };
    minTemperatureLast24Hours: { value: number | null; unitCode: string };
    precipitationLastHour: { value: number | null; unitCode: string };
    precipitationLast3Hours: { value: number | null; unitCode: string };
    precipitationLast6Hours: { value: number | null; unitCode: string };
    relativeHumidity: { value: number | null; unitCode: string };
    windChill: { value: number | null; unitCode: string };
    heatIndex: { value: number | null; unitCode: string };
    cloudLayers: Array<{
      amount: string;
      base: { value: number | null; unitCode: string };
    }>;
    presentWeather: string[];
    cloudCover: { value: number | null; unitCode: string };
  };
}

export interface NWSZone {
  id: string;
  type: 'Feature';
  geometry: any;
  properties: {
    id: string;
    name: string;
    state: string;
    zoneType: 'forecast' | 'county' | 'fire' | 'marine';
    zoneId: string;
    forecastOffice: string;
    timeZone: string;
  };
}

const NWS_API_BASE = 'https://api.weather.gov';

/**
 * Get point metadata for a lat/lon.
 */
export async function fetchNWSPoint(lat: number, lon: number): Promise<NWSPointMetadata | null> {
  try {
    const response = await fetch(`${NWS_API_BASE}/points/${lat.toFixed(4)},${lon.toFixed(4)}`, {
      headers: { 'Accept': 'application/ld+json', 'User-Agent': 'MesoVortexWX/2.0 (https://mesovortex-wx.vercel.app)' },
      signal: AbortSignal.timeout(10000),
    });

    if (!response.ok) {
      if (response.status === 404) return null;
      throw new Error(`NWS Points API error: ${response.status}`);
    }

    return await response.json();
  } catch (error) {
    console.error('[NWS] Point metadata fetch failed:', error);
    return null;
  }
}

/**
 * Get zone forecast for a point.
 */
export async function fetchNWSZoneForecast(lat: number, lon: number): Promise<NWSForecast | null> {
  const point = await fetchNWSPoint(lat, lon);
  if (!point) return null;

  try {
    const response = await fetch(point.properties.forecast, {
      headers: { 'Accept': 'application/ld+json', 'User-Agent': 'MesoVortexWX/2.0' },
      signal: AbortSignal.timeout(10000),
    });

    if (!response.ok) throw new Error(`NWS Forecast error: ${response.status}`);
    return await response.json();
  } catch (error) {
    console.error('[NWS] Zone forecast fetch failed:', error);
    return null;
  }
}

/**
 * Get hourly forecast for a point.
 */
export async function fetchNWSHourlyForecast(lat: number, lon: number): Promise<NWSForecast | null> {
  const point = await fetchNWSPoint(lat, lon);
  if (!point) return null;

  try {
    const response = await fetch(point.properties.forecastHourly, {
      headers: { 'Accept': 'application/ld+json', 'User-Agent': 'MesoVortexWX/2.0' },
      signal: AbortSignal.timeout(10000),
    });

    if (!response.ok) throw new Error(`NWS Hourly Forecast error: ${response.status}`);
    return await response.json();
  } catch (error) {
    console.error('[NWS] Hourly forecast fetch failed:', error);
    return null;
  }
}

/**
 * Get gridpoint forecast (gridded data).
 */
export async function fetchNWSGridForecast(lat: number, lon: number): Promise<NWSGridForecast | null> {
  const point = await fetchNWSPoint(lat, lon);
  if (!point) return null;

  try {
    const response = await fetch(point.properties.forecastGridData, {
      headers: { 'Accept': 'application/ld+json', 'User-Agent': 'MesoVortexWX/2.0' },
      signal: AbortSignal.timeout(10000),
    });

    if (!response.ok) throw new Error(`NWS Grid Forecast error: ${response.status}`);
    return await response.json();
  } catch (error) {
    console.error('[NWS] Grid forecast fetch failed:', error);
    return null;
  }
}

/**
 * Get active alerts for a point.
 */
export async function fetchNWSAlertsForPoint(lat: number, lon: number): Promise<NWSAlert[]> {
  const point = await fetchNWSPoint(lat, lon);
  if (!point) return [];

  try {
    const zoneId = point.properties.forecastZone;
    const response = await fetch(`${NWS_API_BASE}/alerts/active?zone=${zoneId}`, {
      headers: { 'Accept': 'application/ld+json', 'User-Agent': 'MesoVortexWX/2.0' },
      signal: AbortSignal.timeout(10000),
    });

    if (!response.ok) throw new Error(`NWS Alerts error: ${response.status}`);
    const data = await response.json();
    return data.features || [];
  } catch (error) {
    console.error('[NWS] Alerts fetch failed:', error);
    return [];
  }
}

/**
 * Get active alerts for a zone.
 */
export async function fetchNWSAlertsForZone(zoneId: string): Promise<NWSAlert[]> {
  try {
    const response = await fetch(`${NWS_API_BASE}/alerts/active?zone=${zoneId}`, {
      headers: { 'Accept': 'application/ld+json', 'User-Agent': 'MesoVortexWX/2.0' },
      signal: AbortSignal.timeout(10000),
    });

    if (!response.ok) throw new Error(`NWS Alerts error: ${response.status}`);
    const data = await response.json();
    return data.features || [];
  } catch (error) {
    console.error('[NWS] Zone alerts fetch failed:', error);
    return [];
  }
}

/**
 * Get active alerts for a state.
 */
export async function fetchNWSAlertsForState(stateCode: string): Promise<NWSAlert[]> {
  try {
    const response = await fetch(`${NWS_API_BASE}/alerts/active?area=${stateCode.toUpperCase()}`, {
      headers: { 'Accept': 'application/ld+json', 'User-Agent': 'MesoVortexWX/2.0' },
      signal: AbortSignal.timeout(10000),
    });

    if (!response.ok) throw new Error(`NWS Alerts error: ${response.status}`);
    const data = await response.json();
    return data.features || [];
  } catch (error) {
    console.error('[NWS] State alerts fetch failed:', error);
    return [];
  }
}

/**
 * Get all active alerts.
 */
export async function fetchAllNWSAlerts(): Promise<NWSAlert[]> {
  try {
    const response = await fetch(`${NWS_API_BASE}/alerts/active`, {
      headers: { 'Accept': 'application/ld+json', 'User-Agent': 'MesoVortexWX/2.0' },
      signal: AbortSignal.timeout(30000),
    });

    if (!response.ok) throw new Error(`NWS Alerts error: ${response.status}`);
    const data = await response.json();
    return data.features || [];
  } catch (error) {
    console.error('[NWS] All alerts fetch failed:', error);
    return [];
  }
}

/**
 * Get observation stations near a point.
 */
export async function fetchNWSStations(lat: number, lon: number): Promise<NWSStation[]> {
  const point = await fetchNWSPoint(lat, lon);
  if (!point) return [];

  try {
    const response = await fetch(point.properties.observationStations, {
      headers: { 'Accept': 'application/ld+json', 'User-Agent': 'MesoVortexWX/2.0' },
      signal: AbortSignal.timeout(10000),
    });

    if (!response.ok) throw new Error(`NWS Stations error: ${response.status}`);
    const data = await response.json();
    return data.features || [];
  } catch (error) {
    console.error('[NWS] Stations fetch failed:', error);
    return [];
  }
}

/**
 * Get latest observations for a station.
 */
export async function fetchNWSStationObservations(stationId: string, hours: number = 24): Promise<NWSObservation[]> {
  try {
    const params = new URLSearchParams({
      start: new Date(Date.now() - hours * 3600000).toISOString(),
      end: new Date().toISOString(),
    });

    const response = await fetch(`${NWS_API_BASE}/stations/${stationId}/observations?${params}`, {
      headers: { 'Accept': 'application/ld+json', 'User-Agent': 'MesoVortexWX/2.0' },
      signal: AbortSignal.timeout(15000),
    });

    if (!response.ok) throw new Error(`NWS Observations error: ${response.status}`);
    const data = await response.json();
    return data.features || [];
  } catch (error) {
    console.error('[NWS] Station observations fetch failed:', error);
    return [];
  }
}

/**
 * Get forecast office metadata.
 */
export async function fetchNWSOffice(officeId: string): Promise<any> {
  try {
    const response = await fetch(`${NWS_API_BASE}/offices/${officeId}`, {
      headers: { 'Accept': 'application/ld+json', 'User-Agent': 'MesoVortexWX/2.0' },
      signal: AbortSignal.timeout(10000),
    });

    if (!response.ok) return null;
    return await response.json();
  } catch {
    return null;
  }
}

/**
 * Get zone metadata.
 */
export async function fetchNWSZone(zoneId: string): Promise<NWSZone | null> {
  try {
    const response = await fetch(`${NWS_API_BASE}/zones/${zoneId}`, {
      headers: { 'Accept': 'application/ld+json', 'User-Agent': 'MesoVortexWX/2.0' },
      signal: AbortSignal.timeout(10000),
    });

    if (!response.ok) return null;
    return await response.json();
  } catch {
    return null;
  }
}

/**
 * Get product listing for an office.
 */
export async function fetchNWSProducts(officeId: string, productType: string): Promise<any[]> {
  try {
    const response = await fetch(`${NWS_API_BASE}/products/types/${productType}/locations/${officeId}`, {
      headers: { 'Accept': 'application/ld+json', 'User-Agent': 'MesoVortexWX/2.0' },
      signal: AbortSignal.timeout(10000),
    });

    if (!response.ok) return [];
    const data = await response.json();
    return data?.features || [];
  } catch {
    return [];
  }
}

/**
 * Get product by ID.
 */
export async function fetchNWSProduct(productId: string): Promise<any | null> {
  try {
    const response = await fetch(`${NWS_API_BASE}/products/${productId}`, {
      headers: { 'Accept': 'application/ld+json', 'User-Agent': 'MesoVortexWX/2.0' },
      signal: AbortSignal.timeout(10000),
    });

    if (!response.ok) return null;
    return await response.json();
  } catch {
    return null;
  }
}

/**
 * Get forecast discussion (AFD) for an office.
 */
export async function fetchAFD(officeId: string): Promise<string | null> {
  try {
    const response = await fetch(`${NWS_API_BASE}/products/types/AFD/locations/${officeId}`, {
      headers: { 'Accept': 'application/ld+json', 'User-Agent': 'MesoVortexWX/2.0' },
      signal: AbortSignal.timeout(10000),
    });

    if (!response.ok) return null;
    const data = await response.json();
    if (!data?.features?.length) return null;

    const productId = data.features[0].id;
    const productResponse = await fetch(`${NWS_API_BASE}/products/${productId}`, {
      headers: { 'Accept': 'application/ld+json', 'User-Agent': 'MesoVortexWX/2.0' },
      signal: AbortSignal.timeout(10000),
    });

    if (!productResponse.ok) return null;
    const productData = await productResponse.json();
    return productData.properties?.productText || null;
  } catch {
    return null;
  }
}

/**
 * Get weather.gov API rate limit info.
 */
export async function checkNWSRateLimit(): Promise<{ remaining: number; reset: number } | null> {
  try {
    const response = await fetch(NWS_API_BASE, {
      method: 'HEAD',
      headers: { 'User-Agent': 'MesoVortexWX/2.0' },
      signal: AbortSignal.timeout(5000),
    });

    const remaining = response.headers.get('X-RateLimit-Remaining');
    const reset = response.headers.get('X-RateLimit-Reset');

    if (remaining && reset) {
      return { remaining: parseInt(remaining), reset: parseInt(reset) };
    }
    return null;
  } catch {
    return null;
  }
}