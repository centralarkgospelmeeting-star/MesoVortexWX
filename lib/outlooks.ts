/** Verified outlook product registry for the Outlooks workspace.
 *
 * Products are real NOAA/NWS/NDMC sources. No synthetic outlook geometry is
 * created here; every product is served from a verified upstream endpoint.
 */

export type OutlookProductId =
  | 'spc_convective'
  | 'spc_fire'
  | 'wpc_ero'
  | 'usdm_drought'
  | 'cpc_6_10_temp'
  | 'cpc_6_10_precip'
  | 'cpc_8_14_temp'
  | 'cpc_8_14_precip'
  | 'cpc_monthly_temp'
  | 'cpc_monthly_precip'
  | 'cpc_seasonal_temp'
  | 'cpc_seasonal_precip';

export type OutlookProduct = {
  id: OutlookProductId;
  label: string;
  shortLabel: string;
  agency: string;
  /** Available day numbers. Empty means the product is not day-parameterized. */
  days: number[];
  /** API endpoint for the selected day number. */
  endpoint: (day: number) => string;
  /** Honest source scope for evidence panels. */
  source: string;
};

const dayNumbers = (count: number) => Array.from({ length: count }, (_, i) => i + 1);

export const OUTLOOK_PRODUCTS: OutlookProduct[] = [
  {
    id: 'spc_convective',
    label: 'SPC Convective Outlook',
    shortLabel: 'SPC Convective',
    agency: 'NOAA/NWS Storm Prediction Center',
    days: dayNumbers(3),
    endpoint: (day) => `/api/spc/outlooks?day=${day}`,
    source: 'https://www.spc.noaa.gov/products/outlook/',
  },
  {
    id: 'spc_fire',
    label: 'SPC Fire Weather Outlook',
    shortLabel: 'SPC Fire Weather',
    agency: 'NOAA/NWS Storm Prediction Center',
    days: dayNumbers(8),
    endpoint: (day) => `/api/spc/fire-outlooks?day=${day}`,
    source: 'https://mapservices.weather.noaa.gov/vector/rest/services/fire_weather/SPC_firewx/MapServer/',
  },
  {
    id: 'wpc_ero',
    label: 'WPC Excessive Rainfall Outlook',
    shortLabel: 'WPC ERO',
    agency: 'NOAA/NWS Weather Prediction Center',
    days: dayNumbers(5),
    endpoint: (day) => `/api/wpc/ero?day=${day}`,
    source: 'https://www.wpc.ncep.noaa.gov/exper/eromap/',
  },
  {
    id: 'usdm_drought',
    label: 'U.S. Drought Monitor',
    shortLabel: 'Drought Monitor',
    agency: 'NDMC / NOAA / USDA',
    days: [],
    endpoint: () => '/api/drought/usdm',
    source: 'https://mesonet.agron.iastate.edu/geojson/usdm.py',
  },
  {
    id: 'cpc_6_10_temp',
    label: 'CPC 6-10 Day Temperature Outlook',
    shortLabel: 'CPC 6-10 Temp',
    agency: 'NOAA/NWS Climate Prediction Center',
    days: [],
    endpoint: () => '/api/cpc/outlooks?product=6-10-day',
    source: 'https://www.cpc.ncep.noaa.gov/products/predictions/610day/',
  },
  {
    id: 'cpc_6_10_precip',
    label: 'CPC 6-10 Day Precipitation Outlook',
    shortLabel: 'CPC 6-10 Precip',
    agency: 'NOAA/NWS Climate Prediction Center',
    days: [],
    endpoint: () => '/api/cpc/outlooks?product=6-10-day-precip',
    source: 'https://www.cpc.ncep.noaa.gov/products/predictions/610day/',
  },
  {
    id: 'cpc_8_14_temp',
    label: 'CPC 8-14 Day Temperature Outlook',
    shortLabel: 'CPC 8-14 Temp',
    agency: 'NOAA/NWS Climate Prediction Center',
    days: [],
    endpoint: () => '/api/cpc/outlooks?product=8-14-day',
    source: 'https://www.cpc.ncep.noaa.gov/products/predictions/814day/',
  },
  {
    id: 'cpc_8_14_precip',
    label: 'CPC 8-14 Day Precipitation Outlook',
    shortLabel: 'CPC 8-14 Precip',
    agency: 'NOAA/NWS Climate Prediction Center',
    days: [],
    endpoint: () => '/api/cpc/outlooks?product=8-14-day-precip',
    source: 'https://www.cpc.ncep.noaa.gov/products/predictions/814day/',
  },
  {
    id: 'cpc_monthly_temp',
    label: 'CPC Monthly Temperature Outlook',
    shortLabel: 'CPC Monthly Temp',
    agency: 'NOAA/NWS Climate Prediction Center',
    days: [],
    endpoint: () => '/api/cpc/outlooks?product=monthly-temp',
    source: 'https://www.cpc.ncep.noaa.gov/products/predictions/30day/',
  },
  {
    id: 'cpc_monthly_precip',
    label: 'CPC Monthly Precipitation Outlook',
    shortLabel: 'CPC Monthly Precip',
    agency: 'NOAA/NWS Climate Prediction Center',
    days: [],
    endpoint: () => '/api/cpc/outlooks?product=monthly-precip',
    source: 'https://www.cpc.ncep.noaa.gov/products/predictions/30day/',
  },
  {
    id: 'cpc_seasonal_temp',
    label: 'CPC Seasonal Temperature Outlook',
    shortLabel: 'CPC Seasonal Temp',
    agency: 'NOAA/NWS Climate Prediction Center',
    days: [],
    endpoint: () => '/api/cpc/outlooks?product=seasonal-temp',
    source: 'https://www.cpc.ncep.noaa.gov/products/predictions/long_range/seasonal.php?lead=1',
  },
  {
    id: 'cpc_seasonal_precip',
    label: 'CPC Seasonal Precipitation Outlook',
    shortLabel: 'CPC Seasonal Precip',
    agency: 'NOAA/NWS Climate Prediction Center',
    days: [],
    endpoint: () => '/api/cpc/outlooks?product=seasonal-precip',
    source: 'https://www.cpc.ncep.noaa.gov/products/predictions/long_range/seasonal.php?lead=1',
  },
];

