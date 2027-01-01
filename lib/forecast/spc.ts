/**
 * Storm Prediction Center (SPC) API client.
 *
 * SPC Website: https://www.spc.noaa.gov/
 * SPC Products: https://www.spc.noaa.gov/products/
 *
 * Products:
 * - Convective Outlooks (Day 1, 2, 3, 4-8)
 * - Fire Weather Outlooks
 * - Mesoscale Discussions (MCD)
 * - Tornado Watches
 * - Severe Thunderstorm Watches
 * - Severe Weather Reports (LSR)
 * - Watch/Warning polygons
 */

export interface SPCOutlook {
  id: string;
  day: 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;
  categorical: 'TSTM' | 'MRGL' | 'SLGT' | 'ENH' | 'MDT' | 'HIGH';
  categoricalLabel: string;
  categoricalColor: string;
  hazards: Array<{
    type: 'tornado' | 'wind' | 'hail';
    probability: number; // percent
    categorical: 'TSTM' | 'MRGL' | 'SLGT' | 'ENH' | 'MDT' | 'HIGH';
    hatched: boolean; // significant (>=10% tornado, >=15% wind/hail)
  }>;
  validFrom: string; // ISO 8601
  validTo: string;
  issueTime: string;
  text: string;
  geometry: any; // GeoJSON geometry for the risk area
}

export interface SPCMesoscaleDiscussion {
  id: string;
  number: number;
  issueTime: string; // ISO 8601
  expireTime?: string;
  type: 'CONVECTIVE' | 'PRECIPITATION' | 'WINTER' | 'FIRE WEATHER';
  areasAffected: string[];
  summary: string;
  discussion: string;
  watchProbability?: {
    tornado: number;
    severeWind: number;
    severeHail: number;
  };
  geometry: any; // GeoJSON polygon
}

export interface SPCWatch {
  id: string;
  number: number;
  type: 'TORNADO' | 'SEVERE THUNDERSTORM';
  status: 'ACTIVE' | 'EXPIRED' | 'CANCELLED' | 'REPLACED';
  issueTime: string;
  expireTime: string;
  areaDesc: string;
  counties: string[];
  states: string[];
  hazards: string[];
  severity: 'SEVERE' | 'EXTREME';
  probability: {
    tornado: number;
    severeWind: number;
    severeHail: number;
  };
  geometry: any; // GeoJSON polygon
  statusText: string;
}

export interface SPCWatchCounty {
  fips: string;
  state: string;
  county: string;
  stateName: string;
  countyName: string;
}

export interface SPCStormReport {
  id: string;
  time: string; // ISO 8601
  lat: number;
  lon: number;
  type: 'T' | 'W' | 'H' | 'U'; // Tornado, Wind, Hail, Unknown
  magnitude?: number; // hail size (inches) or wind gust (kts)
  city: string;
  county: string;
  state: string;
  source: string; // 'LAW ENFORCEMENT', 'SPOTTER', 'PUBLIC', etc.
  remark?: string;
}

export interface SPCFireWeatherOutlook {
  day: 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;
  riskLevel: 'LOW' | 'ELEVATED' | 'CRITICAL' | 'EXTREME' | 'ISOLATED' | 'SCATTERED';
  riskLabel: string;
  validFrom: string;
  validTo: string;
  geometry: any;
}

const SPC_BASE = 'https://www.spc.noaa.gov';
const SPC_PRODUCTS_BASE = 'https://www.spc.noaa.gov/products';
const SPC_GIS_BASE = 'https://www.spc.noaa.gov/gis';

// SPC categorical risk colors
export const SPC_CATEGORICAL_COLORS: Record<string, string> = {
  TSTM: '#808080', // gray
  MRGL: '#00FF00', // green
  SLGT: '#FFFF00', // yellow
  ENH: '#FFA500', // orange
  MDT: '#FF0000', // red
  HIGH: '#FF00FF', // magenta
};

export const SPC_HAZARD_COLORS: Record<string, string> = {
  tornado: '#FF0000',
  wind: '#FF8C00',
  hail: '#00FFFF',
};

/**
 * Fetch Day 1-3 Convective Outlooks.
 */
export async function fetchSPCConvectiveOutlooks(day: 1 | 2 | 3): Promise<SPCOutlook[]> {
  try {
    const dayStr = day === 1 ? 'day1' : day === 2 ? 'day2' : 'day3';
    const url = `${SPC_PRODUCTS_BASE}/outlook/${dayStr}otlk.geojson`;
    const response = await fetch(url, {
      headers: { 'Accept': 'application/geo+json', 'User-Agent': 'MesoVortexWX/2.0' },
      signal: AbortSignal.timeout(15000),
    });

    if (!response.ok) throw new Error(`SPC Outlook fetch failed: ${response.status}`);
    const data = await response.json();
    return parseOutlookGeoJSON(data, day);
  } catch (error) {
    console.error('[SPC] Convective outlook fetch failed:', error);
    return [];
  }
}

