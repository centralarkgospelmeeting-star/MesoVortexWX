export const WORKSPACE_SCHEMA_VERSION = 2;

export type BoundaryLineStyle = 'solid' | 'dashed';

export type BoundaryPreset =
  | 'professional-dark'
  | 'professional-light'
  | 'satellite-contrast'
  | 'high-visibility'
  | 'custom';

export type WorkspaceLayerPrefs = {
  showRadarPills: boolean;
  showLightning: boolean;
  showMetars: boolean;
  showLSR: boolean;
  showWatches: boolean;
  showWarnings: boolean;
  showSatellite: boolean;
  showMping: boolean;
  showSpotterReports: boolean;

  // Phase 42M-A — Map boundary customization
  showCountryBorders: boolean;
  countryBorderColor: string;
  countryBorderWidth: number;
  countryBorderOpacity: number;
  countryBorderStyle: BoundaryLineStyle;
  showStateBorders: boolean;
  stateBorderColor: string;
  stateBorderWidth: number;
  stateBorderOpacity: number;
  stateBorderStyle: BoundaryLineStyle;
  showCountyBorders: boolean;
  countyBorderColor: string;
  countyBorderWidth: number;
  countyBorderOpacity: number;
  countyBorderStyle: BoundaryLineStyle;
  boundaryPreset: BoundaryPreset;
};

export type WorkspacePrefsV1 = {
  schemaVersion: 1 | 2;
  radarSite: string;
  product: string;
  tilt: string;
  palette: string;
  activeTab: string;
  fastScan: boolean;
  dualPane: boolean;
  layers: WorkspaceLayerPrefs;
  favorites?: string[];
  mapCenter?: { lat: number; lon: number; zoom: number };
};

export const DEFAULT_WORKSPACE_PREFS: WorkspacePrefsV1 = {
  schemaVersion: 2,
  radarSite: 'KLZK',
  product: 'ref',
  tilt: '0.5',
  palette: 'radarscope',
  activeTab: 'Radar',
  fastScan: true,
  dualPane: false,
  layers: {
    showRadarPills: true,
    showLightning: true,
    showMetars: false,
    showLSR: true,
    showWatches: true,
    showWarnings: true,
    showSatellite: false,
    showMping: false,
    showSpotterReports: false,

    // Phase 42M-A — Map boundary customization defaults
    showCountryBorders: true,
    countryBorderColor: '#FFFFFF',
    countryBorderWidth: 2.0,
    countryBorderOpacity: 1.0,
    countryBorderStyle: 'solid',
    showStateBorders: true,
    stateBorderColor: '#FFE1A8',
    stateBorderWidth: 1.5,
    stateBorderOpacity: 1.0,
    stateBorderStyle: 'solid',
    showCountyBorders: false,
    countyBorderColor: '#A9BED1',
    countyBorderWidth: 0.75,
    countyBorderOpacity: 0.6,
    countyBorderStyle: 'dashed',
    boundaryPreset: 'custom',
  },
  favorites: ['KLZK', 'KSRX', 'KNQA'],
  mapCenter: undefined,
};