export const DEFAULT_OUTLOOK_PRODUCT: OutlookProductId = 'spc_convective';

export function getOutlookProduct(id: string | null | undefined): OutlookProduct {
  return OUTLOOK_PRODUCTS.find((p) => p.id === id) || OUTLOOK_PRODUCTS[0];
}

/** Convert a display day label such as "Day 1" to an API day number. */
export function outlookDayNumber(day: string | number | null | undefined, fallback = 1): number {
  if (typeof day === 'number' && Number.isFinite(day)) return day;
  const match = /(\d+)/.exec(String(day || ''));
  const parsed = match ? Number(match[1]) : NaN;
  return Number.isFinite(parsed) ? parsed : fallback;
}

/** Normalize a selected day against the product's real available days. */
export function normalizeOutlookDay(productId: string, day: string | number | null | undefined): number {
  const product = getOutlookProduct(productId);
  const requested = outlookDayNumber(day, product.days[0] || 1);
  if (!product.days.length) return requested;
  return product.days.includes(requested) ? requested : product.days[0];
}

const SPC_CATEGORY_LABELS: Record<string, string> = {
  '2': 'General Thunderstorms',
  '3': 'Marginal',
  '4': 'Slight',
  '5': 'Enhanced',
  '6': 'Moderate',
  '7': 'High',
};

const SPC_CATEGORY_COLORS: Record<string, string> = {
  '2': '#c1e9c1',
  '3': '#8fd3a3',
  '4': '#f6d066',
  '5': '#e8a13a',
  '6': '#e2562f',
  '7': '#d63d3d',
};

const FIRE_CATEGORY_LABELS: Record<string, string> = {
  '5': 'Elevated',
  '8': 'Critical',
  '10': 'Extreme',
};