/**
 * Fetch Day 4-8 Convective Outlooks.
 */
export async function fetchSPCExtendedOutlooks(): Promise<SPCOutlook[]> {
  try {
    const response = await fetch(`${SPC_PRODUCTS_BASE}/outlook/day48otlk.geojson`, {
      headers: { 'Accept': 'application/geo+json', 'User-Agent': 'MesoVortexWX/2.0' },
      signal: AbortSignal.timeout(15000),
    });

    if (!response.ok) throw new Error(`SPC Extended Outlook fetch failed: ${response.status}`);
    const data = await response.json();
    return parseOutlookGeoJSON(data, 4);
  } catch (error) {
    console.error('[SPC] Extended outlook fetch failed:', error);
    return [];
  }
}

function parseOutlookGeoJSON(data: any, day: number): SPCOutlook[] {
  if (!data?.features || !Array.isArray(data.features)) return [];

  return data.features
    .filter((f: any) => f.geometry && f.properties)
    .map((feature: any) => {
      const props = feature.properties;
      return {
        id: feature.id || `outlook-${day}-${Date.now()}`,
        day: day as 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8,
        categorical: props.CAT || 'TSTM',
        categoricalLabel: getCategoricalLabel(props.CAT),
        categoricalColor: SPC_CATEGORICAL_COLORS[props.CAT] || '#808080',
        hazards: parseHazards(props),
        validFrom: props.valid_from || props.valid_from,
        validTo: props.valid_to || props.valid_to,
        issueTime: props.issue_time || props.issue_time,
        text: props.text || '',
        geometry: feature.geometry,
      };
    });
}

function getCategoricalLabel(cat: string): string {
  const labels: Record<string, string> = {
    TSTM: 'General Thunderstorm',
    MRGL: 'Marginal Risk',
    SLGT: 'Slight Risk',
    ENH: 'Enhanced Risk',
    MDT: 'Moderate Risk',
    HIGH: 'High Risk',
  };
  return labels[cat] || cat;
}

function parseHazards(props: any): SPCOutlook['hazards'] {
  const hazards: SPCOutlook['hazards'] = [];
  if (props.tornado_prob !== undefined) {
    hazards.push({
      type: 'tornado',
      probability: Number(props.tornado_prob),
      categorical: props.tornado_cat || 'TSTM',
      hatched: props.tornado_hatched === 'Y',
    });
  }
  if (props.wind_prob !== undefined) {
    hazards.push({
      type: 'wind',
      probability: Number(props.wind_prob),
      categorical: props.wind_cat || 'TSTM',
      hatched: props.wind_hatched === 'Y',
    });
  }
  if (props.hail_prob !== undefined) {
    hazards.push({
      type: 'hail',
      probability: Number(props.hail_prob),
      categorical: props.hail_cat || 'TSTM',
      hatched: props.hail_hatched === 'Y',
    });
  }
  return hazards;
}

/**
 * Fetch Mesoscale Discussions.
 */
export async function fetchSPCMesoscaleDiscussions(): Promise<SPCMesoscaleDiscussion[]> {
  try {
    const response = await fetch(`${SPC_GIS_BASE}/mcd.geojson`, {
      headers: { 'Accept': 'application/geo+json', 'User-Agent': 'MesoVortexWX/2.0' },
      signal: AbortSignal.timeout(15000),
    });

    if (!response.ok) throw new Error(`SPC MCD fetch failed: ${response.status}`);
    const data = await response.json();
    return parseMCDGeoJSON(data);
  } catch (error) {
    console.error('[SPC] MCD fetch failed:', error);
    return [];
  }
}

function parseMCDGeoJSON(data: any): SPCMesoscaleDiscussion[] {
  if (!data?.features || !Array.isArray(data.features)) return [];

  return data.features
    .filter((f: any) => f.geometry && f.properties)
    .map((feature: any) => {
      const props = feature.properties;
      return {
        id: feature.id || `mcd-${Date.now()}`,
        number: Number(props.num) || 0,
        issueTime: props.issued || props.issue_time,
        expireTime: props.expire || props.expire_time,
        type: props.type || 'CONVECTIVE',
        areasAffected: props.areas ? props.areas.split(',').map((s: string) => s.trim()) : [],
        summary: props.summary || '',
        discussion: props.discussion || '',
        watchProbability: {
          tornado: Number(props.watch_prob_tor) || 0,
          severeWind: Number(props.watch_prob_wind) || 0,
          severeHail: Number(props.watch_prob_hail) || 0,
        },
        geometry: feature.geometry,
      };
    });
}