const FIRE_CATEGORY_COLORS: Record<string, string> = {
  '5': '#fde68a',
  '8': '#f97316',
  '10': '#dc2626',
};

const ERO_LABELS: Record<string, string> = {
  '1': 'Marginal',
  '2': 'Moderate',
  '3': 'High',
  '4': 'Very High',
};

const ERO_COLORS: Record<string, string> = {
  '1': '#facc15',
  '2': '#fb923c',
  '3': '#ef4444',
  '4': '#7f1d1d',
};

const DROUGHT_LABELS: Record<string, string> = {
  '0': 'D0 Abnormally Dry',
  '1': 'D1 Moderate Drought',
  '2': 'D2 Severe Drought',
  '3': 'D3 Extreme Drought',
  '4': 'D4 Exceptional Drought',
};

const DROUGHT_COLORS: Record<string, string> = {
  '0': '#ffff00',
  '1': '#fcd117',
  '2': '#f97316',
  '3': '#dc2626',
  '4': '#7f1d1d',
};

function pick(props: any, keys: string[]): string {
  for (const key of keys) {
    const value = props?.[key];
    if (value !== undefined && value !== null && String(value).trim() !== '') return String(value);
  }
  return '';
}

/** Human-readable risk label derived from real upstream fields only. */
export function outlookFeatureLabel(productId: string, props: any): string {
  if (productId === 'spc_convective') {
    const label = pick(props, ['LABEL', 'LABEL2']);
    const dn = pick(props, ['DN']);
    if (label) return label;
    return SPC_CATEGORY_LABELS[dn] || 'SPC Outlook';
  }
  if (productId === 'spc_fire') {
    const dn = pick(props, ['dn', 'DN']);
    return FIRE_CATEGORY_LABELS[dn] || 'SPC Fire Weather Outlook';
  }
  if (productId === 'wpc_ero') {
    const outlook = pick(props, ['OUTLOOK']);
    const dn = pick(props, ['dn', 'DN']);
    if (outlook) return outlook;
    return ERO_LABELS[dn] || 'Excessive Rainfall Outlook';
  }
  if (productId.startsWith('cpc_')) {
    const cat = pick(props, ['cat', 'CAT']) || 'CPC Outlook';
    const prob = pick(props, ['prob', 'PROB']);
    return prob ? `${cat} (${prob}%)` : cat;
  }
  const dm = pick(props, ['dm', 'DM']);
  return DROUGHT_LABELS[dm] || 'U.S. Drought Monitor';
}

/** Map fill/line color derived from real upstream fields only. */
export function outlookFeatureColors(productId: string, props: any): { fill: string; line: string } {
  if (productId === 'spc_convective') {
    const fill = pick(props, ['fill']) || SPC_CATEGORY_COLORS[pick(props, ['DN'])] || '#f59e0b';
    const line = pick(props, ['stroke']) || fill;
    return { fill, line };
  }
  if (productId === 'spc_fire') {
    const fill = FIRE_CATEGORY_COLORS[pick(props, ['dn', 'DN'])] || '#facc15';
    return { fill, line: '#7c2d12' };
  }
  if (productId === 'wpc_ero') {
    const fill = ERO_COLORS[pick(props, ['dn', 'DN'])] || '#facc15';
    return { fill, line: '#78350f' };
  }
  if (productId.startsWith('cpc_')) {
    const cat = pick(props, ['cat', 'CAT']).toLowerCase();
    const temperature = productId.includes('temp');
    if (cat === 'above') return { fill: temperature ? '#ef4444' : '#22c55e', line: '#7f1d1d' };
    if (cat === 'below') return { fill: temperature ? '#3b82f6' : '#a16207', line: '#1e3a8a' };
    return { fill: '#94a3b8', line: '#475569' };
  }
  const fill = DROUGHT_COLORS[pick(props, ['dm', 'DM'])] || '#fbbf24';
  return { fill, line: '#451a03' };
}