/**
 * Fetch active watches.
 */
export async function fetchSPCActiveWatches(): Promise<SPCWatch[]> {
  try {
    const response = await fetch(`${SPC_GIS_BASE}/watch.geojson`, {
      headers: { 'Accept': 'application/geo+json', 'User-Agent': 'MesoVortexWX/2.0' },
      signal: AbortSignal.timeout(15000),
    });

    if (!response.ok) throw new Error(`SPC Watch fetch failed: ${response.status}`);
    const data = await response.json();
    return parseWatchGeoJSON(data);
  } catch (error) {
    console.error('[SPC] Watch fetch failed:', error);
    return [];
  }
}

function parseWatchGeoJSON(data: any): SPCWatch[] {
  if (!data?.features || !Array.isArray(data.features)) return [];

  return data.features
    .filter((f: any) => f.geometry && f.properties)
    .map((feature: any) => {
      const props = feature.properties;
      return {
        id: feature.id || `watch-${Date.now()}`,
        number: Number(props.num) || 0,
        type: props.type || 'SEVERE THUNDERSTORM',
        status: props.status || 'ACTIVE',
        issueTime: props.issued || props.issue_time,
        expireTime: props.expire || props.expire_time,
        areaDesc: props.area || props.area_desc,
        counties: props.counties ? props.counties.split(',').map((s: string) => s.trim()) : [],
        states: props.states ? props.states.split(',').map((s: string) => s.trim()) : [],
        hazards: props.hazards ? props.hazards.split(',').map((s: string) => s.trim()) : [],
        severity: props.severity || 'SEVERE',
        probability: {
          tornado: Number(props.prob_tor) || 0,
          severeWind: Number(props.prob_wind) || 0,
          severeHail: Number(props.prob_hail) || 0,
        },
        geometry: feature.geometry,
        statusText: props.status_text || '',
      };
    });
}

/**
 * Fetch watch counties.
 */
export async function fetchSPCWatchCounties(watchNumber: number): Promise<SPCWatchCounty[]> {
  try {
    const response = await fetch(`${SPC_GIS_BASE}/watch/${watchNumber}/counties.geojson`, {
      headers: { 'Accept': 'application/geo+json', 'User-Agent': 'MesoVortexWX/2.0' },
      signal: AbortSignal.timeout(10000),
    });

    if (!response.ok) return [];
    const data = await response.json();
    return parseWatchCounties(data);
  } catch (error) {
    console.error('[SPC] Watch counties fetch failed:', error);
    return [];
  }
}

function parseWatchCounties(data: any): SPCWatchCounty[] {
  if (!data?.features || !Array.isArray(data.features)) return [];

  return data.features
    .filter((f: any) => f.geometry && f.properties)
    .map((feature: any) => {
      const props = feature.properties;
      return {
        fips: props.fips || '',
        state: props.state || '',
        county: props.name || '',
        stateName: props.state_name || '',
        countyName: props.county_name || '',
      };
    });
}

/**
 * Fetch storm reports (LSR).
 */
export async function fetchSPCStormReports(date?: string): Promise<SPCStormReport[]> {
  // Default to today if no date provided
  const dateStr = date || new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const url = `${SPC_PRODUCTS_BASE}/reports/${dateStr}_rpts_${dateStr}.csv`;

  try {
    const response = await fetch(url, {
      headers: { 'Accept': 'text/csv', 'User-Agent': 'MesoVortexWX/2.0' },
      signal: AbortSignal.timeout(15000),
    });

    if (!response.ok) {
      // Try yesterday
      const yesterday = new Date();
      yesterday.setDate(yesterday.getDate() - 1);
      const yesterdayStr = yesterday.toISOString().slice(0, 10).replace(/-/g, '');
      return fetch(`${SPC_PRODUCTS_BASE}/reports/${yesterdayStr}_rpts_${yesterdayStr}.csv`, {
        headers: { 'Accept': 'text/csv', 'User-Agent': 'MesoVortexWX/2.0' },
        signal: AbortSignal.timeout(15000),
      }).then(r => r.ok ? r.text() : Promise.reject()).then(parseStormReportsCSV);
    }

    return parseStormReportsCSV(await response.text());
  } catch (error) {
    console.error('[SPC] Storm reports fetch failed:', error);
    return [];
  }
}

function parseStormReportsCSV(csv: string): SPCStormReport[] {
  const lines = csv.trim().split('\n');
  if (lines.length < 2) return [];

  const headers = lines[0].split(',');
  const reports: SPCStormReport[] = [];

  for (let i = 1; i < lines.length; i++) {
    const values = lines[i].split(',');
    if (values.length < headers.length) continue;

    const report: Record<string, string> = {};
    headers.forEach((h, i) => { report[h] = values[i]; });

    reports.push({
      id: report.id || `${Date.now()}-${Math.random()}`,
      time: report.time || '',
      lat: Number(report.lat) || 0,
      lon: Number(report.lon) || 0,
      type: (report.type === 'T' || report.type === 'W' || report.type === 'H' ? report.type : 'U'),
      magnitude: report.mag ? Number(report.mag) : undefined,
      city: report.city || '',
      county: report.county || '',
      state: report.state || '',
      source: report.source || '',
      remark: report.remarks || report.remark,
    });
  }

  return reports;
}

/**
 * Fetch Fire Weather Outlooks.
 */
export async function fetchSPCFireWeatherOutlooks(day: 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8): Promise<SPCFireWeatherOutlook[]> {
  try {
    const dayStr = day <= 3 ? `day${day}` : 'day48';
    const url = `${SPC_PRODUCTS_BASE}/outlook/${dayStr}fw.geojson`;
    const response = await fetch(url, {
      headers: { 'Accept': 'application/geo+json', 'User-Agent': 'MesoVortexWX/2.0' },
      signal: AbortSignal.timeout(15000),
    });

    if (!response.ok) throw new Error(`SPC Fire Outlook fetch failed: ${response.status}`);
    const data = await response.json();
    return parseFireOutlookGeoJSON(data, day);
  } catch (error) {
    console.error('[SPC] Fire outlook fetch failed:', error);
    return [];
  }
}

function parseFireOutlookGeoJSON(data: any, day: number): SPCFireWeatherOutlook[] {
  if (!data?.features || !Array.isArray(data.features)) return [];

  return data.features
    .filter((f: any) => f.geometry && f.properties)
    .map((feature: any) => {
      const props = feature.properties;
      return {
        day: day as 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8,
        riskLevel: props.risk || 'LOW',
        riskLabel: getFireRiskLabel(props.risk),
        validFrom: props.valid_from || props.valid_from,
        validTo: props.valid_to || props.valid_to,
        geometry: feature.geometry,
      };
    });
}

function getFireRiskLabel(risk: string): string {
  const labels: Record<string, string> = {
    LOW: 'Low Risk',
    ELEVATED: 'Elevated Risk',
    CRITICAL: 'Critical Risk',
    EXTREME: 'Extreme Risk',
    ISOLATED: 'Isolated Dry Thunderstorms',
    SCATTERED: 'Scattered Dry Thunderstorms',
  };
  return labels[risk] || risk;
}

/**
 * Get SPC categorical risk color.
 */
export function getSPCCategoricalColor(category: string): string {
  return SPC_CATEGORICAL_COLORS[category] || '#808080';
}

/**
 * Get SPC hazard color.
 */
export function getSPCHazardColor(hazard: string): string {
  return SPC_HAZARD_COLORS[hazard] || '#808080';
}

/**
 * Get SPC categorical label.
 */
export function getSPCCategoricalLabel(category: string): string {
  const labels: Record<string, string> = {
    TSTM: 'General Thunderstorm',
    MRGL: 'Marginal Risk',
    SLGT: 'Slight Risk',
    ENH: 'Enhanced Risk',
    MDT: 'Moderate Risk',
    HIGH: 'High Risk',
  };
  return labels[category] || category;
}

/**
 * Get watch type label.
 */
export function getSPCWatchTypeLabel(type: string): string {
  return type === 'TORNADO' ? 'Tornado Watch' : 'Severe Thunderstorm Watch';
}

/**
 * Get watch status label.
 */
export function getSPCWatchStatusLabel(status: string): string {
  const labels: Record<string, string> = {
    ACTIVE: 'Active',
    EXPIRED: 'Expired',
    CANCELLED: 'Cancelled',
    REPLACED: 'Replaced',
  };
  return labels[status] || status;
}

/**
 * Get SPC hazard label.
 */
export function getSPCHazardLabel(hazard: string): string {
  const labels: Record<string, string> = {
    tornado: 'Tornado',
    wind: 'Severe Wind',
    hail: 'Large Hail',
  };
  return labels[hazard] || hazard;
}