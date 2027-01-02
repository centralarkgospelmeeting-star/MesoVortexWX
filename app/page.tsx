'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Image from 'next/image';
import { RadarMap, BasemapType, ModeTab, CameraProperties } from '../components/RadarMap';
import { CrossSectionModal } from '../components/CrossSectionModal';
import { VerticalProfileModal } from '../components/VerticalProfileModal';
import { StormAnalysisPanel } from '../components/radar/StormAnalysisPanel';
import type { LiveCrossSectionResult } from '../lib/radar/cross-section-types';
import { VolumeScanInspector } from '../components/radar/VolumeScanInspector';
import { VolumetricRadar } from '../components/radar/VolumetricRadar';
import { Sounding3D } from '../components/sounding/Sounding3D';
import { Hodograph3D } from '../components/sounding/Hodograph3D';
import { SkewTCanvas } from '../components/sounding/SkewTCanvas';
import { WeatherWiseRadarCard } from '../components/WeatherWiseRadarCard';
import { MesoAIPanel } from '../components/MesoAIPanel';
import { ToolboxPanel, type ToolMode } from '../components/map-tools/ToolboxPanel';
import { WeatherWiseAlertsPanel } from '../components/WeatherWiseAlertsPanel';
import { BroadcastAlertGraphic } from '../components/BroadcastAlertGraphic';
import { BroadcastControls } from '../components/BroadcastControls';
import { ForecastWorkspace } from '../components/model/ForecastWorkspace';
import { TropicalWorkspace } from '../components/tropical/TropicalWorkspace';
import { AFDWorkspace } from '../components/AFDWorkspace';
import { MCDModal } from '../components/MCDModal';
import { SatelliteHistoryPanel } from '../components/satellite/SatelliteHistoryPanel';
import { AlertSettingsPanel } from '../components/AlertSettingsPanel';
import { RADAR_SITES, getRadarSiteById } from '../lib/radar-config';
import { StormXRay } from '../components/radar/StormXRay';
import { isDaytimeAt, sunTimes } from '../lib/solar';
import { getRadarCapability } from '../lib/radar/capability-matrix';
import { loadWorkspacePrefs, saveWorkspacePrefs } from '../lib/workspace/storage';
import { useFastAlerts } from '../lib/alerts/use-fast-alerts';
import { DATA_SOURCES, DATA_SOURCE_STATUS_LABEL, type DataSourceStatus } from '../lib/data-sources';
import {
  ALERT_CATEGORY_META,
  alertsToFeatureCollection,
  alertPriority,
  formatAlertTime,
  alertExpiryLabel,
  type AlertCategory,
  type WeatherAlert,
} from '../lib/alerts/model';
import { alertTypeForEvent, isEmergencyEvent } from '../lib/alerts/categories';
import type { RotationDetectionResult } from '../lib/radar/rotation-detection';
import { playEmergencyReminder } from '../lib/alerts/audio';
import { isPageVisible } from '../lib/perf/visibility';
import { AlertDetailsPanel, buildLocationContext } from '../components/AlertDetailsPanel';
import { alertFocusTarget, distanceMeters, pointInGeometry } from '../lib/map-tools/geo';
import { nearestRadarSite, haversineKm } from '../lib/radar-utils';
import { RADAR_RANGE_KM } from '../lib/radar-config';
import { decideAutoRadarSite } from '../lib/radar/auto-radar-policy';
import { isLevel2Product, level2EquivalentForProduct } from '../lib/radar/level2-product-map';
import { getCompositeSource, COMPOSITE_SOURCES } from '../lib/radar/composite-sources';
import { ProductInfoBanner } from '../components/ProductInfoBanner';
import { ReportDetailPopup, type ReportDetail } from '../components/reports/ReportDetailPopup';
import { AtmosphericAnalysisPanel } from '../components/sounding/AtmosphericAnalysisPanel';
import dynamic from 'next/dynamic';

const SoundingMapEntry = dynamic(() => import('../components/sounding/SoundingMapEntry').then(m => m.SoundingMapEntry), {
  ssr: false,
  loading: () => <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#050a12] text-slate-100">Loading soundings map…</div>,
});
import { analyzeSounding, type SoundingRequest } from '../lib/sounding/sharppy-types';
import { HsiPanel } from '../components/hsi/HsiPanel';
import { RadarWorkspace, type RadarOverlayKey } from '../components/RadarWorkspace';
import { LightningWorkspace } from '../components/LightningWorkspace';
import { HsiDashboard } from '../components/hsi/HsiDashboard';
import {
  DEFAULT_OVERLAY_PROFILES,
  DEFAULT_WORKSPACE_PANELS,
  normalizeOverlayProfiles,
  normalizeWorkspacePanels,
  OVERLAY_FIELDS,
  OVERLAY_MODE_FIELDS,
  OVERLAY_MODES,
  WORKSPACE_PANEL_FIELDS,
  type OverlayMode,
} from '../lib/overlay-profiles';
import { METARPanel, type SurfaceSource } from '../components/METARPanel';
import { SurfaceLayersPanel, type SurfaceLayerStatus } from '../components/surface/SurfaceLayersPanel';
import { loadFavoriteStations, saveFavoriteStations, favoriteKindFor, type FavoriteStation } from '../lib/surface/favorites';
import { declusterStationPlots, normalizeStationPlots, observationBbox } from '../lib/surface/station-model';
import { OBSERVATION_MASTER_LAYERS, SURFACE_LAYERS, type SurfaceLayerId, type StationPlot } from '../lib/surface/types';
import {
  DEFAULT_SATELLITE_SELECTION,
  SATELLITE_BIRDS,
  SATELLITE_BIRD_GROUPS,
  SATELLITE_PRODUCTS,
  getSectorsForBird,
  getSatelliteProductDef,
  normalizeSatelliteSelection,
  type SatelliteSelection,
} from '../lib/satellite';
import { MODEL_CATALOG, getModelById } from '../lib/model-registry';
import { parsePal, type PalTable } from '../lib/pal';
import { paletteQueryFor, type PaletteFamily, type TransferredStop } from '../lib/radar/palette-transfer';

/** Phase 24B: an imported color table, remembered per moment family. */
type CustomPalette = { id: string; name: string; family: PaletteFamily; stops: TransferredStop[] };

const CUSTOM_PALETTE_KEY = 'mesovortex_custom_palettes_v1';

/** Read imported palettes from local storage; never throws, never invents data. */
function loadCustomPalettes(): CustomPalette[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(CUSTOM_PALETTE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((entry: any) => entry && typeof entry.id === 'string' && Array.isArray(entry.stops) && entry.stops.length)
      .map((entry: any) => ({ id: String(entry.id), name: String(entry.name || entry.id), family: entry.family, stops: entry.stops }));
  } catch {
    return [];
  }
}

function saveCustomPalettes(entries: CustomPalette[]): void {
  if (typeof window === 'undefined') return;
  try { window.localStorage.setItem(CUSTOM_PALETTE_KEY, JSON.stringify(entries.slice(-12))); } catch { /* storage is optional */ }
}

/** The moment family a product is rendered for — mirrors the palette families. */
function paletteFamilyForProduct(product: string): PaletteFamily {
  if (['super_res_vel', 'vel', 'srvel', 'norm_vel'].includes(product)) return 'velocity';
  if (['phi', 'cc', 'min_cc', 'zdr', 'kdp', 'sw'].includes(product)) return 'polarimetric';
  return 'reflectivity';
}

/**
 * Phase 25A — equivalent-product palette groups. Base and super-resolution
 * renderings of the same moment must share one assignment so switching
 * ref ↔ super_res_ref (or vel ↔ super_res_vel) cannot silently change the
 * table. Polarimetric moments stay per-product (CC ≠ ZDR ≠ KDP choices).
 */
const PALETTE_EQUIVALENT_GROUPS: Record<string, string[]> = {
  reflectivity: ['ref', 'super_res_ref'],
  velocity: ['vel', 'super_res_vel', 'srvel', 'norm_vel'],
};
function paletteEquivalentsForProduct(product: string): string[] {
  for (const group of Object.values(PALETTE_EQUIVALENT_GROUPS)) {
    if (group.includes(product)) return group;
  }
  return [product];
}
import { DEFAULT_ALERT_SETTINGS, loadAlertSettings, saveAlertSettings, applyAlertSettingsToAlert, type AlertSettings } from '../lib/alerts/settings';
import { PANEL_Z } from '../lib/ui/panel-layers';
import type { ExpertPaneId } from '../lib/ui/pane-modes';
import { EXPERT_PANE_IDS, EXPERT_PANE_LABELS } from '../lib/ui/pane-modes';
import { OUTLOOK_PRODUCTS, DEFAULT_OUTLOOK_PRODUCT, getOutlookProduct, normalizeOutlookDay, type OutlookProductId } from '../lib/outlooks';

type RadarProduct =
  | 'ref'
  | 'max_ref'
  | 'ref_x'
  | 'vel'
  | 'srvel'
  | 'norm_vel'
  | 'sw'
  | 'cc'
  | 'min_cc'
  | 'zdr'
  | 'kdp'
  | 'tops'
  | 'vil'
  | 'hhc'
  | 'qpe'
  | 'volume_scan'
  | 'comp_ref'
  | 'azshear'
  | 'rotation_tracks'
  | 'mesh'
  | 'hail_detection'
  | 'vil_density'
  | 'precip_rate'
  | 'rain_mix_snow'
  | 'gate_to_gate_shear'
  | 'cross_section'
  | 'storm_analysis'
  | 'tilt_selection'
  | 'super_res_ref'
  | 'super_res_vel'
  | 'phi'
  | 'qpe_3h';

/**
 * Composite products come from national mosaics and must never be written to
 * the single-site Radar workspace. Keeping the domain split explicit is what
 * makes per-workspace product state possible.
 */
const COMPOSITE_PRODUCT_KEYS = new Set<string>([
  'comp_ref',
  'azshear',
  'rotation_tracks',
  'mesh',
  'hail_detection',
  'tops',
  'vil',
  'vil_density',
  'qpe',
  'qpe_3h',
  'precip_rate',
  'rain_mix_snow',
]);

function isCompositeProduct(value: string | null | undefined): boolean {
  return Boolean(value && COMPOSITE_PRODUCT_KEYS.has(value));
}

/**
 * Keep the selected field only when it is actually renderable for the model.
 * Otherwise prefer the first verified field so a model switch does not strand
 * users on a DATA UNAVAILABLE parameter when a verified one exists.
 */
function modelFieldForSelection(modelId: string, currentField: string): string {
  const model = getModelById(modelId);
  if (!model) return currentField;
  const current = model.fields.find((f) => f.id === currentField);
  if (current?.status === 'READY_NOW') return currentField;
  return model.fields.find((f) => f.status === 'READY_NOW')?.id || currentField;
}

/** Outlook day label. Outlook products may expose Days 1-3, 1-5, 1-8, or none. */
type SpcDay = string;
type PaneMode = 'Radar' | '3D Radar' | 'Satellite' | 'Composite' | 'Models' | 'Lightning' | 'Outlooks';

type FrameMetadata = {
  provider?: string;
  product?: string;
  capabilityId?: string;
  tilt?: string;
  network?: string;
  station?: string;
  scanTime?: string | null;
  scanTimeAvailable?: boolean;
  playbackSupport?: string;
  archiveSupport?: string;
  verificationLevel?: string;
  loopAvailable?: boolean;
};

const BASEMAP_STORAGE_KEY = 'mesovortex_basemap_preference';
const PROJECTION_STORAGE_KEY = 'mesovortex_projection_mode';
const PREFS_STORAGE_KEY = 'mesovortex_preferences_v1';
/**
 * Phase 34 national-presence migration: cameras used to default off, and the
 * saved preference blob persisted that `false` for every existing user. This
 * marker enables the camera layer exactly once on upgrade. After that the
 * operator's own on/off choice is persisted and respected.
 */
const CAMERA_DEFAULT_MIGRATION_KEY = 'mesovortex_cameras_default_on_v1';
/** Phase 18E: expert pane layout is its own key so the pref blob stops growing. */
const EXPERT_PANES_KEY = 'mesovortex_expert_panes_v1';

export type ExpertPaneState = {
  id: ExpertPaneId;
  mode: PaneMode;
  product: RadarProduct;
  tilt: string;
  radarSite: string;
  satelliteSelection: SatelliteSelection;
  modelId: string;
  modelField: string;
  radarOpacity: number;
  /** Phase 21: an Outlooks pane picks its own outlook product and day. */
  outlookProduct?: string;
  spcDay?: string;
  /** Phase 30B: per-pane meteorological layering (overrides the globals). */
  satelliteOverlay?: boolean;
  modelOverlay?: boolean;
};

function loadExpertPanes(): ExpertPaneState[] {
  const fallback: ExpertPaneState[] = [
    // Phase 21 defaults are the four workflows an operator actually pairs:
    // velocity + reflectivity, radar + satellite, radar + CAPE, radar + lightning.
    { id: 'left', mode: 'Radar', product: 'ref', tilt: '0.5', radarSite: 'KLZK', satelliteSelection: DEFAULT_SATELLITE_SELECTION, modelId: 'gdps-geml', modelField: 'temp', radarOpacity: 0.88, outlookProduct: DEFAULT_OUTLOOK_PRODUCT, spcDay: 'Day 1' },
    { id: 'right', mode: 'Radar', product: 'vel', tilt: '0.5', radarSite: 'KLZK', satelliteSelection: DEFAULT_SATELLITE_SELECTION, modelId: 'gdps-geml', modelField: 'temp', radarOpacity: 0.88, outlookProduct: DEFAULT_OUTLOOK_PRODUCT, spcDay: 'Day 1' },
    { id: 'third', mode: 'Satellite', product: 'ref', tilt: '0.5', radarSite: 'KLZK', satelliteSelection: DEFAULT_SATELLITE_SELECTION, modelId: 'gdps-geml', modelField: 'temp', radarOpacity: 0.88, outlookProduct: DEFAULT_OUTLOOK_PRODUCT, spcDay: 'Day 1' },
    { id: 'fourth', mode: 'Lightning', product: 'ref', tilt: '0.5', radarSite: 'KLZK', satelliteSelection: DEFAULT_SATELLITE_SELECTION, modelId: 'gdps-geml', modelField: 'temp', radarOpacity: 0.88, outlookProduct: DEFAULT_OUTLOOK_PRODUCT, spcDay: 'Day 1' },
  ];
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(EXPERT_PANES_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return fallback;
    const valid = parsed.filter((pane: any) => pane && EXPERT_PANE_IDS.includes(pane.id));
    if (!valid.length) return fallback;
    return fallback.map((fallbackPane) => {
      const stored = valid.find((pane: any) => pane.id === fallbackPane.id);
      return stored ? { ...fallbackPane, ...stored } : fallbackPane;
    });
  } catch {
    return fallback;
  }
}
const HSI_STORAGE_KEY = 'mesovortex_hsi_visible';
const OVERLAY_STORAGE_KEY = 'mesovortex_overlay_profiles_v1';
const WORKSPACE_STORAGE_KEY = 'mesovortex_workspace_panels_v1';
const DRAWINGS_STORAGE_KEY = 'mesovortex_tool_drawings_v1';
const FORCASTER_WORKSPACE_KEY = 'mesovortex_forecaster_workspace_v1';
const DEFAULT_MESONET_NETWORK = 'ISUSM';
const DEFAULT_AWOS_NETWORK = 'IA_ASOS';
const PANE_MODES: PaneMode[] = ['Radar', '3D Radar', 'Satellite', 'Composite', 'Models', 'Lightning', 'Outlooks'];

/**
 * Phase 21C — the menu answers "where do I go for X?" in one look.
 *
 * Audited entries (docs/phase21c-hamburger-menu-audit.md):
 *   REMOVED "View status"      — an 8-line stub of values already shown in the
 *                               header, the pane badges and the Radar Workspace.
 *   MERGED  "METAR observations" + "ASOS stations" into one entry — they render
 *                               the same panel from the same feed family with a
 *                               segmented toggle, so two entries were two doors
 *                               into one room.
 *   MOVED   "GLM lightning"     — removed here; the Lightning Workspace owns GLM
 *                               and is reached from the button directly below.
 *   REMOVED "Advanced / Tools / Analysis" as a group name — XSEC is a tool, and
 *                               tools now live with the other explicit tools.
 */
const MENU_GROUPS: Array<{ label: string; items: Array<{ id: string; label: string }> }> = [
  {
    label: 'Weather',
    items: [
      { id: 'Radar', label: 'Radar' },
      { id: 'Lightning', label: 'Lightning' },
      { id: 'Satellite', label: 'Satellite data' },
      { id: 'Models', label: 'Model data' },
      { id: 'Tropics', label: 'Tropical cyclones' },
      { id: 'Outlooks', label: 'Outlooks & SPC' },
      { id: 'Discussions', label: 'SPC discussions' },
      { id: 'AFD', label: 'Area Forecast Discussion' },
    ],
  },
  {
    label: 'Observations',
    items: [
      { id: 'Surface', label: 'Surface observations' },
      { id: 'METAR', label: 'METAR / ASOS stations' },
    ],
  },
  {
    label: 'Alerts & reports',
    items: [
      { id: 'Alerts', label: 'Alerts' },
      { id: 'Spotters', label: 'Spotter network' },
      { id: 'Reports', label: 'Storm reports' },
    ],
  },
  {
    label: 'Tools & settings',
    items: [
      { id: 'XSEC', label: 'XSEC cross-section' },
      { id: 'Settings', label: 'Settings' },
    ],
  },
  {
    label: 'Soundings',
    items: [
      { id: 'SOUNDING_HRRR', label: 'HRRR Pinpoint Sounding' },
      { id: 'SOUNDING_RAOB', label: 'Observed Soundings (RAOB)' },
      { id: 'SOUNDING_MAP', label: 'Observed Soundings Map' },
    ],
  },
];

/**
 * Phase 21 — settings are organised by the weather workflow an operator is
 * working, not by which subsystem happens to own the state. Every control that
 * existed before still exists; the audit that moved them is in
 * docs/phase21-settings-reorganization-report.md.
 */
const SETTINGS_SECTIONS: Array<{ id: string; label: string }> = [
  { id: 'severe', label: 'Severe Weather' },
  { id: 'flooding', label: 'Flooding' },
  { id: 'winter', label: 'Winter' },
  { id: 'tropical', label: 'Tropical' },
  { id: 'display', label: 'Display & Map' },
  { id: 'alerts', label: 'Alerts' },
  { id: 'workspaces', label: 'Workspaces & Tools' },
];

/**
 * Phase 21: a stored section id from the old "Layers / Observations / Units /
 * Palettes / Map / Tools" layout is remapped instead of being dropped, so an
 * operator's remembered section still resolves.
 */
const SETTINGS_SECTION_ALIASES: Record<string, string> = {
  layers: 'severe',
  observations: 'flooding',
  overlays: 'workspaces',
  units: 'display',
  palettes: 'display',
  map: 'display',
  tools: 'workspaces',
  radar: 'severe',
};

/** Friendly panel titles; never show a raw state key in the header. */
const PANEL_LABELS: Record<string, string> = {
  Surface: 'Surface observations',
  METAR: 'METAR observations',
  ASOS: 'ASOS stations',
  Alerts: 'Alerts',
  Spotters: 'Spotter network',
  Reports: 'Storm reports',
  Models: 'Model data',
  Satellite: 'Satellite data',
  Tropics: 'Tropical cyclones',
  Discussions: 'SPC discussions',
  AFD: 'Area Forecast Discussion',
  Lightning: 'GLM lightning',
  Settings: 'Settings',
};

type UserPrefs = {
  projectionMode: 'mercator' | 'globe';
  mapPitch: number;
  showRangeRings: boolean;
  radarOpacity: number;
  smoothing: boolean;
  playbackSpeed: 0.5 | 1 | 2;
  playbackDirection: 'forward' | 'backward';
  loopPauseMs: number;
  favorites: string[];
  product: RadarProduct;
  compositeProduct: RadarProduct;
  tilt: string;
  radarSite: string;
  /** Phase 18A: follow the nearest radar automatically while the map moves. */
  autoRadar: boolean;
  /** Phase 24B: when true the addressed radar never follows the map camera. */
  radarLocked: boolean;
  /** Phase 29C: basemap day/night mode. 'night' (default) = dark basemap,
   *  'day' = light basemap, 'adaptive' = follow sunrise/sunset at map center. */
  themeMode: 'night' | 'day' | 'adaptive';
  /** Phase 18D: reflectivity dBZ clutter floor. 0 disables the filter. */
  clutterFloorDbz: number;
  /** Phase 21: tile cross-fade preference. */
  radarFade: boolean;
  colorTable: string;
  showRadarPills: boolean;
  showLightning: boolean;
  showLSR: boolean;
  showWatches: boolean;
  showWarnings: boolean;
  /** Phase 30 DOT camera pilot. On by default so cameras are visible at national zoom. */
  showCameras: boolean;
  showMCD: boolean;
  showSpotters: boolean;
  showSpotterReports: boolean;
  showMetars: boolean;
  surfaceLayers: Record<SurfaceLayerId, boolean>;
  showStormTracks: boolean;
  showCounties: boolean;
  showTornadoAnalysis: boolean;
  showHurricanes: boolean;
  alertsOpen: boolean;
  alertSidebarState: 'open' | 'closed';
  // Version 1.1: workstation memory.
  workspaceTab: string;
  openPanel: string | null;
  broadcastMode: boolean;
  presenterMode: boolean;
  observationMode: boolean;
  observationSubMode: 'observation' | 'surface-analysis' | 'station-inspection';
  modelId: string;
  modelRun: string;
  modelForecastHour: number;
  modelField: string;
  /** Phase 42M-A — Map boundary customization preferences. */
  boundaryPrefs: {
    showCountryBorders: boolean;
    countryBorderColor: string;
    countryBorderWidth: number;
    countryBorderOpacity: number;
    countryBorderStyle: 'solid' | 'dashed';
    showStateBorders: boolean;
    stateBorderColor: string;
    stateBorderWidth: number;
    stateBorderOpacity: number;
    stateBorderStyle: 'solid' | 'dashed';
    showCountyBorders: boolean;
    countyBorderColor: string;
    countyBorderWidth: number;
    countyBorderOpacity: number;
    countyBorderStyle: 'solid' | 'dashed';
    boundaryPreset: 'professional-dark' | 'professional-light' | 'satellite-contrast' | 'high-visibility' | 'custom';
  };
};

type BoundaryPreset = 'professional-dark' | 'professional-light' | 'satellite-contrast' | 'high-visibility' | 'custom';

type BoundaryPresetConfig = {
  showCountryBorders: boolean;
  countryBorderColor: string;
  countryBorderWidth: number;
  countryBorderOpacity: number;
  countryBorderStyle: 'solid' | 'dashed';
  showStateBorders: boolean;
  stateBorderColor: string;
  stateBorderWidth: number;
  stateBorderOpacity: number;
  stateBorderStyle: 'solid' | 'dashed';
  showCountyBorders: boolean;
  countyBorderColor: string;
  countyBorderWidth: number;
  countyBorderOpacity: number;
  countyBorderStyle: 'solid' | 'dashed';
  boundaryPreset: BoundaryPreset;
};

const DEFAULT_PREFS: UserPrefs = {
  projectionMode: 'globe',
  mapPitch: 60,
  showRangeRings: false,
  radarOpacity: 0.88,
  smoothing: false,
  playbackSpeed: 1,
  playbackDirection: 'forward',
  loopPauseMs: 500,
  // Phase 18A: Level II is the super-resolution feed, so super-resolution
  // products are the preferred defaults and legacy base products are not
  // prioritized in the favorites strip.
  favorites: ['super_res_ref', 'super_res_vel', 'srvel', 'cc'],
  product: 'super_res_ref',
  compositeProduct: 'comp_ref',
  tilt: '0.5',
  radarSite: 'KLZK',
  autoRadar: false,
  // Phase 18D: the clutter filter is off by default so nothing is hidden
  // until the operator asks for it.
  clutterFloorDbz: 0,
  radarFade: true,
  colorTable: 'nws',
  showRadarPills: true,
  showLightning: true,
  showLSR: false,
  showWatches: true,
  showWarnings: true,
  showCameras: true,
  showMCD: true,
  showSpotters: true,
  showSpotterReports: true,
  showMetars: true,
  surfaceLayers: { observations: true, metar: true, aviation: false, mesonet: false, pws: false, buoy: false, marine: false },
  showStormTracks: true,
  showCounties: true,
  showTornadoAnalysis: true,
  showHurricanes: true,
  alertsOpen: false,
  alertSidebarState: 'closed',
  workspaceTab: 'Radar',
  openPanel: null,
  broadcastMode: false,
  presenterMode: false,
  // Phase 24B: the radar lock is off by default.
  radarLocked: false,
  themeMode: 'night',
  observationMode: false,
  observationSubMode: 'observation',
  modelId: 'gdps-geml',
  modelRun: 'latest',
  modelForecastHour: 0,
  modelField: 'temp',
  // Phase 42M-A — Map boundary customization defaults
  boundaryPrefs: {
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
};

function loadUserPrefs(): UserPrefs {
  if (typeof window === 'undefined') return DEFAULT_PREFS;
  try {
    const raw = localStorage.getItem(PREFS_STORAGE_KEY);
    if (!raw) return DEFAULT_PREFS;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return DEFAULT_PREFS;
    const p = parsed as Partial<UserPrefs>;
    let migrationPending = false;
    try { migrationPending = !localStorage.getItem(CAMERA_DEFAULT_MIGRATION_KEY); } catch { migrationPending = false; }
    const speed = p.playbackSpeed === 0.5 || p.playbackSpeed === 1 || p.playbackSpeed === 2 ? p.playbackSpeed : DEFAULT_PREFS.playbackSpeed;
    const dir = p.playbackDirection === 'backward' ? 'backward' : 'forward';
    const loopPauseMs = Number.isFinite(p.loopPauseMs) ? Math.max(0, Math.min(5000, Number(p.loopPauseMs))) : DEFAULT_PREFS.loopPauseMs;
    const proj = p.projectionMode === 'mercator' || p.projectionMode === 'globe' ? p.projectionMode : DEFAULT_PREFS.projectionMode;
    const mapPitch = typeof p.mapPitch === 'number' && Number.isFinite(p.mapPitch) ? p.mapPitch : DEFAULT_PREFS.mapPitch;
    return {
      ...DEFAULT_PREFS,
      ...p,
      projectionMode: proj,
      mapPitch,
      showRangeRings: typeof p.showRangeRings === 'boolean' ? p.showRangeRings : DEFAULT_PREFS.showRangeRings,
      radarOpacity: Number.isFinite(p.radarOpacity) ? Math.max(0.2, Math.min(1, Number(p.radarOpacity))) : DEFAULT_PREFS.radarOpacity,
      smoothing: typeof p.smoothing === 'boolean' ? p.smoothing : DEFAULT_PREFS.smoothing,
      playbackSpeed: speed,
      playbackDirection: dir,
      loopPauseMs,
      favorites: Array.isArray(p.favorites) ? p.favorites.filter((x): x is string => typeof x === 'string') : DEFAULT_PREFS.favorites,
      product: typeof p.product === 'string' && !isCompositeProduct(p.product) ? (p.product as RadarProduct) : DEFAULT_PREFS.product,
      compositeProduct: typeof p.compositeProduct === 'string' && isCompositeProduct(p.compositeProduct) ? (p.compositeProduct as RadarProduct) : DEFAULT_PREFS.compositeProduct,
      tilt: typeof p.tilt === 'string' && /^\d+(?:\.\d+)?$/.test(p.tilt) ? p.tilt : DEFAULT_PREFS.tilt,
      radarSite: typeof p.radarSite === 'string' ? p.radarSite : DEFAULT_PREFS.radarSite,
      autoRadar: typeof p.autoRadar === 'boolean' ? p.autoRadar : DEFAULT_PREFS.autoRadar,
      radarLocked: typeof p.radarLocked === 'boolean' ? p.radarLocked : false,
      themeMode: (p.themeMode === 'day' || p.themeMode === 'adaptive' ? p.themeMode : 'night') as UserPrefs['themeMode'],
      showCameras: migrationPending ? true : (typeof p.showCameras === 'boolean' ? p.showCameras : DEFAULT_PREFS.showCameras),
      clutterFloorDbz: typeof p.clutterFloorDbz === 'number' && Number.isFinite(p.clutterFloorDbz)
        ? Math.max(0, Math.min(45, Math.round(p.clutterFloorDbz)))
        : DEFAULT_PREFS.clutterFloorDbz,
      radarFade: typeof p.radarFade === 'boolean' ? p.radarFade : DEFAULT_PREFS.radarFade,
      colorTable: typeof p.colorTable === 'string' ? p.colorTable : DEFAULT_PREFS.colorTable,
      alertsOpen: typeof p.alertsOpen === 'boolean' ? p.alertsOpen : DEFAULT_PREFS.alertsOpen,
      alertSidebarState: p.alertSidebarState === 'open' ? 'open' : 'closed',
      workspaceTab: typeof p.workspaceTab === 'string' ? p.workspaceTab : DEFAULT_PREFS.workspaceTab,
      openPanel: typeof p.openPanel === 'string' ? p.openPanel : null,
      broadcastMode: typeof p.broadcastMode === 'boolean' ? p.broadcastMode : DEFAULT_PREFS.broadcastMode,
      presenterMode: typeof p.presenterMode === 'boolean' ? p.presenterMode : DEFAULT_PREFS.presenterMode,
      observationMode: typeof p.observationMode === 'boolean' ? p.observationMode : DEFAULT_PREFS.observationMode,
      observationSubMode: ['observation','surface-analysis','station-inspection'].includes(String(p.observationSubMode)) ? (p.observationSubMode as UserPrefs['observationSubMode']) : DEFAULT_PREFS.observationSubMode,
      modelId: typeof p.modelId === 'string' ? p.modelId : DEFAULT_PREFS.modelId,
      modelRun: typeof p.modelRun === 'string' ? p.modelRun : DEFAULT_PREFS.modelRun,
      modelForecastHour: Number.isFinite(p.modelForecastHour) ? Number(p.modelForecastHour) : DEFAULT_PREFS.modelForecastHour,
      modelField: typeof p.modelField === 'string' ? p.modelField : DEFAULT_PREFS.modelField,
      showMetars: typeof p.showMetars === 'boolean' ? p.showMetars : DEFAULT_PREFS.showMetars,
      surfaceLayers: {
        ...DEFAULT_PREFS.surfaceLayers,
        ...(p.surfaceLayers && typeof p.surfaceLayers === 'object' ? p.surfaceLayers : {}),
        ...(p.surfaceLayers ? {} : { metar: typeof p.showMetars === 'boolean' ? p.showMetars : DEFAULT_PREFS.showMetars }),
      },
      boundaryPrefs: {
        ...DEFAULT_PREFS.boundaryPrefs,
        ...(p.boundaryPrefs && typeof p.boundaryPrefs === 'object' ? p.boundaryPrefs : {}),
      },
    } as UserPrefs;
  } catch {
    return DEFAULT_PREFS;
  }
}

export default function MesoVortexWorkstation() {
  const initialPrefs = useMemo(() => loadUserPrefs(), []);
  // Blank-white-screen regression fix: persisted prefs come from localStorage
  // on the client but the server renders defaults, so the first client render
  // differed from the server HTML (hydration mismatch -> whole-root client
  // re-render -> crash to a blank white page when anything else threw). Render
  // an identical shell until mounted, then render the workspace with prefs.
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => { setHydrated(true); }, []);
  // Complete the one-time camera-default migration after the first client
  // render. From now on the persisted showCameras value wins.
  useEffect(() => {
    try { localStorage.setItem(CAMERA_DEFAULT_MIGRATION_KEY, '1'); } catch {}
  }, []);
  const [toolDrawings, setToolDrawings] = useState<Array<{id:string;kind:'point'|'line'|'polygon'|'annotation';label?:string;points:Array<[number,number]>;color:string}>>(() => {
    if (typeof window === 'undefined') return [];
    try {
      const raw = window.localStorage.getItem(DRAWINGS_STORAGE_KEY);
      const parsed = raw ? JSON.parse(raw) : null;
      if (!Array.isArray(parsed)) return [];
      return parsed.filter((item: any) => (
        item
        && typeof item.id === 'string'
        && ['point', 'line', 'polygon', 'annotation'].includes(item.kind)
        && Array.isArray(item.points)
        && item.points.every((point: any) => Array.isArray(point) && point.length === 2 && Number.isFinite(point[0]) && Number.isFinite(point[1]))
        && typeof item.color === 'string'
      )).map((item: any) => ({
        id: item.id,
        kind: item.kind,
        label: typeof item.label === 'string' ? item.label : undefined,
        points: item.points.map((point: any) => [Number(point[0]), Number(point[1])] as [number, number]),
        color: item.color,
      }));
    } catch {
      return [];
    }
  });
  const [outlookOpacity, setOutlookOpacity] = useState(0.3);
  const [selectedMcd, setSelectedMcd] = useState<{ number: string; name: string; issueTime: string | null; url: string | null } | null>(null);
  const [tab, setTab] = useState<ModeTab>((["Radar","3D Radar","Satellite","Outlooks","Models","Composite"].includes(initialPrefs.workspaceTab) ? initialPrefs.workspaceTab : "Radar") as ModeTab);
  const [compositeSource, setCompositeSource] = useState<string>("iem_n0q");
  const [compositeOptionsExpanded, setCompositeOptionsExpanded] = useState<boolean>(false);
  useEffect(() => {
    if (!compositeOptionsExpanded) return;
    const close = (event: MouseEvent | KeyboardEvent) => {
      if (event instanceof KeyboardEvent) {
        if (event.key === 'Escape') setCompositeOptionsExpanded(false);
        return;
      }
      const target = event.target as HTMLElement | null;
      if (target && !target.closest('[data-composite-options]')) setCompositeOptionsExpanded(false);
    };
    window.addEventListener('click', close);
    window.addEventListener('keydown', close);
    return () => {
      window.removeEventListener('click', close);
      window.removeEventListener('keydown', close);
    };
  }, [compositeOptionsExpanded]);

  const [spcDay, setSpcDay] = useState<SpcDay>('Day 1');
  // Live-session fix: SPC hazard picker (categorical/tornado/wind/hail).
  // The endpoint has served real hazard GeoJSON since Phase 27; the UI
  // had no way to ask for it.
  const [spcHazard, setSpcHazard] = useState<'categorical' | 'tornado' | 'wind' | 'hail'>('categorical');
  const [outlookProduct, setOutlookProduct] = useState<OutlookProductId>(DEFAULT_OUTLOOK_PRODUCT);
  const [product, setProduct] = useState<RadarProduct>(initialPrefs.product);
  const [boundaryPrefs, setBoundaryPrefs] = useState(initialPrefs.boundaryPrefs);
  const [compositeProduct, setCompositeProduct] = useState<RadarProduct>(initialPrefs.compositeProduct);
  const [settingsSection, setSettingsSection] = useState<string>('severe');
  const [settingsSearch, setSettingsSearch] = useState('');
  const [settingsLastRestored, setSettingsLastRestored] = useState<string | null>(null);
  const [cameraModal, setCameraModal] = useState<CameraProperties | null>(null);
  const [cameraModalOpen, setCameraModalOpen] = useState<boolean>(false);
  const [spotterReportModal, setSpotterReportModal] = useState<{ lat: number; lon: number } | null>(null);
  const [spotterReportOpen, setSpotterReportOpen] = useState<boolean>(false);
  const [stormReportMeta, setStormReportMeta] = useState<any>(null);
  const [stormReportOpen, setStormReportOpen] = useState<boolean>(false);
  const onSelectWarningRef = useRef<((w: any, lat?: number, lon?: number) => void) | null>(null);
  useEffect(() => {
    try {
      const stored = window.localStorage.getItem('mesovortex_settings_section_v1');
      if (stored) {
        // Phase 21: map a pre-Phase-21 section id onto its workflow home.
        setSettingsSection(SETTINGS_SECTION_ALIASES[stored] ?? stored);
        // Phase 4H: verify last-section memory.
        const resolved = SETTINGS_SECTION_ALIASES[stored] ?? stored;
        const known = SETTINGS_SECTIONS.some((s) => s.id === resolved);
        setSettingsLastRestored(known ? resolved : null);
        if (!known) {
          // An id this build does not know must never leave the panel scrolled
          // to an anchor that does not exist.
          setSettingsSection('severe');
          window.localStorage.setItem('mesovortex_settings_section_v1', 'severe');
        }
      }
    } catch {}
  }, []);
  const [tilt, setTilt] = useState(initialPrefs.tilt);
  const [volumeInspectorOpen, setVolumeInspectorOpen] = useState(false);
  const [camera3DOpen, setCamera3DOpen] = useState(false);
  const [camera3DState, setCamera3DState] = useState<string>('AR');
  const [sounding3DOpen, setSounding3DOpen] = useState(false);

  /** Phase 36 P7: map a camera's state to a representative NEXRAD site for 3D. */
  const STATE_TO_SITE: Record<string, string> = {
    AR: 'KLZK', TX: 'KFWS', TN: 'KNQA', OK: 'KTLX', MO: 'KSGF',
    IA: 'KDMX', FL: 'KTBW', GA: 'KFFC', KY: 'KPAH',
  };
  const [hodograph3DOpen, setHodograph3DOpen] = useState(false);
  const [skewtOpen, setSkewtOpen] = useState(false);
  const [skewtData, setSkewtData] = useState<any>(null);
  const [skewtLoading, setSkewtLoading] = useState(false);
  const [soundingSource, setSoundingSource] = useState<'HRRR' | 'RAOB' | null>(null);
  const [openSoundingMap, setOpenSoundingMap] = useState(false);
  const skipContextMenuForOutsideClickRef = useRef(false);
  const [contextMenu, setContextMenu] = useState<{
    x: number;
    y: number;
    lat: number;
    lon: number;
    open: boolean;
    featureType: 'warning' | 'camera' | 'spotter' | 'storm-report' | 'empty';
    featureId: string | null;
    featureMeta: any;
    featureOptions: Array<{ featureType: 'warning' | 'camera' | 'spotter' | 'storm-report'; featureId: string | null; featureMeta: any }>;
  } | null>(null);
  const [hodographData, setHodographData] = useState<{ levels: any[]; source: string; validAt: string | null } | null>(null);
  const [forecastHour, setForecastHour] = useState(1);

  // Close context menu when clicking outside it, or on Escape.
  useEffect(() => {
    if (!contextMenu) return;
    const onPointerDown = (e: PointerEvent) => {
      // If the pointer goes down inside the context menu, don't close it.
      if ((e.target as HTMLElement)?.closest('[data-testid="map-context-menu"]')) return;
      // Swallow the map click paired with this outside pointer event so it
      // cannot immediately open a replacement menu at the dismissal point.
      // Ordinary left-click behavior is unchanged when no menu is open.
      skipContextMenuForOutsideClickRef.current = true;
      setContextMenu(null);
      window.setTimeout(() => { skipContextMenuForOutsideClickRef.current = false; }, 250);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setContextMenu(null);
    };
    document.addEventListener('pointerdown', onPointerDown, true);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [contextMenu]);

  // Phase 41D: Storm X-Ray interrogation workstation
  const [stormXRayOpen, setStormXRayOpen] = useState(false);
  const [selectedStorm, setSelectedStorm] = useState<{
    lat: number;
    lon: number;
    siteId: string;
    siteName: string;
    product: string;
    timestamp: string | null;
    rangeKm?: number | null;
    bearingDegrees?: number | null;
  } | null>(null);

  // Phase 39: Fetch HRRR model sounding and run SHARPpy analysis.
  // Returns the full SoundingResponse (parameters + skewt traces + hodograph).
  const fetchHRRRSounding = useCallback(async (lat: number, lon: number, run: string, hour: number) => {
    setSkewtLoading(true);
    setSkewtData(null);
    try {
      // Step 1: Get HRRR pressure-level sounding from Next.js API route
      const hrrrResp = await fetch(
        `/api/sounding/hrrr?lat=${encodeURIComponent(lat.toFixed(3))}&lon=${encodeURIComponent(lon.toFixed(3))}&run=${encodeURIComponent(run)}&hour=${hour}`,
        { cache: 'no-store', signal: AbortSignal.timeout(120_000) }
      );
      if (!hrrrResp.ok) throw new Error(`HRRR request failed (${hrrrResp.status})`);
      const hrrr = await hrrrResp.json();
      if (!hrrr.available || !hrrr.levels?.length) {
        throw new Error(hrrr.error || 'HRRR sounding unavailable');
      }

      // Step 2: Analyze via SHARPpy service for CAPE/CIN/LCL/LFC/EL/shear/SRH/etc.
      const request: SoundingRequest = {
        siteId: 'HRRR',
        siteName: `HRRR Model Grid (${lat.toFixed(2)}°N, ${Math.abs(lon).toFixed(2)}°W)`,
        lat,
        lon,
        elevationM: hrrr.elevationM,
        observedAt: hrrr.observedAt,
        source: 'HRRR',
        levels: hrrr.levels.map((l: any) => ({
          pressure: l.pressure,
          height: l.height,
          tempC: l.tempC,
          dwpc: l.dwpc,
          windDirDeg: l.windDirDeg,
          windSpdKt: l.windSpdKt,
        })),
      };
      const analysis = await analyzeSounding(request);
      setSkewtData(analysis);
    } catch (err: any) {
      setSkewtData({ available: false, error: err?.message || 'HRRR sounding failed' });
    } finally {
      setSkewtLoading(false);
    }
  }, [forecastHour]);

  // Phase 40B: Fetch raw HRRR levels for the 3D hodograph (no SHARPpy analysis needed).
  const fetchHRRRForHodograph = useCallback(async (lat: number, lon: number, run: string, hour: number) => {
    try {
      const hrrrResp = await fetch(
        `/api/sounding/hrrr?lat=${encodeURIComponent(lat.toFixed(3))}&lon=${encodeURIComponent(lon.toFixed(3))}&run=${encodeURIComponent(run)}&hour=${hour}`,
        { cache: 'no-store', signal: AbortSignal.timeout(120_000) }
      );
      if (!hrrrResp.ok) throw new Error(`HRRR request failed (${hrrrResp.status})`);
      const hrrr = await hrrrResp.json();
      if (!hrrr.available || !hrrr.levels?.length) {
        throw new Error(hrrr.error || 'HRRR sounding unavailable');
      }
      setHodographData({
        levels: hrrr.levels,
        source: 'HRRR',
        validAt: hrrr.observedAt ?? null,
      });
    } catch (err: any) {
      setHodographData({ levels: [], source: 'HRRR', validAt: null });
    }
  }, []);

  // Phase 42B: Fetch satellite animation frames from NOAA GOES archive.
  // Returns a list of frames with timestamps and tile URLs for animation.
  const fetchSatelliteFrames = useCallback(async (bird: SatelliteSelection['bird'], sector: SatelliteSelection['sector'], productId: SatelliteSelection['productId'], limit: number = 12) => {
    try {
      const resp = await fetch(
        `/api/satellite/history?bird=${encodeURIComponent(bird)}&product=${encodeURIComponent(productId)}&limit=${limit}`,
        { cache: 'no-store', signal: AbortSignal.timeout(30_000) }
      );
      if (!resp.ok) throw new Error(`Satellite history request failed (${resp.status})`);
      const data = await resp.json();
      if (!data.available) {
        setSatelliteFrames([]);
        setSatelliteMeta({ bird, sector, productId, loopAvailable: false, archiveAvailable: false });
        return;
      }
      const frames = (data.frames || []).map((f: any) => ({
        time: f.timestamp || '',
        url: f.url || '',
        label: f.timestamp ? new Date(f.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '',
      }));
      setSatelliteFrames(frames);
      setSatelliteMeta({
        bird,
        sector,
        productId,
        loopAvailable: data.loopAvailable || false,
        archiveAvailable: data.archiveAvailable || false,
      });
    } catch (err: any) {
      setSatelliteFrames([]);
      setSatelliteMeta({ bird, sector, productId, loopAvailable: false, archiveAvailable: false });
    }
  }, []);

  // Phase 42B: Satellite animation state
  const [satellitePlaybackIndex, setSatellitePlaybackIndex] = useState(0);
  const [satellitePlaybackActive, setSatellitePlaybackActive] = useState(false);
  const [satellitePlaybackSpeed, setSatellitePlaybackSpeed] = useState<0.5 | 1 | 2>(1);
  const [satelliteFrames, setSatelliteFrames] = useState<Array<{ time: string; url: string; label: string }>>([]);
  const [satelliteMeta, setSatelliteMeta] = useState<{ loopAvailable: boolean; archiveAvailable: boolean; bird: SatelliteSelection['bird']; sector: SatelliteSelection['sector']; productId: SatelliteSelection['productId'] } | null>(null);

  const satelliteTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [satelliteStartTime, setSatelliteStartTime] = useState<number>(0);

  useEffect(() => {
    if (!satellitePlaybackActive || satelliteFrames.length < 2) return;
    const frameMs = Math.max(200, Math.round(900 / satellitePlaybackSpeed));
    const timer = setInterval(() => {
      setSatellitePlaybackIndex((prev) => {
        const next = prev + 1;
        if (next >= satelliteFrames.length) return 0;
        return next;
      });
    }, frameMs);
    return () => clearInterval(timer);
  }, [satellitePlaybackActive, satelliteFrames.length, satellitePlaybackSpeed]);

  // Phase 40B: find the pressure level where temperature crosses 0°C
  // (freezing level) from the Skew-T trace data.
  function computeFreezingLevelPressure(
    pressure: number[] | undefined,
    temperature: number[] | undefined
  ): number | null {
    if (!pressure || !temperature) return null;
    for (let i = 1; i < pressure.length; i += 1) {
      const p0 = pressure[i - 1];
      const t0 = temperature[i - 1];
      const p1 = pressure[i];
      const t1 = temperature[i];
      if (p0 == null || t0 == null || p1 == null || t1 == null) continue;
      if (t0 >= 0 && t1 < 0) {
        const frac = t0 / (t0 - t1);
        return p0 + frac * (p1 - p0);
      }
    }
    return null;
  }

  const [rotationDetection, setRotationDetection] = useState<RotationDetectionResult | null>(null);
  // Rotation markers are scan-derived diagnostics; never leave them on the map
  // after the analysis workspace is closed or the product changes.
  useEffect(() => {
    if (product !== 'storm_analysis') setRotationDetection(null);
  }, [product]);
  const [radarSite, setRadarSite] = useState(initialPrefs.radarSite);
  const [autoRadar, setAutoRadar] = useState(initialPrefs.autoRadar);
  // Phase 24B: an explicit lock, so "stop moving my radar" is a control rather
  // than "turn auto-radar off and hope".
  const [radarLocked, setRadarLocked] = useState(initialPrefs.radarLocked);
  const [themeMode, setThemeMode] = useState<UserPrefs['themeMode']>(initialPrefs.themeMode);
  const [clutterFloorDbz, setClutterFloorDbz] = useState(initialPrefs.clutterFloorDbz);
  const clutterFloorRef = useRef(clutterFloorDbz);
  useEffect(() => { clutterFloorRef.current = clutterFloorDbz; }, [clutterFloorDbz]);
  // Refs keep the camera-callback handler stable without re-binding the map
  // every time the site or the setting changes.
  const autoRadarRef = useRef(autoRadar);
  // Phase 24B: when the operator locks the radar, following stops with it.
  const radarLockedRef = useRef(radarLocked);
  const lastAutoSwitchAtRef = useRef(0);
  const radarSiteRef = useRef(radarSite);
  useEffect(() => { autoRadarRef.current = autoRadar; }, [autoRadar]);
  useEffect(() => { radarLockedRef.current = radarLocked; }, [radarLocked]);
  useEffect(() => { radarSiteRef.current = radarSite; }, [radarSite]);

  // Phase 42J P3: proactively check product-site compatibility when the radar
  // site changes. Super-resolution products (super_res_ref / super_res_vel) are
  // not produced by every NEXRAD site (e.g. LZK). Rather than surfacing a
  // "PRODUCT UNAVAILABLE" error after a failed fetch, check availability first
  // and auto-fallback to base reflectivity when the current product is absent.
  useEffect(() => {
    const SUPER_RES_PRODUCTS = new Set(['super_res_ref', 'super_res_vel']);
    if (!radarSite || !SUPER_RES_PRODUCTS.has(product)) return;

    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(
          `/api/radar/availability?site=${encodeURIComponent(radarSite)}&product=${encodeURIComponent(product)}&tilt=${encodeURIComponent(tilt)}`,
          { cache: 'no-store' }
        );
        if (cancelled) return;
        const data = await res.json();
        if (data.available === false) {
          // Auto-fallback to base reflectivity; the tile-error banner already
          // offers a manual recovery button, but this prevents the error from
          // appearing at all on site change.
          setProduct('ref');
        }
      } catch {
        // Network failure — leave the product as-is; the tile-error banner
        // will surface the appropriate message if the fetch fails.
      }
    })();
    return () => { cancelled = true; };
  }, [radarSite, product, tilt]);
  const [maxRefWindow, setMaxRefWindow] = useState(10);
  const [isPlaying, setIsPlaying] = useState(false);
  const [playbackSpeed, setPlaybackSpeed] = useState<0.5 | 1 | 2>(initialPrefs.playbackSpeed);
  const [playbackDirection, setPlaybackDirection] = useState<'forward' | 'backward'>(initialPrefs.playbackDirection);
  const [loopPauseMs, setLoopPauseMs] = useState(initialPrefs.loopPauseMs);

  const [expertMode, setExpertMode] = useState(false);
  // Phase 29E meteorological layering (single-map): satellite + model overlays
  // on the radar. Expert top-nav toggle now enters THIS mode; split panes
  // remain via Forecaster Workspace / Quad.
  const [layeredMode, setLayeredMode] = useState(false);

  const [showModelOverlay, setShowModelOverlay] = useState(false);
  const [modelOverlayOpacityPct, setModelOverlayOpacityPct] = useState(45);
  const [inspectPoint, setInspectPoint] = useState<{ lat: number; lon: number; key: number } | null>(null);
  const [quadMode, setQuadMode] = useState(false);
  const [leftPane, setLeftPane] = useState<PaneMode>('Radar');
  const [rightPane, setRightPane] = useState<PaneMode>('Satellite');
  /**
   * Phase 18E expert pane independence.
   *
   * Each expert pane owns its product, tilt, radar site, satellite selection and
   * model layer. `renderPane`'s per-pane overrides pass these into RadarMap,
   * which is already per-instance, so changing one pane cannot affect another.
   * Kept in one storage key rather than the shared preference blob.
   */
  const [expertPanes, setExpertPanes] = useState<ExpertPaneState[]>(() => loadExpertPanes());
  /** Which pane the radar control bar is addressing. */
  const [activeExpertPane, setActiveExpertPane] = useState<ExpertPaneId>('left');  const [satelliteSelection, setSatelliteSelection] = useState<SatelliteSelection>(DEFAULT_SATELLITE_SELECTION);
  const [modelId, setModelId] = useState<string>(initialPrefs.modelId);
  const [modelField, setModelField] = useState<string>(initialPrefs.modelField);
  const [modelRun, setModelRun] = useState<string>(initialPrefs.modelRun);
  const [modelForecastHour, setModelForecastHour] = useState<number>(initialPrefs.modelForecastHour);
  const [modelSearch, setModelSearch] = useState('');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [openPanel, setOpenPanel] = useState<string | null>(initialPrefs.openPanel);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<Array<{label:string;type:string;lat?:number;lon?:number;siteId?:string}>>([]);
  const [searchBusy, setSearchBusy] = useState(false);
  /** Phase 18E: update one expert pane without touching the others. */
  const updateExpertPane = useCallback((id: ExpertPaneId, patch: Partial<ExpertPaneState>) => {
    setExpertPanes((prev) => prev.map((pane) => (pane.id === id ? { ...pane, ...patch } : pane)));
  }, []);
  const expertPaneById = useCallback(
    (id: ExpertPaneId) => expertPanes.find((pane) => pane.id === id) ?? expertPanes[0],
    [expertPanes],
  );
  const [focusTarget, setFocusTarget] = useState<{lat:number;lon:number;zoom:number;ts:number} | null>(null);
  const [bottomBarOpen, setBottomBarOpen] = useState(true);
  const PANEL_STATE_KEY = 'mesovortex_panel_state_v1';
  useEffect(() => {
    try {
      const raw = localStorage.getItem(PANEL_STATE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          if (typeof parsed.openPanel === 'string' || parsed.openPanel === null) setOpenPanel(parsed.openPanel);
          if (typeof parsed.bottomBarOpen === 'boolean') setBottomBarOpen(parsed.bottomBarOpen);
        }
      }
    } catch {}
  }, []);

  // Phase 33 P0: Global unhandled-rejection handler so ERR_FAILED (-2) and other
  // network failures from fetch() do not crash the renderer or leave the app in
  // a silent broken state. Logs to console and surfaces a non-fatal banner via
  // the existing error boundary path only when the error is truly unhandled.
  useEffect(() => {
    const onUnhandledRejection = (event: PromiseRejectionEvent) => {
      const reason = event.reason;
      const msg = reason?.message || String(reason || 'unknown rejection');
      // Net::ERR_FAILED (-2) and similar network errors are expected in a
      // desktop app when the local server is briefly unavailable; log and let
      // the caller's own catch handle it where possible.
      console.error('[unhandledRejection]', msg, reason?.stack || '');
      if (typeof msg === 'string' && /ERR_FAILED|net::ERR|Failed to fetch|TypeError: Failed to fetch/i.test(msg)) {
        event.preventDefault();
      }
    };
    const onError = (event: ErrorEvent) => {
      console.error('[uncaughtError]', event.message, event.filename, event.lineno);
      if (/ERR_FAILED|net::ERR|Failed to fetch/i.test(event.message)) {
        event.preventDefault();
      }
    };
    if (typeof window !== 'undefined') {
      window.addEventListener('unhandledrejection', onUnhandledRejection);
      window.addEventListener('error', onError);
      return () => {
        window.removeEventListener('unhandledrejection', onUnhandledRejection);
        window.removeEventListener('error', onError);
      };
    }
  }, []);
  useEffect(() => {
    try { localStorage.setItem(PANEL_STATE_KEY, JSON.stringify({ openPanel, bottomBarOpen })); } catch {}
  }, [openPanel, bottomBarOpen]);
  /**
   * Phase 21: quad panes declare the same per-pane fields as expert panes.
   * Before this, tilt, radar site and opacity were declared-but-dead (the
   * panes silently fell back to the workstation globals) and the model fields
   * they carried were never wired, so changing one pane's model changed every
   * pane's. See docs/phase18e-expert-mode-report.md.
   */
  const [quadPanes, setQuadPanes] = useState<Array<{
    mode: PaneMode;
    product: RadarProduct;
    satelliteSelection: SatelliteSelection;
    modelId: string;
    modelField: string;
    tilt: string;
    radarSite: string;
    radarOpacity: number;
    outlookProduct: string;
    spcDay: string;
  }>>([
    { mode: 'Radar', product: 'ref', satelliteSelection: DEFAULT_SATELLITE_SELECTION, modelId: 'gdps-geml', modelField: 'temp', tilt: '0.5', radarSite: 'KLZK', radarOpacity: 0.88, outlookProduct: DEFAULT_OUTLOOK_PRODUCT, spcDay: 'Day 1' },
    { mode: 'Radar', product: 'vel', satelliteSelection: DEFAULT_SATELLITE_SELECTION, modelId: 'gdps-geml', modelField: 'temp', tilt: '0.5', radarSite: 'KLZK', radarOpacity: 0.88, outlookProduct: DEFAULT_OUTLOOK_PRODUCT, spcDay: 'Day 1' },
    { mode: 'Radar', product: 'cc', satelliteSelection: DEFAULT_SATELLITE_SELECTION, modelId: 'gdps-geml', modelField: 'temp', tilt: '0.5', radarSite: 'KLZK', radarOpacity: 0.88, outlookProduct: DEFAULT_OUTLOOK_PRODUCT, spcDay: 'Day 1' },
    { mode: 'Satellite', product: 'ref', satelliteSelection: DEFAULT_SATELLITE_SELECTION, modelId: 'gdps-geml', modelField: 'temp', tilt: '0.5', radarSite: 'KLZK', radarOpacity: 0.88, outlookProduct: DEFAULT_OUTLOOK_PRODUCT, spcDay: 'Day 1' },
  ]);
  const [playbackFrames, setPlaybackFrames] = useState<Array<{ time: string; tileUrl: string; label: string }>>([]);
  const [playbackMeta, setPlaybackMeta] = useState<FrameMetadata | null>(null);
  const [playbackIndex, setPlaybackIndex] = useState(0);
  // The frames API is authoritative: one live frame is not a loop, regardless
  // of how many times the UI might replay the same tile.
  const timelineLoopAvailable = Boolean(playbackMeta?.loopAvailable) && playbackFrames.length > 1;

  const [basemap, setBasemap] = useState<BasemapType>('satellite-streets');
  const [basemapStatus, setBasemapStatus] = useState('Satellite Streets (Default)');

  const [gateFilter, setGateFilter] = useState(5);
  const [radarOpacity, setRadarOpacity] = useState(initialPrefs.radarOpacity);
  const [smoothing, setSmoothing] = useState(initialPrefs.smoothing);
  // Phase 21: unified radar workspace and the tile-fade preference it owns.
  const [radarWorkspaceOpen, setRadarWorkspaceOpen] = useState(false);
  const [lightningWorkspaceOpen, setLightningWorkspaceOpen] = useState(false);
  /** Which Radar Workspace section to reveal when it is opened from Settings. */
  const [radarWorkspaceSection, setRadarWorkspaceSection] = useState<string | null>(null);
  const [radarFade, setRadarFade] = useState(initialPrefs.radarFade);
  const [colorTable, setColorTable] = useState(initialPrefs.colorTable);
  const [velocityUnit, setVelocityUnit] = useState<'mph' | 'knots' | 'kmh'>('mph');
  const [warningPopup, setWarningPopup] = useState(true);
  /** Phase 24B: true while the next map click re-points the sounding. */
  const [soundingPickArmed, setSoundingPickArmed] = useState(false);
  const [importedPal, setImportedPal] = useState<PalTable | null>(null);
  const [importedPalStatus, setImportedPalStatus] = useState<string>('');
  /**
   * Phase 24B: imported color tables are first-class.
   *
   * Each entry remembers the moment family it was imported for, so a
   * reflectivity table can never be assigned to a velocity render (the same
   * rule `resolvePaletteForProduct` enforces for built-ins), and the stops ride
   * along with the tile request so the server renders from them.
   */
  const [customPalettes, setCustomPalettes] = useState<CustomPalette[]>(() => loadCustomPalettes());
  // Phase 24B: imported palettes survive a reload so a chosen table does not
  // have to be re-imported before every event.
  useEffect(() => { saveCustomPalettes(customPalettes); }, [customPalettes]);

  // Phase 24C: per-product palette assignment. Each product remembers the
  // operator's chosen table (and still respects moment-family validation at
  // render time). This avoids reflectivity/velocity/CC/ZDR/KDP sharing one table.
  const PALETTE_BY_PRODUCT_KEY = 'mesovortex_palette_by_product_v1';
  const [paletteByProduct, setPaletteByProduct] = useState<Record<string, string>>(() => {
    try {
      const raw = JSON.parse(localStorage.getItem(PALETTE_BY_PRODUCT_KEY) || 'null');
      const base = typeof initialPrefs?.colorTable === 'string' ? initialPrefs.colorTable : 'nws';
      if (raw && typeof raw === 'object') return raw as Record<string, string>;
      return { ref: base, super_res_ref: base, vel: 'vel', super_res_vel: 'vel', srvel: 'vel', norm_vel: 'vel', cc: base, zdr: base, kdp: base, phi: base, sw: base };
    } catch {
      const base = typeof initialPrefs?.colorTable === 'string' ? initialPrefs.colorTable : 'nws';
      return { ref: base, super_res_ref: base, vel: 'vel', super_res_vel: 'vel', srvel: 'vel', norm_vel: 'vel', cc: base, zdr: base, kdp: base, phi: base, sw: base };
    }
  });
  useEffect(() => { try { localStorage.setItem(PALETTE_BY_PRODUCT_KEY, JSON.stringify(paletteByProduct)); } catch {} }, [paletteByProduct]);



  const [showLightning, setShowLightning] = useState(initialPrefs.showLightning);
  const [showStormTracks, setShowStormTracks] = useState(initialPrefs.showStormTracks);
  const [showRadarPills, setShowRadarPills] = useState(initialPrefs.showRadarPills);
  const [showRangeRings, setShowRangeRings] = useState(initialPrefs.showRangeRings);
  const [showCounties, setShowCounties] = useState(initialPrefs.showCounties);
  const [showTornadoAnalysis, setShowTornadoAnalysis] = useState(initialPrefs.showTornadoAnalysis);
  const [showLSR, setShowLSR] = useState(initialPrefs.showLSR);
  const [showWatches, setShowWatches] = useState(initialPrefs.showWatches);
  const [showWarnings, setShowWarnings] = useState(initialPrefs.showWarnings);
  const [showCameras, setShowCameras] = useState(initialPrefs.showCameras);
  const [cameraGeoJson, setCameraGeoJson] = useState<any>({ type: 'FeatureCollection', features: [] });
  const [cameraTypeFilter, setCameraTypeFilter] = useState<string | null>(null);
  // Only camera-type categories backed by verified metadata in the loaded
  // inventory are offered as filters. New states contribute Traffic only.
  const availableCameraTypes = useMemo(() => {
    const types = new Set<string>();
    for (const f of Array.isArray(cameraGeoJson?.features) ? cameraGeoJson.features : []) {
      const t = f.properties?.cameraType;
      if (t) types.add(t);
    }
    return Array.from(types).sort();
  }, [cameraGeoJson]);
  const [showMCD, setShowMCD] = useState(initialPrefs.showMCD);
  const [showSpotters, setShowSpotters] = useState(initialPrefs.showSpotters);
  const [showHurricanes, setShowHurricanes] = useState(initialPrefs.showHurricanes);
  const [projectionMode, setProjectionMode] = useState<'mercator' | 'globe'>(initialPrefs.projectionMode);
  const [mapPitch, setMapPitch] = useState(initialPrefs.mapPitch);
  const [showSpotterReports, setShowSpotterReports] = useState(initialPrefs.showSpotterReports);
  const [showMetars, setShowMetars] = useState(initialPrefs.showMetars);
  const [surfaceLayers, setSurfaceLayers] = useState<Record<SurfaceLayerId, boolean>>(initialPrefs.surfaceLayers);

  // Phase 29A per-workspace overlay memory: Radar/Satellite/Outlooks/Models
  // each remember their own overlay preferences within the session. On tab
  // switch the outgoing workspace's toggles are snapshotted and the target
  // workspace's snapshot (if any) restored.
  const overlayMemoryRef = useRef<Record<string, Record<string, boolean>> | null>(null);
  if (overlayMemoryRef.current === null) {
    // Phase 29B refinement: overlay memory persists across reloads.
    try { overlayMemoryRef.current = JSON.parse(localStorage.getItem('mesovortex_overlay_memory_v1') || '{}'); } catch { overlayMemoryRef.current = {}; }
  }
  const prevTabForOverlayRef = useRef(tab);
  useEffect(() => {
    const prevTab = prevTabForOverlayRef.current;
    if (prevTab === tab) return;
    const snapshot = {
      showWarnings, showCameras, showWatches, showMCD, showLightning, showRangeRings, showCounties,
      showSpotters, showSpotterReports, showLSR, showMetars, showStormTracks, showHurricanes, showTornadoAnalysis,
    };
    overlayMemoryRef.current![prevTab] = snapshot;
    try { localStorage.setItem('mesovortex_overlay_memory_v1', JSON.stringify(overlayMemoryRef.current)); } catch { /* storage optional */ }
    const saved = overlayMemoryRef.current![tab];
    if (saved) {
      setShowWarnings(!!saved.showWarnings);
      setShowCameras(!!saved.showCameras);
      setShowWatches(!!saved.showWatches);
      setShowMCD(!!saved.showMCD);
      setShowLightning(!!saved.showLightning);
      setShowRangeRings(!!saved.showRangeRings);
      setShowCounties(!!saved.showCounties);
      setShowSpotters(!!saved.showSpotters);
      setShowSpotterReports(!!saved.showSpotterReports);
      setShowLSR(!!saved.showLSR);
      setShowMetars(!!saved.showMetars);
      setShowStormTracks(!!saved.showStormTracks);
      setShowHurricanes(!!saved.showHurricanes);
      setShowTornadoAnalysis(!!saved.showTornadoAnalysis);
    }
    prevTabForOverlayRef.current = tab;
    // State values above are intentionally those of the outgoing workspace
    // (captured before any restore setters run).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab]);

  const [surfaceSource, setSurfaceSource] = useState<SurfaceSource>('metar');
  const [surfaceGeoJson, setSurfaceGeoJson] = useState<any>({ type: 'FeatureCollection', features: [] });

  // Phase 30B regional camera expansion: the original Travel Midwest pilot
  // remains, merged with AR/TX/TN/MO/OK/IA/FL/KY/GA. Cameras are on by
  // default so they are visible at national zoom; refreshed every 5 minutes.
  useEffect(() => {
    if (!showCameras) return;
    let cancelled = false;
    const load = async () => {
      try {
        const [midwest, regional, faa] = await Promise.all([
          fetch('/api/cameras/midwest', { cache: 'no-store' }).then((res) => (res.ok ? res.json() : null)).catch(() => null),
          fetch('/api/cameras/regional', { cache: 'no-store' }).then((res) => (res.ok ? res.json() : null)).catch(() => null),
          fetch('/api/cameras/faa', { cache: 'no-store' }).then((res) => (res.ok ? res.json() : null)).catch(() => null),
        ]);
        const features = [
          ...(Array.isArray(midwest?.features) ? midwest.features : []),
          ...(Array.isArray(regional?.features) ? regional.features : []),
          ...(Array.isArray(faa?.features) ? faa.features : []),
        ];
        if (!cancelled) {
          setCameraGeoJson({
            type: 'FeatureCollection',
            features,
            meta: {
              midwest: midwest?.meta ?? null,
              regional: regional?.meta ?? null,
              faa: faa?.meta ?? null,
              fetchedAt: new Date().toISOString(),
            },
          });
        }
      } catch { /* honest empty layer; panel/API surface the unavailable state */ }
    };
    void load();
    const interval = setInterval(load, 5 * 60_000);
    return () => { cancelled = true; clearInterval(interval); };
  }, [showCameras]);
  const [surfaceStatus, setSurfaceStatus] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle');
  const [surfaceError, setSurfaceError] = useState<string | null>(null);
  const [surfaceLayerStatus, setSurfaceLayerStatus] = useState<Record<SurfaceLayerId, SurfaceLayerStatus>>({
    observations: 'idle', metar: 'idle', aviation: 'idle', mesonet: 'unavailable', pws: 'unavailable', buoy: 'unavailable', marine: 'unavailable',
  });
  const [surfaceLayerCounts, setSurfaceLayerCounts] = useState<Record<SurfaceLayerId, number>>({
    observations: 0, metar: 0, aviation: 0, mesonet: 0, pws: 0, buoy: 0, marine: 0,
  });
  const [surfaceLayerErrors, setSurfaceLayerErrors] = useState<Partial<Record<SurfaceLayerId, string>>>({});
  const [mapCenter, setMapCenter] = useState<{ lat: number; lon: number; zoom: number }>({
    lat: RADAR_SITES[0]?.lat ?? 34.836,
    lon: RADAR_SITES[0]?.lon ?? -92.262,
    zoom: 7,
  });
  const [spotterFilters, setSpotterFilters] = useState({
    tornado: true,
    funnel: true,
    wallCloud: true,
    hail: true,
    wind: true,
    flooding: true,
  });
  const [showFastScan, setShowFastScan] = useState(false);
  const [showFlashReflectivity, setShowFlashReflectivity] = useState(false);
  const [flashRange, setFlashRange] = useState<[number, number]>([60, 80]);
  const [inspectionMode, setInspectionMode] = useState(false);
  const [crossSectionMode, setCrossSectionMode] = useState(false);
  const [crossSectionLine, setCrossSectionLine] = useState<{ a: [number, number]; b: [number, number] } | null>(null);
  const crossSectionDragRef = useRef<{ a: [number, number]; b: [number, number] } | null>(null);
  const crossSectionFetchRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const crossSectionPendingRef = useRef<{ pointA: [number, number]; pointB: [number, number]; xsecProduct: string; xsecSiteId: string; xsecTilt: string } | null>(null);
  const [crossSectionResult, setCrossSectionResult] = useState<LiveCrossSectionResult | null>(null);
  /**
   * Phase 18E: which XSEC moment a selected radar product maps onto. Products
   * with no Level II moment are absent, so XSEC says so instead of silently
   * substituting reflectivity.
   */
  const XSEC_PRODUCT_FOR: Partial<Record<RadarProduct, 'ref'|'vel'|'cc'|'zdr'|'kdp'|'phi'|'sw'>> = {
    ref: 'ref', super_res_ref: 'ref', max_ref: 'ref', ref_x: 'ref', norm_vel: 'vel',
    vel: 'vel', super_res_vel: 'vel', srvel: 'vel', storm_analysis: 'ref', hhc: 'ref',
    cc: 'cc', min_cc: 'cc', zdr: 'zdr', kdp: 'kdp', phi: 'phi', sw: 'sw',
    gate_to_gate_shear: 'vel',
  };
  const [crossSectionPreviewInfo, setCrossSectionPreviewInfo] = useState<{ lengthKm: number; bearingDegrees: number } | null>(null);
  const [crossSectionLoading, setCrossSectionLoading] = useState(false);
  const [crossSectionError, setCrossSectionError] = useState<string | null>(null);
  const [crossSectionLiveUpdates, setCrossSectionLiveUpdates] = useState(false);
  const crossSectionLastScanRef = useRef<string | null>(null);
  const crossSectionPollRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const [verticalProfileData, setVerticalProfileData] = useState<any>(null);
  const [verticalProfileLoading, setVerticalProfileLoading] = useState(false);
  const [verticalProfileError, setVerticalProfileError] = useState<string | null>(null);
  const [toolMode, setToolMode] = useState<ToolMode>('none');
  const [toolRevision, setToolRevision] = useState(0);
  const [toolMeasurements, setToolMeasurements] = useState<Array<{id:string;kind:'distance'|'area';label:string;value:string;points:Array<[number,number]>}>>([]);
  const [exportBusy, setExportBusy] = useState(false);
  const [exportStatus, setExportStatus] = useState('');
  // Phase 21: Expert is 2, 3 or 4 independent panes (labelled A–D). A pane count
  // replaces the old boolean "Triple" flag so a 4-pane layout is a first-class
  // layout rather than Quad with different rules.
  const [expertPaneCount, setExpertPaneCount] = useState<2 | 3 | 4>(2);
  const [thirdPane, setThirdPane] = useState<PaneMode>('Composite');

  const [alertsOpen, setAlertsOpen] = useState(initialPrefs.alertsOpen);
  const alertsAnchorRef = useRef<HTMLDivElement | null>(null);
  const [alertsAnchorTop, setAlertsAnchorTop] = useState(4);
  // Keep the primary alert rail pinned to the right edge of the viewport and
  // below the ALERTS control even when the compact header wraps into rows.
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const measure = () => {
      const anchor = alertsAnchorRef.current;
      if (!anchor) return;
      const rect = anchor.getBoundingClientRect();
      const next = Math.max(2, Math.min(window.innerHeight - 160, rect.bottom + 8));
      setAlertsAnchorTop(Number((next / 16).toFixed(2)));
    };
    measure();
    window.addEventListener('resize', measure);
    let observer: ResizeObserver | undefined;
    const anchor = alertsAnchorRef.current;
    if (anchor && typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(measure);
      observer.observe(anchor);
    }
    return () => {
      window.removeEventListener('resize', measure);
      observer?.disconnect();
    };
  }, [alertsOpen]);
  const [alertSettingsOpen, setAlertSettingsOpen] = useState(false);
  const [favoriteProducts, setFavoriteProducts] = useState<string[]>(initialPrefs.favorites);
  const [selectedAlertId, setSelectedAlertId] = useState<string | null>(null);
  const [locationContext, setLocationContext] = useState<{ lat: number; lon: number; ts: number } | null>(null);
  const [alertPanelPinned, setAlertPanelPinned] = useState(false);
  const [radarDrawerOpen, setRadarDrawerOpen] = useState(false);
  const [selectedStation, setSelectedStation] = useState<StationPlot | null>(null);
  const [favoriteStations, setFavoriteStations] = useState<FavoriteStation[]>([]);
  // Release Track B: Observation Mode workflow.
  const [observationMode, setObservationMode] = useState(initialPrefs.observationMode);
  const [observationSubMode, setObservationSubMode] = useState<'observation' | 'surface-analysis' | 'station-inspection'>(initialPrefs.observationSubMode);
  useEffect(() => { setFavoriteStations(loadFavoriteStations()); }, []);
  const toggleFavoriteStation = useCallback((station: StationPlot) => {
    setFavoriteStations((prev) => {
      const id = station.id;
      const exists = prev.some((f) => f.id === id);
      const next = exists ? prev.filter((f) => f.id !== id) : [...prev, {
        id, stationId: station.stationId, name: station.name, icao: station.icao ?? null,
        network: station.network, lat: station.lat, lon: station.lon,
        kind: favoriteKindFor(station.network, station.icao ?? null),
      } as FavoriteStation];
      saveFavoriteStations(next);
      return next;
    });
  }, []);
  const [selectedReport, setSelectedReport] = useState<ReportDetail | null>(null);
  const [cursor, setCursor] = useState<{ lat: number; lon: number } | null>(null);
  const [toolboxOpen, setToolboxOpen] = useState(false);
  const [showSatelliteOverlay, setShowSatelliteOverlay] = useState(false);
  const [satelliteOverlayOpacity, setSatelliteOverlayOpacity] = useState(35);
  const [analysisPoint, setAnalysisPoint] = useState<{ lat: number; lon: number } | null>(null);
  const [forecasterWorkspace, setForecasterWorkspace] = useState(() => {
    if (typeof window === 'undefined') return false;
    try { return window.localStorage.getItem(FORCASTER_WORKSPACE_KEY) === '1'; } catch { return false; }
  });
  const [notificationPreview, setNotificationPreview] = useState<{ event: string; label: string; tone: string } | null>(null);

  const [jtwcProducts, setJtwcProducts] = useState<Array<{
    title: string;
    link: string;
    description: string;
    published: string | null;
    category: string | null;
    guid: string | null;
    products: {
      warningText: string | null;
      prognosticReasoning: string | null;
      warningGraphic: string | null;
      satelliteImagery: string[];
      jmvData: string | null;
      googleEarth: string | null;
    };
    storm: string | null;
    warningNumber: string | null;
    issuedAt: string | null;
  }>>([]);

  const [spotterReportsForContext, setSpotterReportsForContext] = useState<any[]>([]);
  const [mcdFeaturesForContext, setMcdFeaturesForContext] = useState<any[]>([]);
  const [broadcastMode, setBroadcastMode] = useState(initialPrefs.broadcastMode);
  // Release Track C: Broadcast Mode (meteorologist + streamer workflow).
  const [presenterMode, setPresenterMode] = useState(initialPrefs.presenterMode);

  useEffect(() => {
    try {
      const prefs: UserPrefs = {
        ...DEFAULT_PREFS,
        projectionMode,
        mapPitch,
        showRangeRings,
        radarOpacity,
        smoothing,
        playbackSpeed,
        playbackDirection,
        loopPauseMs,
        favorites: favoriteProducts,
        product,
        compositeProduct,
        tilt,
        radarSite,
        autoRadar,
        radarLocked,
        themeMode,
        clutterFloorDbz,
        colorTable,
        showRadarPills,
        showLightning,
        showLSR,
        showWatches,
        showWarnings,
        showCameras,
        showMCD,
        showSpotters,
        showSpotterReports,
        showMetars,
        surfaceLayers,
        showStormTracks,
        showCounties,
        showTornadoAnalysis,
        showHurricanes,
        alertsOpen,
        alertSidebarState: alertsOpen ? 'open' : 'closed',
        workspaceTab: tab,
        openPanel,
        broadcastMode,
        presenterMode,
        observationMode,
        observationSubMode,
        modelId,
        modelRun,
        modelForecastHour,
        modelField,
        radarFade,
      };
      localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(prefs));
    } catch {}
  }, [projectionMode, mapPitch, showRangeRings, radarOpacity, smoothing, playbackSpeed, playbackDirection, loopPauseMs, favoriteProducts, product, compositeProduct, tilt, radarSite, colorTable, paletteByProduct, showRadarPills, showLightning, showLSR, showWatches, showWarnings, showCameras, showMCD, showSpotters, showSpotterReports, showMetars, surfaceLayers, showStormTracks, showCounties, showTornadoAnalysis, showHurricanes, alertsOpen, tab, openPanel, broadcastMode, presenterMode, observationMode, observationSubMode, modelId, modelRun, modelForecastHour, modelField, autoRadar, radarLocked, themeMode, clutterFloorDbz, radarFade]);
  // Phase 18E: persist the expert pane layout on change.
  useEffect(() => {
    try {
      window.localStorage.setItem(EXPERT_PANES_KEY, JSON.stringify(expertPanes));
    } catch {
      // Storage can be blocked; pane layout is a convenience, not truth.
    }
  }, [expertPanes]);

  const [alertSettings, setAlertSettings] = useState<AlertSettings>(DEFAULT_ALERT_SETTINGS);

  useEffect(() => {
    if (!notificationPreview || !alertSettings.notificationAutoMinimize) return;
    const timer = setTimeout(() => setNotificationPreview(null), alertSettings.notificationDurationMs);
    return () => clearTimeout(timer);
  }, [notificationPreview, alertSettings.notificationDurationMs, alertSettings.notificationAutoMinimize]);
  const [menuOpen, setMenuOpen] = useState(false);
  const [hsiOpen, setHsiOpen] = useState(false);
  // Phase 20: the full-screen explainability dashboard. It is a separate
  // surface from the compact HSI rail panel, and either may be open alone.
  const [hsiDashboardOpen, setHsiDashboardOpen] = useState(false);
  const [overlayProfiles, setOverlayProfiles] = useState(() => {
    if (typeof window === 'undefined') return DEFAULT_OVERLAY_PROFILES;
    try {
      const raw = window.localStorage.getItem(OVERLAY_STORAGE_KEY);
      return raw ? normalizeOverlayProfiles(JSON.parse(raw)) : DEFAULT_OVERLAY_PROFILES;
    } catch {
      return DEFAULT_OVERLAY_PROFILES;
    }
  });
  const [mesoaiOpen, setMesoaiOpen] = useState(false);
  const [broadcastAlertOpen, setBroadcastAlertOpen] = useState(false);
  const [workspacePanels, setWorkspacePanels] = useState(() => {
    if (typeof window === 'undefined') return DEFAULT_WORKSPACE_PANELS;
    try {
      const raw = window.localStorage.getItem(WORKSPACE_STORAGE_KEY);
      return raw ? normalizeWorkspacePanels(JSON.parse(raw)) : DEFAULT_WORKSPACE_PANELS;
    } catch {
      return DEFAULT_WORKSPACE_PANELS;
    }
  });
  const [dataSourceFilter, setDataSourceFilter] = useState<'ALL' | DataSourceStatus>('ALL');

  useEffect(() => {
    try {
      const stored = window.localStorage.getItem(HSI_STORAGE_KEY);
      if (stored !== null) setHsiOpen(stored === '1');
    } catch {}
  }, []);

  useEffect(() => {
    try {
      window.localStorage.setItem(HSI_STORAGE_KEY, hsiOpen ? '1' : '0');
    } catch {}
  }, [hsiOpen]);

  useEffect(() => {
    try { window.localStorage.setItem(OVERLAY_STORAGE_KEY, JSON.stringify(overlayProfiles)); } catch {}
  }, [overlayProfiles]);

  useEffect(() => {
    try { window.localStorage.setItem(WORKSPACE_STORAGE_KEY, JSON.stringify(workspacePanels)); } catch {}
  }, [workspacePanels]);

  useEffect(() => {
    try { window.localStorage.setItem(DRAWINGS_STORAGE_KEY, JSON.stringify(toolDrawings)); } catch {}
  }, [toolDrawings]);

  // One predictable escape path: close the menu first, then the warning card,
  // then the open side panel or alert rail. Alert Settings owns Escape while
  // it is open.
  useEffect(() => {
    if (!menuOpen && !openPanel && !selectedAlertId && !locationContext && !alertsOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      if (alertSettingsOpen) return;
      if (menuOpen) setMenuOpen(false);
      else if (selectedAlertId || locationContext) {
        setSelectedAlertId(null);
        setLocationContext(null);
        setAlertPanelPinned(false);
      } else if (openPanel) setOpenPanel(null);
      else if (radarWorkspaceOpen) setRadarWorkspaceOpen(false);
      else if (alertsOpen && !alertSettings.sidebarPinned) setAlertsOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [menuOpen, openPanel, alertSettingsOpen, selectedAlertId, locationContext, alertsOpen, alertSettings.sidebarPinned, radarWorkspaceOpen]);

  // Panel stack manager -------------------------------------------------------
  // Right rail: Settings/observations/etc., Fast Alerts, and MesoAI never
  // stack on top of each other. Left map rail: the warning card, HSI, and the
  // radar/satellite drawer are mutually exclusive so one never hides another.
  useEffect(() => {
    if (!openPanel) return;
    // Phase 29D live fix: menu panels and the Radar Workspace drawer are
    // mutually exclusive — opening one closed neither (stacked live).
    setRadarWorkspaceOpen(false);
    if (openPanel !== 'Alerts' && !alertSettings.sidebarPinned) setAlertsOpen(false);
    if (openPanel !== 'Alerts') {
      setSelectedAlertId(null);
      setLocationContext(null);
    }
    // Phase 21C: MesoAI used to be force-closed whenever any panel or the alert
    // rail opened, so the analysis disappeared the moment the operator looked
    // at something else. It now stays until closed explicitly.
  }, [openPanel, alertSettings.sidebarPinned]);

  // Phase 29D: symmetric — opening the Radar Workspace closes menu panels.
  useEffect(() => {
    if (!radarWorkspaceOpen) return;
    setOpenPanel(null);
  }, [radarWorkspaceOpen]);

  useEffect(() => {
    if (!alertsOpen) return;
    // Phase 26: the hamburger drawer is part of the panel stack too —
    // opening Fast Alerts closes it instead of stacking panels (live bug).
    setMenuOpen(false);
    // Phase 27B live session: symmetric exclusivity — opening the list while
    // Alert Details is open stacked both panels over the radar (reproduced).
    if (!alertSettings.sidebarPinned) { setSelectedAlertId(null); setLocationContext(null); }
    if (!openPanel || openPanel === 'Alerts') return;
    setOpenPanel(null);
  }, [alertsOpen, openPanel]);

  // Phase 26: opening the hamburger drawer closes Fast Alerts (unless the
  // alert sidebar is pinned by the operator).
  useEffect(() => {
    if (!menuOpen) return;
    if (!alertSettings.sidebarPinned) setAlertsOpen(false);
  }, [menuOpen, alertSettings.sidebarPinned]);

  useEffect(() => {
    if (!mesoaiOpen) return;
    setAlertsOpen(false);
    setOpenPanel(null);
  }, [mesoaiOpen]);

  useEffect(() => {
    if (!alertSettingsOpen) return;
    setAlertsOpen(false);
    setSelectedAlertId(null);
    setLocationContext(null);
    setOpenPanel(null);
    setMenuOpen(false);
  }, [alertSettingsOpen]);

  useEffect(() => {
    if (!selectedAlertId && !locationContext) return;
    setRadarDrawerOpen(false);
    // Live-session fix: picking a warning closed nothing — the alerts list
    // stayed open over the radar next to the new details card. Close the
    // list on selection unless the operator pinned the sidebar.
    if (!alertSettings.sidebarPinned) setAlertsOpen(false);
  }, [selectedAlertId, locationContext, alertSettings.sidebarPinned]);

  useEffect(() => {
    if (hsiOpen) setRadarDrawerOpen(false);
  }, [hsiOpen]);

  // Opening either HSI surface closes the radar product drawer; the dashboard
  // keeps the compact rail panel hidden so the explanation reads unobstructed.
  useEffect(() => {
    if (hsiDashboardOpen) {
      setRadarDrawerOpen(false);
      setHsiOpen(false);
      setMenuOpen(false);
    }
  }, [hsiDashboardOpen]);

  // A warning card belongs to the workspace that opened it.
  useEffect(() => {
    setSelectedAlertId(null);
    setLocationContext(null);
  }, [tab, expertMode, quadMode, expertPaneCount]);

  useEffect(() => {
    try { window.localStorage.setItem(FORCASTER_WORKSPACE_KEY, forecasterWorkspace ? '1' : '0'); } catch {}
  }, [forecasterWorkspace]);

  // Mode-specific overlay profile gates. Global switches remain the outer gate
  // so a mode can only remove layers, never enable an unverified source.
  const overlayMode: OverlayMode = broadcastMode
    ? 'broadcast'
    : tab === 'Satellite' ? 'satellite' : tab === 'Models' || tab === 'Outlooks' ? 'forecast' : 'radar';
  const overlay = overlayProfiles[overlayMode];
  const mapWarnings = showWarnings && overlay.warnings;
  const mapWatches = showWatches && overlay.warnings;
  const mapSpotters = showSpotters && overlay.spotters;
  const mapReports = showSpotterReports && overlay.reports;
  const mapCounties = showCounties && overlay.boundaries;
  const mapObservations: Record<SurfaceLayerId, boolean> = {
    observations: surfaceLayers.observations && overlay.observations,
    metar: surfaceLayers.metar && overlay.observations,
    aviation: surfaceLayers.aviation && overlay.observations,
    mesonet: surfaceLayers.mesonet && overlay.observations,
    pws: surfaceLayers.pws && overlay.observations,
    buoy: surfaceLayers.buoy && overlay.observations,
    marine: surfaceLayers.marine && overlay.observations,
  };

  useEffect(() => {
    const loaded = loadAlertSettings();
    setAlertSettings(loaded);
    if (loaded.sidebarPinned) setAlertsOpen(true);
  }, []);
  // Persisting the full settings object (which can contain data-URL audio)
  // on every color-picker input caused synchronous main-thread jank. Debounce
  // writes and flush the latest value on unmount.
  const alertSettingsRef = useRef(alertSettings);
  useEffect(() => { alertSettingsRef.current = alertSettings; }, [alertSettings]);
  useEffect(() => {
    const timer = window.setTimeout(() => saveAlertSettings(alertSettings), 300);
    return () => window.clearTimeout(timer);
  }, [alertSettings]);
  useEffect(() => () => { saveAlertSettings(alertSettingsRef.current); }, []);

  const {
    alerts,
    filtered: filteredAlerts,
    counts: alertCounts,
    filters: alertFilters,
    toggleFilter: toggleAlertFilter,
    setAllFilters: setAllAlertFilters,
    audioEnabled,
    audioCategories,
    enableAudio,
    disableAudio,
    toggleAudioCategory,
    testTone,
    banner: alertBanner,
    dismissBanner,
    lastUpdated,
    error: alertError,
    loading: alertsLoading,
    refresh: refreshAlerts,
  } = useFastAlerts({
    settings: alertSettings,
    bannerVisible: warningPopup && alertSettings.warningDisplayBehavior !== 'sidebar-only',
  });

  const currentSite =
    RADAR_SITES.find((s) => s.id === radarSite) || RADAR_SITES[0];
  // Phase 18A: preview of what auto selection would pick for the current view.
  const nearestAutoSite = useMemo(
    () => (autoRadar && !radarLocked ? nearestRadarSite(mapCenter.lat, mapCenter.lon, { network: 'NEXRAD' })?.site ?? null : null),
    [autoRadar, radarLocked, mapCenter.lat, mapCenter.lon]
  );

  // Each workspace owns its product. Radar can never inherit a composite
  // mosaic, and Composite never rewrites the single-site radar selection.
  const activeProduct: RadarProduct = tab === 'Composite' ? compositeProduct : product;
  const productForMode = (mode: string): RadarProduct => (mode === 'Composite' ? compositeProduct : product);
  /**
   * Phase 18E: which surface the radar control bar addresses.
   *
   * Single view: the workspace. Quad: pane 0 (quad has its own per-pane pickers
   * on each pane). Expert: the pane the operator last clicked, so adjusting a
   * control changes exactly one pane and never its sibling.
   */
  const activePane = expertMode ? expertPaneById(activeExpertPane) : null;
  const controlMode = quadMode ? (quadPanes[0]?.mode || 'Radar') : expertMode ? activePane!.mode : tab;
  /* Phase 21: the workspace addresses one pane-mode surface; single-view tabs
     that are not pane modes collapse to Radar for workspace labelling. */
  const workspaceMode: PaneMode = controlMode === 'Satellite' || controlMode === 'Composite' || controlMode === 'Models'
    ? controlMode
    : 'Radar';
  const controlProduct: RadarProduct = controlMode === 'Composite' ? compositeProduct : expertMode ? activePane!.product : product;
  // Phase 24C: per-product palette assignment. The rendered/selected table is
  // resolved for the active product; family validation is still enforced by the
  // tile renderer so a mismatched table falls back safely (never fabricates).
  const activePaletteFamily = paletteFamilyForProduct(controlProduct);
  // Phase 25A: equivalent products (ref ↔ super_res_ref, vel ↔ super_res_vel)
  // share one assignment — read falls back across the group, writes sync it.
  // Phase 25B bug fix: the CURRENT product's own assignment must win over a
  // peer's (group order alone let a stale `ref` value override SR-ref).
  const paletteReadOrder = [String(controlProduct), ...paletteEquivalentsForProduct(String(controlProduct)).filter((peer) => peer !== String(controlProduct))];
  const effectiveColorTable = paletteReadOrder
    .map((peer) => paletteByProduct[peer])
    .find((value) => typeof value === 'string' && value.length > 0) ?? colorTable;
  const selectColorTable = (id: string) => {
    setColorTable(id);
    setPaletteByProduct((prev) => {
      const next = { ...prev };
      for (const peer of paletteEquivalentsForProduct(String(controlProduct))) next[peer] = id;
      return next;
    });
  };
  // Phase 25A: persistent auto-radar mode for the top-bar indicator.
  const autoRadarMode: 'AUTO' | 'LOCKED' | 'MANUAL' = radarLocked ? 'LOCKED' : autoRadar ? 'AUTO' : 'MANUAL';
  const controlSiteId = expertMode ? activePane!.radarSite : radarSite;
  const controlTilt = expertMode ? activePane!.tilt : tilt;

  const xsecSiteLabel = expertMode
    ? (RADAR_SITES.find((site) => site.id === controlSiteId || site.radarId === controlSiteId)?.radarId ?? currentSite.radarId)
    : currentSite.radarId;
  const xsecProductLabel = (product: RadarProduct): string => ({
    ref: 'Reflectivity', super_res_ref: 'Reflectivity', vel: 'Velocity', super_res_vel: 'Velocity',
    srvel: 'Storm-Relative Velocity', cc: 'Correlation Coefficient', zdr: 'Differential Reflectivity',
    kdp: 'Specific Differential Phase', phi: 'Differential Phase', sw: 'Spectrum Width',
    max_ref: 'Reflectivity', norm_vel: 'Reflectivity', gate_to_gate_shear: 'Velocity',
    storm_analysis: 'Reflectivity', hhc: 'Reflectivity',
  } as Record<RadarProduct, string>)[product] ?? 'Reflectivity';
  const controlRadarOpacity = expertMode ? activePane!.radarOpacity : radarOpacity;

  useEffect(() => {
    try {
      const saved = localStorage.getItem(BASEMAP_STORAGE_KEY) as BasemapType | null;
      if (saved && ['satellite-streets', 'custom-weather', 'satellite', 'hybrid', 'light'].includes(saved)) {
        setBasemap(saved as BasemapType);
        setBasemapStatus(basemapLabel(saved as BasemapType));
      }
      const savedProjection = localStorage.getItem(PROJECTION_STORAGE_KEY);
      if (savedProjection === 'mercator' || savedProjection === 'globe') {
        setProjectionMode(savedProjection);
      }
      const spotterSaved = localStorage.getItem('mesovortex_spotters_enabled');
      if (spotterSaved === '0' || spotterSaved === '1') setShowSpotters(spotterSaved === '1');
      const reportsSaved = localStorage.getItem('mesovortex_spotter_reports_enabled');
      if (reportsSaved === '0' || reportsSaved === '1') setShowSpotterReports(reportsSaved === '1');
      const filtersSaved = localStorage.getItem('mesovortex_spotter_filters');
      if (filtersSaved) {
        const parsed = JSON.parse(filtersSaved);
        if (parsed && typeof parsed === 'object') setSpotterFilters((prev) => ({ ...prev, ...parsed }));
      }
    } catch {
      // fallback
    }
  }, []);

  useEffect(() => {
    try { localStorage.setItem('mesovortex_spotters_enabled', showSpotters ? '1' : '0'); } catch {}
  }, [showSpotters]);

  useEffect(() => {
    try { localStorage.setItem('mesovortex_spotter_reports_enabled', showSpotterReports ? '1' : '0'); } catch {}
  }, [showSpotterReports]);

  useEffect(() => {
    try { localStorage.setItem('mesovortex_spotter_filters', JSON.stringify(spotterFilters)); } catch {}
  }, [spotterFilters]);

  // Master playback timeline. Uses N0B base reflectivity archive (actual IEM
  // timestamps). Products/sources without archive display LIVE ONLY in panes.
  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      if (!isPageVisible()) return;
      try {
        // Phase 18C master-timeline accuracy: the timeline must describe what
        // the operator is actually looking at, not a fixed N0B 0.5 frame. When
        // the selected product has no verified archive the route answers
        // LIVE ONLY with one frame, which is the honest result.
        const timelineProduct = isCompositeProduct(activeProduct) ? 'ref' : activeProduct;
        const res = await fetch(
          `/api/nexrad/frames?site=${encodeURIComponent(currentSite.radarId)}&product=${encodeURIComponent(timelineProduct)}&tilt=${encodeURIComponent(tilt)}`,
          { cache: 'no-store' }
        );
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        if (cancelled) return;
        const frames = Array.isArray(data.frames)
          ? data.frames.map((f: any) => ({ time: String(f.time), tileUrl: String(f.tileUrl), label: String(f.label || '') }))
          : [];
        setPlaybackFrames(frames);
        setPlaybackMeta({
          provider: data.provider ? String(data.provider) : undefined,
          product: data.product ? String(data.product) : undefined,
          capabilityId: data.capabilityId ? String(data.capabilityId) : undefined,
          tilt: data.tilt ? String(data.tilt) : undefined,
          network: data.network ? String(data.network) : undefined,
          station: data.station ? String(data.station) : undefined,
          scanTime: data.scanTime ? String(data.scanTime) : null,
          scanTimeAvailable: Boolean(data.scanTimeAvailable),
          playbackSupport: data.playbackSupport ? String(data.playbackSupport) : undefined,
          archiveSupport: data.archiveSupport ? String(data.archiveSupport) : undefined,
          verificationLevel: data.verificationLevel ? String(data.verificationLevel) : undefined,
          loopAvailable: Boolean(data.loopAvailable),
        });
        setPlaybackIndex((prev) => (frames.length ? Math.min(prev, frames.length - 1) : 0));
      } catch {
        if (!cancelled) {
          setPlaybackFrames([]);
          setPlaybackMeta(null);
        }
      }
    };
    load();
    const timer = setInterval(load, 120_000);
    return () => { cancelled = true; clearInterval(timer); };
  }, [currentSite.radarId, activeProduct, tilt]);

  useEffect(() => {
    if (!isPlaying || !timelineLoopAvailable) return;
    const frameMs = Math.max(120, Math.round(900 / playbackSpeed));
    let timer: ReturnType<typeof setTimeout> | null = null;
    const step = () => {
      if (!isPageVisible()) { timer = setTimeout(step, frameMs); return; }
      setPlaybackIndex((prev) => {
        const last = playbackFrames.length - 1;
        if (playbackDirection === 'backward') {
          if (prev <= 0) {
            if (loopPauseMs > 0) { timer = setTimeout(() => setPlaybackIndex(last), loopPauseMs); return 0; }
            return last;
          }
          return prev - 1;
        }
        if (prev >= last) {
          if (loopPauseMs > 0) { timer = setTimeout(() => setPlaybackIndex(0), loopPauseMs); return last; }
          return 0;
        }
        return prev + 1;
      });
      timer = setTimeout(step, frameMs);
    };
    timer = setTimeout(step, frameMs);
    return () => { if (timer) clearTimeout(timer); };
  }, [isPlaying, timelineLoopAvailable, playbackSpeed, playbackDirection, loopPauseMs]);

  const basemapLabel = (id: BasemapType) => {
    if (id === 'satellite-streets') return 'Satellite Streets (Default)';
    if (id === 'satellite') return 'Satellite';
    if (id === 'hybrid') return 'Hybrid Satellite';
    if (id === 'light') return 'Light Map';
    return 'Dark Map';
  };
  const handleSelectBasemap = (selected: BasemapType, opts?: { fromAdaptive?: boolean }) => {
    setBasemap(selected);
    setBasemapStatus(basemapLabel(selected));
    // Manual Dark/Light picks exit Adaptive; adaptive-driven swaps keep it.
    if (!opts?.fromAdaptive) {
      if (selected === 'custom-weather') setThemeMode('night');
      else if (selected === 'light') setThemeMode('day');
    }
    try {
      localStorage.setItem(BASEMAP_STORAGE_KEY, selected);
    } catch {
      // fallback
    }
  };

  // Phase 29C adaptive day/night basemap: follow sunrise/sunset at the map
  // center. Only flips the basemap when the computed period changes.
  useEffect(() => {
    if (themeMode !== 'adaptive') return;
    const day = isDaytimeAt(mapCenter.lat, mapCenter.lon, new Date());
    const target: BasemapType = day ? 'light' : 'custom-weather';
    if (basemap !== target) handleSelectBasemap(target, { fromAdaptive: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [themeMode, mapCenter.lat, mapCenter.lon]);

  const handleSelectProjection = (selected: 'mercator' | 'globe') => {
    setProjectionMode(selected);
    try {
      localStorage.setItem(PROJECTION_STORAGE_KEY, selected);
    } catch {
      // fallback
    }
  };

  const styledAlerts = useMemo(() => alerts.map((a) => applyAlertSettingsToAlert(a, alertSettings)), [alerts, alertSettings]);

  // Active Emergency Mode: while a real Tornado Emergency is in the feed, a
  // short reminder siren plays at a user-configurable interval. It is never
  // continuous and only starts after a full interval has elapsed.
  const activeTornadoEmergency = useMemo(
    () => styledAlerts.some((a) => isEmergencyEvent(a.event) && /tornado/i.test(a.event)),
    [styledAlerts]
  );
  const tornadoEmergencyAlert = useMemo(
    () => styledAlerts.find((a) => /tornado emergency/i.test(a.event)) || null,
    [styledAlerts]
  );
  useEffect(() => {
    if (!activeTornadoEmergency || !alertSettings.emergencyReminders) return;
    const timer = setInterval(() => {
      // Never sound a reminder into a background tab.
      if (isPageVisible()) playEmergencyReminder(alertSettings);
    }, alertSettings.reminderIntervalMs);
    return () => clearInterval(timer);
  }, [activeTornadoEmergency, alertSettings]);
  const mesoaiWarning = useMemo(() => {
    const alert = styledAlerts.find((a) => a.category === 'warning') || null;
    return alert ? {
      event: alert.event,
      headline: alert.headline,
      description: alert.description,
      instruction: alert.instruction,
      areaDesc: alert.areaDesc,
      category: alert.category,
      severity: alert.severity,
      sent: alert.sent,
    } : null;
  }, [styledAlerts]);
  const styledFilteredAlertsBase = useMemo(() => filteredAlerts.map((a) => applyAlertSettingsToAlert(a, alertSettings)), [filteredAlerts, alertSettings]);
  const styledFilteredAlerts = useMemo(() => {
    const mode = alertSettings.filterMode;
    let out = styledFilteredAlertsBase;
    if (mode === 'warnings') out = out.filter((a) => a.category === 'warning');
    else if (mode === 'watches') out = out.filter((a) => a.category === 'watch');
    else if (mode === 'statements') out = out.filter((a) => a.category === 'statement' || a.category === 'advisory' || a.category === 'other');
    const sorted = [...out];
    if (alertSettings.sortMode === 'newest') sorted.sort((a,b)=>Date.parse(b.sent||'') - Date.parse(a.sent||''));
    else if (alertSettings.sortMode === 'expiring') sorted.sort((a,b)=>Date.parse(a.expires||'9999') - Date.parse(b.expires||'9999'));
    else sorted.sort((a,b)=>alertPriority(b)-alertPriority(a) || Date.parse(b.sent||'')-Date.parse(a.sent||''));
    return sorted;
  }, [styledFilteredAlertsBase, alertSettings.filterMode, alertSettings.sortMode]);
  const styledBanner = useMemo(() => (alertBanner ? applyAlertSettingsToAlert(alertBanner, alertSettings) : null), [alertBanner, alertSettings]);

  // Alerts rendered on the map honor the category filters and visibility toggles.
  // The location card uses the same set so a hidden layer cannot reappear as a popup.
  const visibleMapAlerts = useMemo(() => styledFilteredAlerts.filter((alert) => {
    const type = alertTypeForEvent(alert.event);
    const pref = type ? alertSettings.categoryPrefs[type.id] : null;
    if (pref && !pref.enabled) return false;
    if (alert.category === 'warning') return mapWarnings;
    if (alert.category === 'watch') return mapWatches;
    return true;
  }), [styledFilteredAlerts, mapWarnings, mapWatches, alertSettings.categoryPrefs]);
  const mapAlertFeatures = useMemo(() => alertsToFeatureCollection(visibleMapAlerts), [visibleMapAlerts]);

  const selectedAlert = useMemo(() => styledAlerts.find((a) => a.id === selectedAlertId) || null, [styledAlerts, selectedAlertId]);

  /**
   * Phase 18A alert navigation. One helper so every alert entry point
   * (list, banner, details card, map polygon) performs the same four steps:
   *   1. center the map on the alert,
   *   2. zoom to the alert polygon,
   *   3. select the warning,
   *   4. open the warning details.
   * An alert without usable geometry still selects and opens its details; the
   * camera simply stays where the operator put it.
   */
  /**
   * Phase 21A — activate the radar that covers a location.
   *
   * Clicking a warning centered the map and opened the details card, but the
   * radar stayed on whatever site the operator last opened, so a forecaster
   * warning out of Little Rock and looking at LZK. The chain now runs
   * click → center → select → activate radar → product → details.
   *
   * Auto radar is left to do its own job (it follows the map center), and a
   * polygon no radar can see leaves the site alone instead of switching to a
   * site 1500 km away.
   */
  /** Phase 24B: the imported palette currently selected, if any. */
  const selectedCustomPalette = useMemo(
    () => customPalettes.find((entry) => entry.id === effectiveColorTable) ?? null,
    [customPalettes, effectiveColorTable],
  );

  /**
   * Phase 21A — warm the Level II volume for a site before the camera lands.
   *
   * Measured: the first tile for a site this session has not seen costs
   * 6.6-7.9 s (the route lists the S3 index, downloads the ~10-40 MB scan and
   * decodes it). Subsequent tiles cost 30-80 ms. Without this, the operator
   * waits ~7 s after the site changes before any radar appears.
   * The warm-up is a single low-zoom tile request; a site that is already warm
   * answers from cache, and an unsupported product fails silently.
   */
  const warmRadarSite = useCallback((siteId: string) => {
    const site = RADAR_SITES.find((candidate) => candidate.id === siteId);
    if (!site) return;
    const z = 6;
    const n = 2 ** z;
    const x = Math.floor(((site.lon + 180) / 360) * n);
    const latRad = (site.lat * Math.PI) / 180;
    const y = Math.floor(((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * n);
    const custom = selectedCustomPalette;
    const url = `/api/radar/level2-tile?site=${encodeURIComponent(site.id)}&product=${encodeURIComponent(activeProduct)}&tilt=${encodeURIComponent(tilt)}&palette=${encodeURIComponent(colorTable)}${custom ? paletteQueryFor(custom.id, custom.stops, custom.family) : ''}&z=${z}&x=${x}&y=${y}`;
    void fetch(url, { cache: 'no-store' }).catch(() => {});
  }, [activeProduct, tilt, effectiveColorTable, selectedCustomPalette]);

  /**
   * Phase 22 — predictive warming on visible intent.
   *
   * The volume is the expensive part of a cold site, so warming it when the
   * operator has shown intent (opening the Radar Workspace, activating an
   * expert pane) turns the click that follows into a cache hit. This only
   * downloads and decodes real data; nothing is rendered or fabricated.
   */
  useEffect(() => {
    if (!radarWorkspaceOpen || !controlSiteId) return;
    warmRadarSite(controlSiteId);
  }, [radarWorkspaceOpen, controlSiteId, warmRadarSite]);

  useEffect(() => {
    if (!expertMode) return;
    const paneSite = expertPaneById(activeExpertPane)?.radarSite;
    if (paneSite) warmRadarSite(paneSite);
  }, [expertMode, activeExpertPane, warmRadarSite]);

  /**
   * Phase 21B: warm only — no state change. Hovering a warning or a search
   * result starts the Level II volume fetch before the operator commits, so
   * the ~5-8 s fetch is already finished when they click.
   */
  const warmRadarForLocation = useCallback((lat: number, lon: number) => {
    const nearest = nearestRadarSite(lat, lon);
    if (!nearest) return;
    const rangeKm = RADAR_RANGE_KM[nearest.site.network];
    if (nearest.distanceKm > rangeKm * 2) return;
    warmRadarSite(nearest.site.id);
  }, [warmRadarSite]);

  const activateRadarForLocation = useCallback((lat: number, lon: number) => {
    if (autoRadar) return;
    const nearest = nearestRadarSite(lat, lon);
    if (!nearest) return;
    const rangeKm = RADAR_RANGE_KM[nearest.site.network];
    if (nearest.distanceKm > rangeKm * 2) return;
    warmRadarSite(nearest.site.id);
    if (expertMode) {
      // Only the pane the operator is addressing follows the alert, so a
      // sibling pane's radar is never rewritten.
      updateExpertPane(activeExpertPane, { radarSite: nearest.site.id });
      return;
    }
    setRadarSite(nearest.site.id);
  }, [autoRadar, expertMode, activeExpertPane, updateExpertPane, warmRadarSite]);

  const openAlertOnMap = useCallback((alertId: string) => {
    const alert = styledAlerts.find((a) => a.id === alertId) || null;
    setLocationContext(null);
    setSelectedAlertId(alertId);
    setAlertsOpen(true);
    const target = alert ? alertFocusTarget(alert) : null;
    if (target) {
      setFocusTarget({ lat: target.center[1], lon: target.center[0], zoom: target.zoom, ts: target.ts });
      console.log('P21A_ALERT_FOCUS', target.center[1], target.center[0]);
      activateRadarForLocation(target.center[1], target.center[0]);
    }
  }, [styledAlerts, activateRadarForLocation]);
  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      if (!isPageVisible()) return;
      try {
        const [repRes, mcdRes, mpingRes] = await Promise.all([
          fetch('/api/spotter?mode=reports', { cache: 'no-store' }).catch(() => null),
          fetch('/api/spc/mcd', { cache: 'no-store' }).catch(() => null),
          fetch('/api/mping?minutes=60', { cache: 'no-store' }).catch(() => null),
        ]);
        if (cancelled) return;
        if (repRes?.ok) {
          const d = await repRes.json().catch(() => null);
          setSpotterReportsForContext(Array.isArray(d?.features) ? d.features : []);
        }
        // mPING is public where available; upstream 401/404 leaves it empty and
        // the availability note stays DATA UNAVAILABLE rather than fabricated.
        if (mpingRes?.ok) {
          const d = await mpingRes.json().catch(() => null);
          const mping = (Array.isArray(d?.features) ? d.features : []).map((feature: any, index: number) => {
            const props = feature?.properties || {};
            return {
              type: 'Feature',
              id: `mping-${index}`,
              geometry: feature?.geometry || null,
              properties: {
                id: `mping-${index}`,
                hazard: String(props.wxcodes || props.report || 'mPING report'),
                notes: String(props.remark || props.comment || props.report || ''),
                timeIso: String(props.time || props.observed || props.timestamp || ''),
                source: 'NSSL mPING',
              },
            };
          });
          if (mping.length) setSpotterReportsForContext((prev) => [...prev, ...mping]);
        }
        if (mcdRes?.ok) {
          const d = await mcdRes.json().catch(() => null);
          setMcdFeaturesForContext(Array.isArray(d?.features) ? d.features : []);
        }
      } catch {}
    };
    load();
    const t = setInterval(load, 120000);
    return () => { cancelled = true; clearInterval(t); };
  }, []);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      if (!isPageVisible()) return;
      try {
        const res = await fetch('/api/tropical/jtwc', { cache: 'no-store' });
        if (!res.ok || cancelled) return;
        const data = await res.json();
        if (!cancelled && Array.isArray(data?.products)) setJtwcProducts(data.products);
      } catch {}
    };
    void load();
    const timer = setInterval(load, 300_000);
    return () => { cancelled = true; clearInterval(timer); };
  }, []);

  const alertLocationContext = useMemo(() => {
    if (!locationContext) return null;
    return buildLocationContext(locationContext.lat, locationContext.lon, visibleMapAlerts, RADAR_SITES as any, spotterReportsForContext, mcdFeaturesForContext, cameraGeoJson);
  }, [locationContext, visibleMapAlerts, spotterReportsForContext, mcdFeaturesForContext]);

  useEffect(() => {
    if (!crossSectionMode) return;
    const cancelSelection = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setCrossSectionMode(false);
    };
    window.addEventListener('keydown', cancelSelection);
    return () => window.removeEventListener('keydown', cancelSelection);
  }, [crossSectionMode]);

  useEffect(() => {
    return () => {
      if (crossSectionPollRef.current) {
        clearInterval(crossSectionPollRef.current);
        crossSectionPollRef.current = null;
      }
    };
  }, []);

  /**
   * Phase 18E XSEC restoration.
   *
   * The transect is now fully specified by the operator's own selections: the
   * selected radar, the selected product and the selected tilt are all sent, so
   * the route samples what the operator is looking at instead of always
   * reflectivity. Length and range limits are checked locally first, so an
   * invalid transect fails immediately instead of after a Level II download.
   */
  const crossSectionRequest = useCallback(async (
    pointA: [number, number],
    pointB: [number, number],
    xsecProduct: string,
    xsecSiteId: string,
    xsecTilt: string,
  ) => {
    // The route samples one Level II moment; normalize the selected radar
    // product onto it so the transect always matches what the operator sees.
    // Storm-relative velocity samples the radial velocity moment and is labelled
    // as such by the modal, because Level II storm-relative motion is not
    // decoded here. Cross-section mode stays active so the line remains on the
    // map and can be dragged for real-time re-fetch (Phase 31A).
    setCrossSectionLine({ a: pointA, b: pointB });
    setCrossSectionLoading(true);
    setCrossSectionError(null);
    setCrossSectionResult(null);
    try {
      const response = await fetch('/api/radar/cross-section', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        cache: 'no-store',
        body: JSON.stringify({
          site: xsecSiteId,
          product: xsecProduct,
          tilt: xsecTilt,
          start: { lon: pointA[0], lat: pointA[1] },
          end: { lon: pointB[0], lat: pointB[1] },
          columns: 150,
        }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload?.error || `Cross-section request failed (HTTP ${response.status}).`);
      if (!Array.isArray(payload?.sweeps) || !payload.sweeps.length) throw new Error('The live radar volume returned no elevation sweeps for this transect.');
      setCrossSectionResult(payload as LiveCrossSectionResult);
    } catch (error) {
      setCrossSectionError(error instanceof Error ? error.message : 'Unable to load a live radar cross section.');
    } finally {
      setCrossSectionLoading(false);
    }
  }, []);

  /** Phase 36 P3: open a vertical cross-section from the 3D Radar view.
  
  Draws a default transect through the selected radar site and fetches the
  sampled vertical slice, reusing the existing cross-section request path. */
  const openCrossSectionFrom3D = useCallback(
    (siteId: string, product: string) => {
      const site = RADAR_SITES.find(
        (s) => s.network === 'NEXRAD' && (s.id === siteId || s.radarId === siteId || s.radarId === siteId.replace(/^K/, '')),
      );
      if (!site) return;
      const normalized = XSEC_PRODUCT_FOR[product as RadarProduct];
      if (!normalized) return;
      // Default transect: ~110 km east-west line centered on the radar site.
      const offset = 0.45; // degrees longitude (~50 km at mid-latitudes)
      const a: [number, number] = [site.lon - offset, site.lat];
      const b: [number, number] = [site.lon + offset, site.lat];
      const xsecSiteId = site.radarId || site.id;
      setCrossSectionMode(true);
      void crossSectionRequest(a, b, normalized, xsecSiteId, controlTilt);
    },
    [crossSectionRequest, controlTilt],
  );

  /** Phase 31C: fetch a vertical profile at a point from the live Level II volume. */
  const fetchVerticalProfile = useCallback(async (lat: number, lon: number) => {
    const near = nearestRadarSite(lat, lon);
    if (!near) {
      setVerticalProfileError('No nearby NEXRAD radar site for a vertical profile.');
      return;
    }
    setVerticalProfileLoading(true);
    setVerticalProfileError(null);
    setVerticalProfileData(null);
    try {
      const response = await fetch(`/api/radar/vertical-profile?site=${encodeURIComponent(near.site.radarId || near.site.id)}&lon=${encodeURIComponent(lon.toFixed(4))}&lat=${encodeURIComponent(lat.toFixed(4))}`, { cache: 'no-store' });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload?.error || `Vertical profile request failed (HTTP ${response.status}).`);
      setVerticalProfileData(payload);
    } catch (error) {
      setVerticalProfileError(error instanceof Error ? error.message : 'Unable to load vertical profile.');
    } finally {
      setVerticalProfileLoading(false);
    }
  }, []);

  /** Phase 31F: refetch the current cross-section with fresh volume data. */
  const refetchCrossSection = useCallback(async () => {
    if (!crossSectionLine || !crossSectionResult) return;
    const xsecSite = RADAR_SITES.find((s) => s.id === controlSiteId || s.radarId === controlSiteId) ?? currentSite;
    const lengthKm = distanceMeters([crossSectionLine.a[0], crossSectionLine.a[1]], [crossSectionLine.b[0], crossSectionLine.b[1]]) / 1000;
    if (lengthKm < 0.1 || lengthKm > 300) return;
    const fromRadarA = distanceMeters([xsecSite.lon, xsecSite.lat], [crossSectionLine.a[0], crossSectionLine.a[1]]) / 1000;
    const fromRadarB = distanceMeters([xsecSite.lon, xsecSite.lat], [crossSectionLine.b[0], crossSectionLine.b[1]]) / 1000;
    if (Math.min(fromRadarA, fromRadarB) > 460 || Math.max(fromRadarA, fromRadarB) > 460 + lengthKm) return;
    if (xsecSite.network !== 'NEXRAD') return;
    const normalized = XSEC_PRODUCT_FOR[controlProduct];
    if (!normalized) return;
    setCrossSectionLoading(true);
    setCrossSectionError(null);
    try {
      const response = await fetch('/api/radar/cross-section', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        cache: 'no-store',
        body: JSON.stringify({
          site: xsecSite.radarId || xsecSite.id,
          product: normalized,
          tilt: controlTilt,
          start: { lon: crossSectionLine.a[0], lat: crossSectionLine.a[1] },
          end: { lon: crossSectionLine.b[0], lat: crossSectionLine.b[1] },
          columns: 150,
        }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload?.error || `Cross-section refresh failed (HTTP ${response.status}).`);
      if (!Array.isArray(payload?.sweeps) || !payload.sweeps.length) throw new Error('The live radar volume returned no elevation sweeps for this transect.');
      setCrossSectionResult(payload as LiveCrossSectionResult);
      crossSectionLastScanRef.current = payload.scanTime;
    } catch (error) {
      setCrossSectionError(error instanceof Error ? error.message : 'Cross-section refresh failed.');
    } finally {
      setCrossSectionLoading(false);
    }
  }, [crossSectionLine, crossSectionResult, controlProduct, controlTilt, controlSiteId, currentSite]);

  /** Phase 31F: start/stop polling for new volume scans (60s interval). */
  const toggleCrossSectionLiveUpdates = useCallback((enabled: boolean) => {
    setCrossSectionLiveUpdates(enabled);
    if (enabled) {
      if (crossSectionPollRef.current) clearInterval(crossSectionPollRef.current);
      crossSectionPollRef.current = setInterval(() => {
        void refetchCrossSection();
      }, 60_000);
    } else {
      if (crossSectionPollRef.current) {
        clearInterval(crossSectionPollRef.current);
        crossSectionPollRef.current = null;
      }
    }
  }, [refetchCrossSection]);

  /**
   * Click handler for the map: validates the transect locally, then runs it.
   * Limits mirror the route: 0.1-300 km and both endpoints inside 460 km of the
   * radar, so an impossible line is rejected before a Level II download.
   */
  const handleCrossSectionComplete = (pointA: [number, number], pointB: [number, number]) => {
    const xsecSite = RADAR_SITES.find((s) => s.id === controlSiteId || s.radarId === controlSiteId) ?? currentSite;
    const lengthKm = distanceMeters([pointA[0], pointA[1]], [pointB[0], pointB[1]]) / 1000;
    if (lengthKm < 0.1 || lengthKm > 300) {
      setCrossSectionError(`Cross-section line is ${lengthKm.toFixed(1)} km. It must be between 0.1 and 300 km.`);
      setCrossSectionMode(true);
      return;
    }
    const fromRadarA = distanceMeters([xsecSite.lon, xsecSite.lat], [pointA[0], pointA[1]]) / 1000;
    const fromRadarB = distanceMeters([xsecSite.lon, xsecSite.lat], [pointB[0], pointB[1]]) / 1000;
    if (Math.min(fromRadarA, fromRadarB) > 460 || Math.max(fromRadarA, fromRadarB) > 460 + lengthKm) {
      setCrossSectionError(`Point A is ${fromRadarA.toFixed(0)} km and Point B is ${fromRadarB.toFixed(0)} km from ${xsecSite.radarId}; the supported radar range is 460 km.`);
      setCrossSectionMode(true);
      return;
    }
    if (xsecSite.network !== 'NEXRAD') {
      setCrossSectionError(`${xsecSite.name} is a ${xsecSite.network} site; XSEC needs the public NEXRAD Level II feed.`);
      setCrossSectionMode(true);
      return;
    }
    const normalized = XSEC_PRODUCT_FOR[controlProduct];
    if (!normalized) {
      setCrossSectionError(`${xsecProductLabel(controlProduct)} has no Level II cross-section sampling. XSEC supports Reflectivity, Velocity, Correlation Coefficient, Differential Reflectivity, Specific Differential Phase, Differential Phase and Spectrum Width.`);
      setCrossSectionMode(true);
      return;
    }
    setCrossSectionLine({ a: pointA, b: pointB });
    void crossSectionRequest(pointA, pointB, normalized, xsecSite.radarId || xsecSite.id, controlTilt);
  };

  /** Phase 31A: debounced cross-section re-fetch while an endpoint is dragged. */
  const onCrossSectionDrag = useCallback((endpoint: 'a' | 'b', lon: number, lat: number) => {
    const line = crossSectionLine;
    if (!line) return;
    const next = endpoint === 'a' ? { a: [lon, lat] as [number, number], b: line.b } : { a: line.a, b: [lon, lat] as [number, number] };
    setCrossSectionLine(next);
    crossSectionDragRef.current = next;
    if (crossSectionFetchRef.current) clearTimeout(crossSectionFetchRef.current);
    crossSectionFetchRef.current = setTimeout(async () => {
      const pending = crossSectionDragRef.current;
      if (!pending) return;
      crossSectionFetchRef.current = null;
      crossSectionDragRef.current = null;
      const xsecSite = RADAR_SITES.find((s) => s.id === controlSiteId || s.radarId === controlSiteId) ?? currentSite;
      const lengthKm = distanceMeters([pending.a[0], pending.a[1]], [pending.b[0], pending.b[1]]) / 1000;
      if (lengthKm < 0.1 || lengthKm > 300) return;
      const fromRadarA = distanceMeters([xsecSite.lon, xsecSite.lat], [pending.a[0], pending.a[1]]) / 1000;
      const fromRadarB = distanceMeters([xsecSite.lon, xsecSite.lat], [pending.b[0], pending.b[1]]) / 1000;
      if (Math.min(fromRadarA, fromRadarB) > 460 || Math.max(fromRadarA, fromRadarB) > 460 + lengthKm) return;
      if (xsecSite.network !== 'NEXRAD') return;
      const normalized = XSEC_PRODUCT_FOR[controlProduct];
      if (!normalized) return;
      setCrossSectionLoading(true);
      setCrossSectionError(null);
      try {
        const response = await fetch('/api/radar/cross-section', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          cache: 'no-store',
          body: JSON.stringify({
            site: xsecSite.radarId || xsecSite.id,
            product: normalized,
            tilt: controlTilt,
            start: { lon: pending.a[0], lat: pending.a[1] },
            end: { lon: pending.b[0], lat: pending.b[1] },
            columns: 150,
          }),
        });
        const payload = await response.json();
        if (!response.ok) throw new Error(payload?.error || `Cross-section request failed (HTTP ${response.status}).`);
        if (!Array.isArray(payload?.sweeps) || !payload.sweeps.length) throw new Error('The live radar volume returned no elevation sweeps for this transect.');
        setCrossSectionResult(payload as LiveCrossSectionResult);
      } catch (error) {
        setCrossSectionError(error instanceof Error ? error.message : 'Unable to update cross section.');
      } finally {
        setCrossSectionLoading(false);
      }
    }, 250);
  }, [crossSectionLine, controlProduct, controlTilt, controlSiteId, currentSite]);

  /** Live transect readout while the operator moves between clicks. */
  const crossSectionPreview = useCallback((point: [number, number] | null, startPoint?: [number, number] | null) => {
    const start = startPoint ?? null;
    if (!point || !start) {
      setCrossSectionPreviewInfo(null);
      return;
    }
    setCrossSectionPreviewInfo({
      lengthKm: distanceMeters([start[0], start[1]], [point[0], point[1]]) / 1000,
      bearingDegrees: (Math.atan2(point[0] - start[0], point[1] - start[1]) * 180 / Math.PI + 360) % 360,
    });
  }, []);

  // Independent surface layers share one canonical station feed. ASOS remains
  // a strict subset of genuine METAR reports; unavailable networks never render
  // placeholder stations.
  const lastSurfaceFetchRef = useRef<{ lat: number; lon: number; zoom: number; at: number; signature: string } | null>(null);
  useEffect(() => {
    const observationsMaster = surfaceLayers.observations;
    const requested: Record<SurfaceLayerId, boolean> = {
      observations: observationsMaster,
      metar: observationsMaster || surfaceLayers.metar || (openPanel === 'METAR' && surfaceSource === 'metar'),
      aviation: observationsMaster || surfaceLayers.aviation || (openPanel === 'ASOS' || (openPanel === 'METAR' && surfaceSource === 'asos')),
      mesonet: observationsMaster || surfaceLayers.mesonet,
      pws: observationsMaster || surfaceLayers.pws,
      buoy: observationsMaster || surfaceLayers.buoy,
      marine: observationsMaster || surfaceLayers.marine,
    };
    const active = Object.values(requested).some(Boolean) || openPanel === 'Surface';
    if (!active) return;
    let cancelled = false;
    const load = async () => {
      if (!isPageVisible()) return;
      // Observations are bbox-scoped. Refetching all six networks on every
      // moveend made panning expensive. Only fetch when the viewport crosses a
      // zoom-scaled coverage bucket, when a layer/source changes, or when the
      // periodic poll is due.
      const signature = JSON.stringify({ requested, openPanel, surfaceSource });
      const previous = lastSurfaceFetchRef.current;
      const configChanged = !previous || previous.signature !== signature;
      const cell = Math.max(0.02, Math.min(2, Math.pow(2, 7 - mapCenter.zoom)));
      const movedEnough = !previous
        || Math.abs(previous.zoom - mapCenter.zoom) >= 0.5
        || Math.abs(previous.lat - mapCenter.lat) >= cell
        || Math.abs(previous.lon - mapCenter.lon) >= cell;
      const pollDue = !previous || Date.now() - previous.at >= 180_000;
      if (!configChanged && !movedEnough && !pollDue) return;
      lastSurfaceFetchRef.current = {
        lat: mapCenter.lat,
        lon: mapCenter.lon,
        zoom: mapCenter.zoom,
        at: Date.now(),
        signature,
      };
      setSurfaceStatus('loading');
      setSurfaceError(null);
      const bbox = observationBbox(mapCenter.lat, mapCenter.lon, mapCenter.zoom);
      const queries: Array<{ layer: SurfaceLayerId; network: string; url: string }> = [];
      if (requested.metar) queries.push({ layer: 'metar', network: 'metar', url: `/api/metar/geojson?${new URLSearchParams({ bbox, hours: '3', source: 'metar' })}` });
      if (requested.aviation) queries.push({ layer: 'aviation', network: 'asos', url: `/api/asos/geojson?${new URLSearchParams({ bbox, hours: '3' })}` });
      if (requested.aviation) queries.push({ layer: 'aviation', network: 'awos', url: `/api/surface/awos?${new URLSearchParams({ bbox, network: DEFAULT_AWOS_NETWORK })}` });
      if (requested.mesonet) queries.push({ layer: 'mesonet', network: 'mesonet', url: `/api/surface/mesonet?${new URLSearchParams({ bbox, network: DEFAULT_MESONET_NETWORK })}` });
      if (requested.pws) queries.push({ layer: 'pws', network: 'pws', url: `/api/surface/pws?${new URLSearchParams({ bbox })}` });
      if (requested.buoy) queries.push({ layer: 'buoy', network: 'buoy', url: `/api/surface/buoy?${new URLSearchParams({ bbox })}` });
      if (requested.marine) queries.push({ layer: 'marine', network: 'marine', url: `/api/surface/marine?${new URLSearchParams({ bbox })}` });

      const settled = await Promise.allSettled(queries.map(async (query) => {
        const res = await fetch(query.url, { cache: 'no-store' });
        const data = await res.json().catch(() => ({}));
        return { query, res, data };
      }));
      if (cancelled) return;

      const features: any[] = [];
      const counts: Record<SurfaceLayerId, number> = { observations: 0, metar: 0, aviation: 0, mesonet: 0, pws: 0, buoy: 0, marine: 0 };
      const statuses: Record<SurfaceLayerId, SurfaceLayerStatus> = {
        observations: 'idle',
        metar: requested.metar ? 'loading' : 'idle',
        aviation: requested.aviation ? 'loading' : 'idle',
        mesonet: requested.mesonet ? 'loading' : 'unavailable',
        pws: requested.pws ? 'loading' : 'unavailable',
        buoy: requested.buoy ? 'loading' : 'unavailable',
        marine: requested.marine ? 'loading' : 'unavailable',
      };
      const errors: Partial<Record<SurfaceLayerId, string>> = {};
      settled.forEach((item, index) => {
        if (item.status === 'rejected') {
          statuses[queries[index].layer] = 'error';
          errors[queries[index].layer] = 'Surface observation request failed';
          return;
        }
        const { query, res, data } = item.value;
        if (!res.ok) {
          const message = String(data?.error || `HTTP ${res.status}`);
          statuses[query.layer] = res.status === 404 ? 'unavailable' : 'error';
          if (res.status !== 404) errors[query.layer] = message;
          return;
        }
        const layerFeatures = Array.isArray(data?.features) ? data.features : [];
        for (const feature of layerFeatures) {
          features.push({
            ...feature,
            properties: {
              ...(feature?.properties || {}),
              surfaceLayer: query.layer,
              surfaceNetwork: query.network,
              sourceLabel: data?._meta?.sourceLabel || data?.source || query.layer.toUpperCase(),
              sourceUrl: data?._meta?.source || null,
            },
          });
        }
        // Phase 21C fix: the ASOS and AWOS queries both target the Aviation
        // layer, so the second reply used to overwrite the first count. Both
        // are accumulated and both are marked ready.
        counts[query.layer] += layerFeatures.length;
        statuses[query.layer] = 'ready';
      });
      setSurfaceLayerStatus(statuses);
      setSurfaceLayerCounts(counts);
      setSurfaceLayerErrors(errors);
      setSurfaceGeoJson({ type: 'FeatureCollection', features });
      const errorList = Object.values(errors);
      setSurfaceStatus(errorList.length ? 'error' : 'ready');
      setSurfaceError(errorList.length ? errorList[0] || 'Surface observations unavailable' : null);
    };
    const start = window.setTimeout(load, 300);
    const poll = window.setInterval(load, 180_000);
    return () => {
      cancelled = true;
      window.clearTimeout(start);
      window.clearInterval(poll);
    };
  }, [surfaceLayers, openPanel, surfaceSource, mapCenter.lat, mapCenter.lon, mapCenter.zoom]);

  const surfaceStationPlots = useMemo<StationPlot[]>(
    () => normalizeStationPlots(surfaceGeoJson, { layer: 'metar', network: 'metar', sourceLabel: 'Real surface observation' }),
    [surfaceGeoJson]
  );
  const focusSurfaceStation = useCallback((station: StationPlot) => {
    setSelectedStation(station);
    setFocusTarget({ lat: station.lat, lon: station.lon, zoom: Math.max(8, mapCenter.zoom), ts: Date.now() });
  }, [mapCenter.zoom]);
  const toggleSurfaceLayer = useCallback((layer: SurfaceLayerId, enabled: boolean) => {
    if (layer === 'observations') {
      setSurfaceLayers((prev) => {
        const next: Record<SurfaceLayerId, boolean> = { ...prev, observations: enabled };
        if (enabled) {
          next.metar = true;
          next.aviation = true;
          next.mesonet = true;
          next.pws = true;
          next.buoy = true;
          next.marine = true;
        }
        return next;
      });
      return;
    }
    setSurfaceLayers((prev) => ({ ...prev, [layer]: enabled }));
    if (layer === 'metar') setShowMetars(enabled);
  }, []);

  const paneProps = {
    radarSite,
    tilt,
    maxRefWindow,
    basemap,
    spcDay,
    spcHazard,
    outlookProduct,
    outlookOpacity,
    radarOpacity,
    smoothing,
    clutterFloorDbz,
    radarFade,
    // Phase 25B bug fix: the map must render the EFFECTIVE (per-product/group)
    // table, not the global fallback — paneProps previously passed the global
    // `colorTable`, so divergent per-product assignments never reached tiles.
    colorTable: effectiveColorTable,
    // Phase 24B: stops of a selected imported palette travel with the frames
    // request so the map renders the operator's own table.
    paletteStops: selectedCustomPalette?.stops ?? null,
    paletteFamily: paletteFamilyForProduct(activeProduct),
    showRangeRings,
    showRadarPills,
    showLightning,
    showLSR,
    showMetars: mapObservations.metar,
    surfaceLayers: mapObservations,
    surfaceGeoJson,
    cameraGeoJson: showCameras ? (() => {
      const feats = Array.isArray(cameraGeoJson?.features) ? cameraGeoJson.features : [];
      if (!cameraTypeFilter) return cameraGeoJson;
      return {
        ...cameraGeoJson,
        features: feats.filter((f: any) => (f.properties?.cameraType || null) === cameraTypeFilter),
      };
    })() : undefined,
    onCameraChange: (next: { lat: number; lon: number; zoom: number }) => setMapCenter((prev) => (
      Math.abs(prev.lat - next.lat) < 1e-6
      && Math.abs(prev.lon - next.lon) < 1e-6
      && Math.abs(prev.zoom - next.zoom) < 1e-6
        ? prev
        : next
    )),
    // Phase 18A: optional auto radar selection. When enabled, panning the map
    // moves the selected radar to the one nearest the viewport center.
    // Phase 24B: the switch is gated by the auto-radar policy (metro stability
    // and camera settle), because Phase 24A measured the previous ungated
    // behaviour as a site change on 23 of 24 drags when zoomed out.
    onAutoRadarSelection: (lat: number, lon: number) => {
      // Phase 24C: smart ownership + hysteresis + settle. The policy owns the
      // lock/metro-stability/settle rules so a metro drag (DFW/OKC/Chicago)
      // cannot thrash the addressed radar; explicit actions bypass this path.
      if (!autoRadarRef.current || radarLockedRef.current) return;
      // Auto-handoff owns the NEXRAD network. TDWRs are short-range/metro and
      // would thrash handoff in DFW/OKC/Chicago; manual TDWR selection is still
      // explicit. Current distance is measured to the current site (any network).
      const nearest = nearestRadarSite(lat, lon, { network: 'NEXRAD' });
      const currentSite = RADAR_SITES.find((candidate) => candidate.id === radarSiteRef.current) ?? null;
      const decision = decideAutoRadarSite({
        currentSiteId: radarSiteRef.current,
        nearest: nearest ? { siteId: nearest.site.id, distanceKm: nearest.distanceKm } : null,
        currentDistanceKm: currentSite ? haversineKm(lat, lon, currentSite.lat, currentSite.lon) : null,
        nowMs: Date.now(),
        lastSwitchAtMs: lastAutoSwitchAtRef.current,
        locked: radarLockedRef.current,
        enabled: autoRadarRef.current,
      });
      if (decision.action !== 'switch' || !nearest) return;
      lastAutoSwitchAtRef.current = Date.now();
      // Phase 22: the viewport has already told us which radar it needs; start
      // loading it now so the switch does not wait on a cold decode.
      warmRadarSite(nearest.site.id);
      setRadarSite(nearest.site.id);
    },
    showWatches: mapWatches,
    showWarnings: mapWarnings,
    showMCD,
    rotationAnalysis: rotationDetection,
    showSpotters: mapSpotters,
    showSpotterReports: mapReports,
    showStormTracks,
    showHurricanes,
    projectionMode,
    mapPitch,
    modelId,
    modelField,
    modelRun,
    modelForecastHour,
    spotterFilters,
    showFastScan,
    showFlashReflectivity,
    flashRange,
    inspectionMode,
    compositeSource,
    crossSectionMode: crossSectionMode && !expertMode && !quadMode,
    crossSectionLine,
    onCrossSectionComplete: handleCrossSectionComplete,
    onCrossSectionPreview: crossSectionPreview,
    onCrossSectionDrag,
    alertFeatures: mapAlertFeatures,
    alertOutlineThickness: alertSettings.outlineThickness,
    emergencyEffects: alertSettings.emergencyEffects,
    onSelectWarningFromMap: (w: any, lat?: number, lon?: number) => {
      // Phase 18A: clicking a warning polygon performs the full navigation
      // sequence — center, zoom to the polygon, select, and open the warning
      // details. The clicked point is kept as location context so the detail
      // panel can still answer "what matters here" for the exact position.
      const id = String(w?.id || '');
      if (id && styledAlerts.some((a) => a.id === id)) {
        openAlertOnMap(id);
        return;
      }
      // The polygon was not resolvable to a feed alert (e.g. a stale feature):
      // keep the location summary instead of a dead selection.
      if (Number.isFinite(lat) && Number.isFinite(lon)) {
        setSelectedAlertId(null);
        setLocationContext({ lat: lat as number, lon: lon as number, ts: Date.now() });
      }
    },
    onMapContextClick: (lat: number, lon: number, screenX: number, screenY: number, featureType?: 'warning' | 'camera' | 'spotter' | 'storm-report' | 'empty', featureId?: string | null, featureMeta?: any, featureOptions?: Array<{ featureType: 'warning' | 'camera' | 'spotter' | 'storm-report'; featureId: string | null; featureMeta: any }>) => {
      if (skipContextMenuForOutsideClickRef.current) {
        skipContextMenuForOutsideClickRef.current = false;
        return;
      }
      // Only the warning summary panel is shown, and only inside polygons.
      // Outside warning polygons: clear context so no summary panel appears,
      // unless the detail panel is pinned for active warning work.
      if (alertPanelPinned) return;
      setSelectedAlertId(null);
      setLocationContext(null);
      if (alertSettings.sidebarAutoHide && !alertSettings.sidebarPinned) setAlertsOpen(false);

      // Phase 42M-B: context-aware right-click context menu.
      setContextMenu({
        x: screenX,
        y: screenY,
        lat,
        lon,
        open: true,
        featureType: featureType ?? 'empty',
        featureId: featureId ?? null,
        featureMeta: featureMeta ?? null,
        featureOptions: featureOptions ?? [],
      });
    },
    onCursorMove: (lat: number, lon: number) => setCursor({ lat, lon }),
    onSoundingPoint: (lat: number, lon: number) => {
      setAnalysisPoint({ lat, lon });
      setToolMode('none');
      setSoundingPickArmed(false);
    },
    onWeatherInspect: (lat: number, lon: number) => setInspectPoint({ lat, lon, key: Date.now() }),
    modelOverlay: showModelOverlay,
    modelOverlayOpacity: modelOverlayOpacityPct / 100,
    onSelectMcd: (discussion: { number: string; name: string; issueTime: string | null; url: string | null }) => setSelectedMcd(discussion),
    toolDrawings,
    focusTarget,
    onSelectSite: (id: string) => setRadarSite(id),
    // Phase 22: hovering a radar tower pill warms that site before the click.
    onWarmSite: warmRadarSite,
    // Phase 42M-A — boundary preferences passed to RadarMap so the operator's
    // custom border styling is applied to the live map.
    boundaryPrefs,
    onBoundaryPrefsChange: (nextPrefs: {
      showCountryBorders: boolean;
      countryBorderColor: string;
      countryBorderWidth: number;
      countryBorderOpacity: number;
      countryBorderStyle: 'solid' | 'dashed';
      showStateBorders: boolean;
      stateBorderColor: string;
      stateBorderWidth: number;
      stateBorderOpacity: number;
      stateBorderStyle: 'solid' | 'dashed';
      showCountyBorders: boolean;
      countyBorderColor: string;
      countyBorderWidth: number;
      countyBorderOpacity: number;
      countyBorderStyle: 'solid' | 'dashed';
    }) => {
      setBoundaryPrefs({ ...nextPrefs, boundaryPreset: 'custom' });
      try {
        const raw = localStorage.getItem(PREFS_STORAGE_KEY);
        const parsed = raw ? JSON.parse(raw) : {};
        parsed.boundaryPrefs = nextPrefs;
        localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(parsed));
      } catch {}
    },
  } as const;

  const currentPlaybackFrame = playbackFrames[playbackIndex] || null;

  // Selecting a product must not leave a tilt that the frames route rejects.
  // Products with no tilt semantics (national grids, derived fields) keep the
  // persisted value but the UI/banner state explicitly reports "no tilt".
  const selectRadarProduct = (next: string) => {
    const id = String(next);
    setProduct(id as RadarProduct);
    const cap = getRadarCapability(id);
    if (cap && cap.tiltSupport.length > 0 && !cap.tiltSupport.includes(tilt)) {
      setTilt(cap.tiltSupport[0]);
    }
  };

  // Phase 42M-A — border presets. Applies a coordinated set of border
  // styling values for all three border categories.
  const applyBoundaryPreset = (presetId: BoundaryPreset) => {
    const presets: Record<string, BoundaryPresetConfig> = {
      'professional-dark': {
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
        boundaryPreset: 'professional-dark',
      },
      'professional-light': {
        showCountryBorders: true,
        countryBorderColor: '#000000',
        countryBorderWidth: 1.5,
        countryBorderOpacity: 0.8,
        countryBorderStyle: 'solid',
        showStateBorders: true,
        stateBorderColor: '#4A5568',
        stateBorderWidth: 1.0,
        stateBorderOpacity: 0.7,
        stateBorderStyle: 'solid',
        showCountyBorders: false,
        countyBorderColor: '#718096',
        countyBorderWidth: 0.5,
        countyBorderOpacity: 0.4,
        countyBorderStyle: 'dashed',
        boundaryPreset: 'professional-light',
      },
      'satellite-contrast': {
        showCountryBorders: true,
        countryBorderColor: '#FFFFFF',
        countryBorderWidth: 2.5,
        countryBorderOpacity: 1.0,
        countryBorderStyle: 'solid',
        showStateBorders: true,
        stateBorderColor: '#FFEB3B',
        stateBorderWidth: 2.0,
        stateBorderOpacity: 0.9,
        stateBorderStyle: 'solid',
        showCountyBorders: true,
        countyBorderColor: '#E0E0E0',
        countyBorderWidth: 1.0,
        countyBorderOpacity: 0.7,
        countyBorderStyle: 'dashed',
        boundaryPreset: 'satellite-contrast',
      },
      'high-visibility': {
        showCountryBorders: true,
        countryBorderColor: '#FFFF00',
        countryBorderWidth: 3.0,
        countryBorderOpacity: 1.0,
        countryBorderStyle: 'solid',
        showStateBorders: true,
        stateBorderColor: '#00FF00',
        stateBorderWidth: 2.5,
        stateBorderOpacity: 1.0,
        stateBorderStyle: 'solid',
        showCountyBorders: true,
        countyBorderColor: '#00FFFF',
        countyBorderWidth: 1.5,
        countyBorderOpacity: 0.8,
        countyBorderStyle: 'solid',
        boundaryPreset: 'high-visibility',
      },
      custom: boundaryPrefs,
    };
    const preset = presets[presetId];
    if (preset) {
      setBoundaryPrefs(preset);
      try {
        const raw = localStorage.getItem(PREFS_STORAGE_KEY);
        const parsed = raw ? JSON.parse(raw) : {};
        parsed.boundaryPreset = presetId;
        if (presetId !== 'custom') parsed.boundaryPrefs = preset;
        localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(parsed));
      } catch {}
    }
  };

  // Phase 42E: when a custom palette is selected on a non-Level II (IEM)

  // Phase 42E: when a custom palette is selected on a non-Level II (IEM)
  // product, auto-switch to the Level II equivalent so the palette actually
  // changes the radar colors. IEM raster tiles carry baked-in colors that
  // cannot be re-colored server-side; only Level II tiles honor custom palettes.
  useEffect(() => {
    const isCustom = customPalettes.some((entry) => entry.id === effectiveColorTable);
    if (isCustom && !isLevel2Product(controlProduct)) {
      const l2Product = level2EquivalentForProduct(controlProduct);
      if (l2Product) selectRadarProduct(l2Product as RadarProduct);
    }
  }, [effectiveColorTable, controlProduct, customPalettes, selectRadarProduct]);

  // Composite selections are stored in their own workspace slot.
  const selectCompositeProduct = (next: string) => {
    const id = String(next);
    if (!isCompositeProduct(id)) return;
    setCompositeProduct(id as RadarProduct);
  };

  const goToSettingsSection = (id: string) => {
    setSettingsSection(id);
    try { window.localStorage.setItem('mesovortex_settings_section_v1', id); } catch {}
    requestAnimationFrame(() => {
      document.getElementById(`settings-section-${id}`)?.scrollIntoView({ block: 'start', behavior: 'smooth' });
    });
  };

  useEffect(() => {
    if (openPanel !== 'Settings') return;
    requestAnimationFrame(() => {
      document.getElementById(`settings-section-${settingsSection}`)?.scrollIntoView({ block: 'start' });
    });
  }, [openPanel, settingsSection]);

  const parseLatLon = (q: string): { lat: number; lon: number } | null => {
    const m = q.trim().match(/^\s*(-?\d{1,2}(?:\.\d+)?)\s*[,\s]\s*(-?\d{1,3}(?:\.\d+)?)\s*$/);
    if (!m) return null;
    const lat = Number(m[1]); const lon = Number(m[2]);
    if (lat < -90 || lat > 90 || lon < -180 || lon > 180) return null;
    return { lat, lon };
  };

  const downloadBlob = (blob: Blob, name: string) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = name; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  };

  const exportMapPng = async () => {
    setExportBusy(true);
    setExportStatus('');
    try {
      const canvas = document.querySelector('.maplibregl-canvas') as HTMLCanvasElement | null;
      if (!canvas) throw new Error('Map canvas not found.');
      const stamp = new Date().toISOString().replace(/[:.]/g, '-');
      const blob: Blob | null = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
      if (!blob) throw new Error('Canvas export unavailable (possibly CORS-tainted tiles). No fake export generated.');
      downloadBlob(blob, `mesovortexwx-${stamp}.png`);
      setExportStatus('PNG exported from current map canvas. Includes only currently rendered real pixels.');
    } catch (e: any) {
      setExportStatus(`DATA UNAVAILABLE - PNG export failed: ${String(e?.message || e)}`);
    } finally {
      setExportBusy(false);
    }
  };

  const exportMapGif = async () => {
    setExportBusy(true);
    setExportStatus('');
    try {
      // Honest export: capture real currently-rendered frames only. No fabricated/interpolated frames.
      const canvas = document.querySelector('.maplibregl-canvas') as HTMLCanvasElement | null;
      if (!canvas) throw new Error('Map canvas not found.');
      const frames: Blob[] = [];
      const frameCount = Math.max(2, Math.min(12, playbackFrames.length > 1 ? Math.min(playbackFrames.length, 12) : 4));
      for (let i = 0; i < frameCount; i++) {
        if (playbackFrames.length > 1) setPlaybackIndex(i % playbackFrames.length);
        await new Promise((r) => setTimeout(r, 450));
        const b: Blob | null = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
        if (!b) throw new Error('Frame capture unavailable (possibly CORS-tainted). No fake GIF generated.');
        frames.push(b);
      }
      // Without a verified GIF encoder dependency, export an honest frame bundle as individual PNGs is not ideal;
      // instead fail explicitly rather than producing a fake GIF.
      throw new Error('Animated GIF encoding is not verified in this build (no trusted encoder wired). Real PNG frames were capturable; no fake GIF generated.');
    } catch (e: any) {
      setExportStatus(`DATA UNAVAILABLE - GIF export: ${String(e?.message || e)}`);
    } finally {
      setExportBusy(false);
    }
  };

  const runSearch = async (q: string) => {
    const query = q.trim();
    setSearchQuery(q);
    if (!query) { setSearchResults([]); return; }
    setSearchBusy(true);
    try {
      const results: Array<{label:string;type:string;lat?:number;lon?:number;siteId?:string}> = [];
      const ll = parseLatLon(query);
      if (ll) results.push({ label: `${ll.lat.toFixed(4)}, ${ll.lon.toFixed(4)}`, type: 'Lat/Lon', lat: ll.lat, lon: ll.lon });
      const ql = query.toLowerCase();
      for (const s of RADAR_SITES) {
        if (s.id.toLowerCase().includes(ql) || s.radarId.toLowerCase().includes(ql) || s.name.toLowerCase().includes(ql)) {
          results.push({ label: `${s.id} — ${s.name}`, type: 'Radar Site', lat: s.lat, lon: s.lon, siteId: s.id });
        }
        if (results.length >= 8) break;
      }
      const token = process.env.NEXT_PUBLIC_MAPBOX_TOKEN || (window as any).__MAPBOX_TOKEN__ || '';
      let placeResults = 0;
      if (token && query.length >= 2) {
        try {
          const types = 'place,postcode,address,poi,district,region,locality';
          const url = `https://api.mapbox.com/geocoding/v5/mapbox.places/${encodeURIComponent(query)}.json?access_token=${token}&autocomplete=true&limit=6&types=${types}&country=US,CA,MX`;
          const res = await fetch(url);
          if (res.ok) {
            const data = await res.json();
            for (const f of (data.features || [])) {
              const placeType = Array.isArray(f.place_type) ? f.place_type[0] : 'place';
              const typeLabel = placeType === 'postcode' ? 'ZIP/Postal'
                : placeType === 'poi' ? 'Airport/POI'
                : placeType === 'region' ? 'State/Region'
                : placeType === 'district' || placeType === 'locality' ? 'County/Locality'
                : 'City/Place';
              const [lon, lat] = f.center || [];
              if (typeof lat === 'number' && typeof lon === 'number') {
                results.push({ label: f.place_name || f.text || query, type: typeLabel, lat, lon });
                placeResults += 1;
              }
            }
          }
        } catch { /* fall through to the keyless geocoder */ }
      }
      // Phase 34: keyless fallback so ZIP / city / county / airport searches
      // resolve with no Mapbox token (and when a configured token fails).
      if (placeResults === 0 && query.length >= 2) {
        try {
          const res = await fetch(`/api/geocode?q=${encodeURIComponent(query)}`, { cache: 'no-store' });
          if (res.ok) {
            const data = await res.json();
            for (const r of (data.results || [])) {
              if (typeof r?.lat === 'number' && typeof r?.lon === 'number') {
                results.push({ label: r.label, type: r.type || 'City/Place', lat: r.lat, lon: r.lon });
              }
            }
          }
        } catch { /* radar-site matches still render */ }
      }
      const seen = new Set<string>();
      const deduped = results.filter(r => { const k = `${r.type}|${r.label}`; if (seen.has(k)) return false; seen.add(k); return true; }).slice(0, 12);
      setSearchResults(deduped);
    } catch {
      setSearchResults([]);
    } finally { setSearchBusy(false); }
  };

  const handleSearchSelect = (r: {label:string;type:string;lat?:number;lon?:number;siteId?:string}) => {
    if (r.siteId) setRadarSite(r.siteId);
    if (typeof r.lat === 'number' && typeof r.lon === 'number') {
      setFocusTarget({ lat: r.lat, lon: r.lon, zoom: r.type === 'Radar Site' ? 8 : r.type === 'State/Region' ? 6 : r.type === 'County/Locality' ? 9 : 10, ts: Date.now() });
    }
    setSearchOpen(false);
    setSearchQuery('');
    setSearchResults([]);
  };

  const renderPane = (
    paneMode: PaneMode,
    paneProduct: RadarProduct,
    paneSatelliteSelection: SatelliteSelection,
    paneId: string,
    syncGroup: string | null,
    onModeChange?: (mode: PaneMode) => void,
    onProductChange?: (product: RadarProduct) => void,
    onSatelliteSelectionChange?: (selection: SatelliteSelection) => void,
    compact = false,
    /**
     * Phase 18E per-pane overrides. A pane that supplies these renders its own
     * tilt, radar site, model and opacity instead of the workstation globals,
     * which is what makes expert panes independent.
     */
    paneLayout?: {
      tilt?: string;
      radarSite?: string;
      modelId?: string;
      modelField?: string;
      radarOpacity?: number;
      /** Phase 21: per-pane outlook selection so two Outlooks panes can differ. */
      outlookProduct?: string;
      outlookOpacity?: number;
      spcDay?: string;
      onOutlookProduct?: (id: string) => void;
      onSpcDay?: (day: string) => void;
      /** Phase 30B: per-pane satellite/model layering. */
      satelliteOverlay?: boolean;
      modelOverlay?: boolean;
      onSatelliteOverlay?: (value: boolean) => void;
      onModelOverlay?: (value: boolean) => void;
      /** A–D pane label shown on the pane badge. */
      label?: string;
      /** True when this pane is the one the control bar is addressing. */
      focused?: boolean;
      onFocus?: () => void;
    }
  ) => {
    // A pane labelled Composite must render the composite workspace product,
    // never the single-site radar product shared by the other panes.
    const effectiveProduct: RadarProduct = paneMode === 'Composite' ? compositeProduct : paneProduct;
    const paneTilt = paneLayout?.tilt ?? tilt;
    const paneSite = paneLayout?.radarSite ?? radarSite;
    const paneModelId = paneLayout?.modelId ?? modelId;
    const paneModelField = paneLayout?.modelField ?? modelField;
    const paneOpacity = paneLayout?.radarOpacity ?? radarOpacity;
    const paneOutlookProduct = paneLayout?.outlookProduct ?? outlookProduct;
    const paneOutlookOpacity = paneLayout?.outlookOpacity ?? outlookOpacity;
    const paneSpcDay = paneLayout?.spcDay ?? spcDay;
    const paneSatelliteOverlay = paneLayout?.satelliteOverlay ?? showSatelliteOverlay;
    const paneModelOverlay = paneLayout?.modelOverlay ?? showModelOverlay;
    const paneLabel = paneLayout?.label ?? paneId;
    return (
    <div className="relative h-full w-full min-h-0 min-w-0 overflow-hidden" data-pane-id={paneId} data-pane-mode={paneMode}>
      <div className="pointer-events-none absolute left-3 top-3 z-30 flex flex-wrap items-center gap-2">
        <div className="rounded-lg border border-slate-700 bg-[#0b1220] px-2.5 py-1 text-[10px] font-black uppercase tracking-wider text-sky-300 shadow-xl" data-pane-badge={paneLabel}>
          {paneMode}
        </div>
        {paneMode === 'Radar' && (
          <div className="rounded-lg border border-slate-700 bg-[#0b1220] px-2.5 py-1 text-[10px] font-bold text-slate-200 shadow-xl">
            {effectiveProduct.toUpperCase()} · {RADAR_SITES.find((s) => s.id === paneSite || s.radarId === paneSite)?.network === 'TDWR' ? 'TDWR FIXED' : getRadarCapability(effectiveProduct)?.tiltSupport.length ? `${paneTilt}°` : 'NO TILT'}
          </div>
        )}
        {paneMode === 'Satellite' && (
          <div className="rounded-lg border border-slate-700 bg-[#0b1220] px-2.5 py-1 text-[10px] font-bold text-slate-200 shadow-xl">
            {getSatelliteProductDef(paneSatelliteSelection.productId).shortLabel}
          </div>
        )}
        {paneMode === 'Models' && (
          <div className="rounded-lg border border-slate-700 bg-[#0b1220] px-2.5 py-1 text-[10px] font-bold text-slate-200 shadow-xl">
            {(getModelById(paneModelId)?.name || paneModelId).split('(')[0].trim()} · {(getModelById(paneModelId)?.fields.find((f) => f.id === paneModelField) ?? activeModelField).label}{(getModelById(paneModelId)?.fields.find((f) => f.id === paneModelField) ?? activeModelField).status !== 'READY_NOW' ? ' · DATA UNAVAILABLE' : ''}
          </div>
        )}
        {paneMode === 'Lightning' && (
          <div className="rounded-lg border border-slate-700 bg-[#0b1220] px-2.5 py-1 text-[10px] font-bold text-amber-200 shadow-xl">
            FLASH LOCATIONS · DENSITY · 5 MIN
          </div>
        )}
        {paneMode === 'Outlooks' && (
          <div className="rounded-lg border border-slate-700 bg-[#0b1220] px-2.5 py-1 text-[10px] font-bold text-amber-100 shadow-xl">
            {getOutlookProduct(paneOutlookProduct as OutlookProductId).label} · {paneSpcDay}
          </div>
        )}
        {isPlaying && timelineLoopAvailable && (
          <div className="rounded-lg border border-slate-700 bg-[#0b1220] px-2.5 py-1 text-[10px] font-bold text-amber-300 shadow-xl">
            {currentPlaybackFrame?.label || 'PLAYBACK'}
          </div>
        )}
      </div>

      {onModeChange && (
        <div className={`absolute left-2 ${compact ? 'top-9' : 'top-10'} z-20 flex max-w-[calc(100%-1rem)] flex-wrap items-center gap-0.5 rounded-lg border border-slate-700/70 bg-slate-950/75 p-0.5 shadow-lg`} data-pane-modes={paneLabel}>
          {PANE_MODES.map((modeOption) => {
            const active = modeOption === paneMode;
            return (
              <button
                key={modeOption}
                type="button"
                onClick={() => onModeChange(modeOption)}
                className={`rounded-md px-1.5 py-0.5 text-[10px] font-bold transition ${active ? 'bg-cyan-500 text-slate-950' : 'text-slate-400 hover:bg-slate-800 hover:text-white'}`}
              >
                {modeOption}
              </button>
            );
          })}
          {onProductChange && paneMode === 'Radar' && (
            <select value={paneProduct} onChange={(e) => onProductChange(e.target.value as RadarProduct)} className="ml-0.5 rounded border border-slate-700 bg-slate-900 px-1 py-0.5 text-[10px] font-bold text-slate-200 outline-none" aria-label={`Pane ${paneId} product`}>
              <option value="ref">REF</option><option value="vel">VEL</option><option value="srvel">SRV</option><option value="cc">CC</option><option value="zdr">ZDR</option><option value="kdp">KDP</option>
            </select>
          )}
          {/* Phase 30B: independent per-pane meteorological layers. */}
          {paneMode !== 'Satellite' && paneMode !== 'Models' && (
            <>
              <button
                type="button"
                data-pane-layer="satellite"
                aria-pressed={paneSatelliteOverlay}
                onClick={() => paneLayout?.onSatelliteOverlay?.(!paneSatelliteOverlay)}
                className={`rounded-md px-1.5 py-0.5 text-[10px] font-bold transition ${paneSatelliteOverlay ? 'bg-cyan-500/80 text-slate-950' : 'text-slate-400 hover:bg-slate-800 hover:text-white'}`}
                title="Satellite imagery layered over this pane's radar"
              >
                SAT
              </button>
              <button
                type="button"
                data-pane-layer="model"
                aria-pressed={paneModelOverlay}
                onClick={() => paneLayout?.onModelOverlay?.(!paneModelOverlay)}
                className={`rounded-md px-1.5 py-0.5 text-[10px] font-bold transition ${paneModelOverlay ? 'bg-cyan-500/80 text-slate-950' : 'text-slate-400 hover:bg-slate-800 hover:text-white'}`}
                title="Current model field layered over this pane's radar"
              >
                MDL
              </button>
            </>
          )}
          {/* Phase 21: an Outlooks pane carries its own outlook product and day, so
              Day 1 convective and ERO can sit in two panes without either one
              rewriting the other. */}
          {paneMode === 'Outlooks' && (
            <>
              <select
                value={paneOutlookProduct}
                onChange={(e) => (paneLayout?.onOutlookProduct ?? ((id: string) => setOutlookProduct(id as OutlookProductId)))(e.target.value)}
                className="ml-0.5 rounded border border-amber-700/70 bg-slate-900 px-1 py-0.5 text-[10px] font-bold text-amber-100 outline-none"
                aria-label={`Pane ${paneId} outlook product`}
                data-pane-outlook-product={paneLabel}
              >
                {OUTLOOK_PRODUCTS.map((op) => (
                  <option key={op.id} value={op.id}>{op.shortLabel}</option>
                ))}
              </select>
              {(['Day 1', 'Day 2', 'Day 3'] as const).map((day) => (
                <button
                  key={day}
                  type="button"
                  onClick={() => (paneLayout?.onSpcDay ?? ((d: string) => setSpcDay(d)))(day)}
                  className={`rounded-md px-1.5 py-0.5 text-[10px] font-bold transition ${paneSpcDay === day ? 'bg-amber-400 text-slate-950' : 'text-slate-400 hover:bg-slate-800 hover:text-white'}`}
                >
                  {day.replace('Day ', 'D')}
                </button>
              ))}
            </>
          )}
        </div>
      )}

      {paneMode === '3D Radar' ? (
        <VolumetricRadar
          siteId={paneSite}
          onExit={() => { setTab('Radar'); }}
          onSlice={openCrossSectionFrom3D}
        />
      ) : (
        <RadarMap
          {...paneProps}
          radarSite={paneSite}
          tilt={paneTilt}
          radarOpacity={paneOpacity}
          modelId={paneModelId}
          modelField={paneModelField}
          outlookProduct={paneOutlookProduct}
          outlookOpacity={paneOutlookOpacity}
          spcDay={paneSpcDay}
          mode={paneMode}
          product={effectiveProduct}
          satelliteSelection={paneSatelliteSelection}
          showSatelliteOverlay={paneSatelliteOverlay}
          satelliteOverlayOpacity={satelliteOverlayOpacity}
          modelOverlay={paneModelOverlay}
          modelOverlayOpacity={modelOverlayOpacityPct / 100}
          syncGroup={null}
          playbackIndex={playbackIndex}
          playbackActive={isPlaying && timelineLoopAvailable}
          toolMode={toolMode}
          toolRevision={toolRevision}
          onToolMeasurementsChange={setToolMeasurements}
          onToolDrawingsChange={setToolDrawings}
          onToolModeChange={setToolMode}
          onPaneActivate={paneLayout?.onFocus}
          onOpen3D={(state: string) => { setCamera3DState(state); setCamera3DOpen(true); }}
          onRecoverProduct={(nextProduct: string) => selectRadarProduct(nextProduct)}
        />
      )}
    </div>
    );
  };

  /* Phase 21: every pane-mode question is answered from the pane list itself,
     so a 3rd or 4th pane is never ignored. */
  const visiblePaneModes: PaneMode[] = quadMode
    ? quadPanes.map((p) => p.mode)
    : expertMode
      ? expertPanes.slice(0, expertPaneCount).map((p) => p.mode)
      : [tab as PaneMode];

  const activePaneLabel = quadMode
    ? `Quad: ${quadPanes.map((p) => (p.mode === 'Radar' ? p.product.toUpperCase() : p.mode)).join(' / ')}`
    : expertMode
      ? expertPanes.slice(0, expertPaneCount).map((p) => `${EXPERT_PANE_LABELS[p.id]}:${p.mode}`).join(' + ')
      : tab;

  const hasSatellitePane = visiblePaneModes.includes('Satellite');
  const hasModelsPane = visiblePaneModes.includes('Models');
  const hasLightningPane = visiblePaneModes.includes('Lightning');
  const hasOutlookPane = visiblePaneModes.includes('Outlooks');

  const activeSatSel = normalizeSatelliteSelection(satelliteSelection);
  const activeSatDef = getSatelliteProductDef(activeSatSel.productId);
  const activeModel = getModelById(modelId) || MODEL_CATALOG[0];
  const activeModelField = activeModel.fields.find(f => f.id === modelField) || activeModel.fields[0];
  const activeOutlookProduct = getOutlookProduct(outlookProduct);
  const activeOutlookDay = activeOutlookProduct.days.length
    ? `Day ${normalizeOutlookDay(outlookProduct, spcDay)}`
    : 'Current';

  const activeProductLabel = quadMode
    ? quadPanes.map(p => p.mode === 'Radar' ? p.product.toUpperCase() : p.mode).join(' / ')
    : expertMode
      ? expertPanes.slice(0, expertPaneCount).map(p => p.mode === 'Radar' ? p.product.toUpperCase() : p.mode).join(' + ')
      : tab === 'Radar' || tab === 'Composite' ? activeProduct : tab;
  const bannerProduct = activeProduct;

  if (!hydrated) {
    // Phase 37C P0: the static shell is watched by an inline bootstrap script
    // in app/layout.tsx (mesovortex-hydration-watchdog). That script runs even
    // when every JavaScript chunk fails to load — server down under a
    // service-worker-controlled tab, or a stale/broken chunk — and explains
    // what happened with recovery actions instead of "Loading workspace…"
    // forever. Keep the data-hydration-shell marker: it is the watchdog's
    // signal that React has not taken over yet.
    return (
      <div data-hydration-shell="true" className="relative flex h-screen w-screen items-center justify-center bg-[#0b1220] font-sans text-slate-200">
        <div className="text-center">
          <div className="text-sm font-bold tracking-wide">MesoVortexWX</div>
          <div className="mt-1 text-xs text-slate-400">Loading workspace…</div>
        </div>
      </div>
    );
  }

  /**
   * Phase 42F: right-click context menu for the map.
   * Offers point sounding, location inspect, Storm X-Ray, and copy coordinates.
   */
  // Phase 42M-B — context-aware map interaction menu.
  // Renders different actions based on the feature type that was right-clicked:
  // empty map, warning, camera, spotter, or storm report.
  function MapContextMenu({
    lat,
    lon,
    x,
    y,
    onClose,
    onPointSounding,
    onInspectLocation,
    onOpenStormXRay,
    onCopyCoordinates,
    onSelectWarningRef,
    setCameraModal,
    setCameraModalOpen,
    setSpotterReportModal,
    setSpotterReportOpen,
    setStormReportMeta,
    setStormReportOpen,
    featureType,
    featureId,
    featureMeta,
    featureOptions,
    onSelectFeature,
  }: {
    lat: number;
    lon: number;
    x: number;
    y: number;
    onClose: () => void;
    onPointSounding: () => void;
    onInspectLocation: () => void;
    onOpenStormXRay: () => void;
    onCopyCoordinates: () => void;
    onSelectWarningRef: React.MutableRefObject<((w: any, lat?: number, lon?: number) => void) | null>;
    setCameraModal: (camera: CameraProperties) => void;
    setCameraModalOpen: (open: boolean) => void;
    setSpotterReportModal: (report: { lat: number; lon: number }) => void;
    setSpotterReportOpen: (open: boolean) => void;
    setStormReportMeta: (meta: any) => void;
    setStormReportOpen: (open: boolean) => void;
    featureType: 'warning' | 'camera' | 'spotter' | 'storm-report' | 'empty';
    featureId: string | null;
    featureMeta: any;
    featureOptions: Array<{ featureType: 'warning' | 'camera' | 'spotter' | 'storm-report'; featureId: string | null; featureMeta: any }>;
    onSelectFeature: (feature: { featureType: 'warning' | 'camera' | 'spotter' | 'storm-report'; featureId: string | null; featureMeta: any }) => void;
  }) {
    const meta = featureMeta || {};
    const isWarning = featureType === 'warning';
    const isCamera = featureType === 'camera';
    const isSpotter = featureType === 'spotter';
    const isStormReport = featureType === 'storm-report';
    const isEmpty = featureType === 'empty';

    // Phase 42M-B-9: clamp menu position into the viewport so it never
    // extends beyond the right or bottom edge.
    const menuX = Math.max(8, Math.min(window.innerWidth - 230, x));
    const menuHeight = featureOptions.length > 1 ? 440 : 320;
    const menuY = Math.max(8, Math.min(window.innerHeight - menuHeight, y));

    const closeAnd = (fn: () => void) => () => {
      onClose();
      fn();
    };

    return (
      <div
        data-testid="map-context-menu"
        className="fixed z-[100] bg-[#0b1220] border border-slate-700 rounded-xl shadow-2xl p-1 text-[11px] font-mono text-slate-200"
        style={{ top: menuY, left: menuX }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-3 py-1.5 border-b border-slate-800 mb-1">
          <span className="text-[9px] text-slate-500 uppercase tracking-wider">
            {isEmpty ? 'Map location' : featureType.charAt(0).toUpperCase() + featureType.slice(1)}
          </span>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-white"
            aria-label="Close context menu"
          >
            ✕
          </button>
        </div>
        <div className="px-2 text-[10px] text-slate-400 mb-2">
          {lat.toFixed(4)}°N, {Math.abs(lon).toFixed(4)}°{lon < 0 ? 'W' : 'E'}
        </div>

        {featureOptions.length > 1 && (
          <div className="mb-1 border-b border-slate-800 px-1 pb-1" aria-label="Overlapping map features">
            <div className="px-2 py-1 text-[9px] uppercase tracking-wider text-amber-300">Overlapping features · select one</div>
            {featureOptions.map((option, index) => {
              const optionMeta = option.featureMeta || {};
              const label = optionMeta.name || optionMeta.reportType || optionMeta.event || optionMeta.location || option.featureId || `${option.featureType} ${index + 1}`;
              const selected = option.featureType === featureType && option.featureId === featureId;
              return (
                <button
                  key={`${option.featureType}:${option.featureId ?? index}`}
                  type="button"
                  aria-pressed={selected}
                  data-testid="context-feature-option"
                  onClick={() => onSelectFeature(option)}
                  className={`block w-full truncate rounded px-2 py-1 text-left transition ${selected ? 'bg-sky-900/60 text-sky-100' : 'text-slate-300 hover:bg-slate-800'}`}
                >
                  <span className="mr-1 text-[9px] uppercase text-slate-500">{option.featureType}</span>{String(label)}
                </button>
              );
            })}
          </div>
        )}

        {/* Phase 42M-B-2: Empty map right-click actions */}
        {isEmpty && (
          <>
            <button
              type="button"
              onClick={() => { onClose(); onPointSounding(); }}
              className="w-full text-left px-3 py-2 text-left hover:bg-slate-800 hover:text-cyan-200 transition border-b border-slate-800/50"
            >
              <span className="text-sky-400">📊</span> Get Point Sounding
            </button>
            <button
              type="button"
              onClick={() => { onClose(); onInspectLocation(); }}
              className="w-full text-left px-3 py-2 text-left hover:bg-slate-800 hover:text-cyan-200 transition border-b border-slate-800/50"
            >
              <span className="text-slate-400">🔍</span> Inspect Location
            </button>
            <button
              type="button"
              onClick={() => { onClose(); onOpenStormXRay(); }}
              className="w-full text-left px-3 py-2 text-left hover:bg-slate-800 hover:text-cyan-200 transition border-b border-slate-800/50"
            >
              <span className="text-purple-400">⚡</span> Open Storm X-Ray
            </button>
            <button
              type="button"
              onClick={() => { onClose(); onCopyCoordinates(); }}
              className="w-full text-left px-3 py-2 text-left hover:bg-slate-800 hover:text-cyan-200 transition"
            >
              <span className="text-slate-400">📋</span> Copy Coordinates
            </button>
          </>
        )}

        {/* Phase 42M-B-3: Warning right-click actions */}
        {isWarning && featureMeta && (
          <>
            <div className="px-2 py-1.5 text-[9px] font-bold text-slate-400 uppercase">Warning</div>
            <div className="px-2 text-[10px] text-slate-200 mb-2">
              <div className="text-sm font-semibold">{meta.event || 'Warning'}</div>
              <div className="text-xs text-slate-400">{meta.areaDesc || 'NWS Alert'}</div>
              <div className="text-xs text-slate-400 mt-0.5">
                Issued: {meta.issueTime || '—'} &nbsp;|&nbsp; Expires: {meta.expireTime || '—'}
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                onClose();
                if (onSelectWarningRef.current) onSelectWarningRef.current(meta, lat, lon);
              }}
              className="w-full text-left px-3 py-2 text-left hover:bg-slate-800 hover:text-cyan-200 transition border-b border-slate-800/50"
            >
              <span className="text-red-400">⚠️</span> View Full Warning
            </button>
            <button
              type="button"
              onClick={() => { onClose(); onCopyCoordinates(); }}
              className="w-full text-left px-3 py-2 text-left hover:bg-slate-800 hover:text-cyan-200 transition"
            >
              <span className="text-slate-400">📋</span> Copy Coordinates
            </button>
          </>
        )}

        {/* Phase 42M-B-4: Camera right-click actions */}
        {isCamera && featureMeta && (
          <>
            <div className="px-2 py-1.5 text-[9px] font-bold text-slate-400 uppercase">Camera</div>
            <div className="px-2 text-[10px] text-slate-200 mb-2">
              <div className="text-sm font-semibold">{meta.name || 'Camera'}</div>
              <div className="text-xs text-slate-400">{meta.state || ''} &nbsp;|&nbsp; {meta.route || ''}</div>
              <div className="text-xs text-slate-400">
                Type: {meta.cameraType || '—'} &nbsp;|&nbsp;
                Media: {meta.videoUrl ? 'Live Video' : meta.stillAvailable ? 'Refreshing Image' : 'Location Only'}
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                onClose();
                if (meta.videoUrl) {
                  setCameraModal({
                    station: null,
                    name: meta.name || 'Camera',
                    state: meta.state || '',
                    route: meta.route || null,
                    direction: meta.direction || null,
                    status: meta.status || null,
                    imageUrl: null,
                    videoUrl: meta.videoUrl,
                    videoType: meta.videoType,
                    cameraType: meta.cameraType,
                    externalUrl: meta.externalUrl || null,
                    attribution: meta.attribution || 'Camera feed',
                    stillAvailable: false,
                    lastUpdated: null,
                  });
                  setCameraModalOpen(true);
                } else if (meta.imageUrl) {
                  setCameraModal({
                    station: null,
                    name: meta.name || 'Camera',
                    state: meta.state || '',
                    route: meta.route || null,
                    direction: meta.direction || null,
                    status: meta.status || null,
                    imageUrl: meta.imageUrl,
                    videoUrl: null,
                    videoType: null,
                    cameraType: meta.cameraType,
                    externalUrl: meta.externalUrl || null,
                    attribution: meta.attribution || 'Camera feed',
                    stillAvailable: meta.stillAvailable === true,
                    lastUpdated: meta.lastUpdated || null,
                  });
                  setCameraModalOpen(true);
                } else if (meta.externalUrl) {
                  window.open(meta.externalUrl, '_blank');
                  onClose();
                }
              }}
              className="w-full text-left px-3 py-2 text-left hover:bg-slate-800 hover:text-cyan-200 transition border-b border-slate-800/50"
            >
              <span className="text-slate-400">📹</span> Open Camera
            </button>
            <button
              type="button"
              onClick={() => { onClose(); onCopyCoordinates(); }}
              className="w-full text-left px-3 py-2 text-left hover:bg-slate-800 hover:text-cyan-200 transition"
            >
              <span className="text-slate-400">📋</span> Copy Coordinates
            </button>
          </>
        )}

        {/* Phase 42M-B-5: Spotter right-click actions */}
        {isSpotter && featureMeta && (
          <>
            <div className="px-2 py-1.5 text-[9px] font-bold text-slate-400 uppercase">Spotter</div>
            <div className="px-2 text-[10px] text-slate-200 mb-2">
              <div className="text-sm font-semibold">{meta.name || meta.callsign || 'Spotter'}</div>
              <div className="text-xs text-slate-400">
                Hazard: {meta.hazardType || '—'} &nbsp;|&nbsp;
                Time: {meta.timestamp || '—'}
              </div>
              {meta.description && <div className="text-xs text-slate-400 mt-0.5">{meta.description}</div>}
            </div>
            <button
              type="button"
              onClick={() => {
                onClose();
                setSpotterReportModal({
                  lat: featureMeta.lat ?? lat,
                  lon: featureMeta.lon ?? lon,
                });
                setSpotterReportOpen(true);
              }}
              className="w-full text-left px-3 py-2 text-left hover:bg-slate-800 hover:text-cyan-200 transition border-b border-slate-800/50"
            >
              <span className="text-slate-400">📍</span> View Spotter Details
            </button>
            <button
              type="button"
              onClick={() => { onClose(); onCopyCoordinates(); }}
              className="w-full text-left px-3 py-2 text-left hover:bg-slate-800 hover:text-cyan-200 transition"
            >
              <span className="text-slate-400">📋</span> Copy Coordinates
            </button>
          </>
        )}

        {/* Phase 42M-B-6: Storm report right-click actions */}
        {isStormReport && featureMeta && (
          <>
            <div className="px-2 py-1.5 text-[9px] font-bold text-slate-400 uppercase">Storm Report</div>
            <div className="px-2 text-[10px] text-slate-200 mb-2">
              <div className="text-sm font-semibold">{meta.hazard || 'Storm Report'}</div>
              <div className="text-xs text-slate-400">
                Time: {meta.time || meta.timestamp || '—'}
              </div>
              <div className="text-xs text-slate-400 mt-0.5">{meta.description || meta.summary || '—'}</div>
            </div>
            <button
              type="button"
              onClick={() => {
                onClose();
                setStormReportMeta(featureMeta);
                setStormReportOpen(true);
              }}
              className="w-full text-left px-3 py-2 text-left hover:bg-slate-800 hover:text-cyan-200 transition border-b border-slate-800/50"
            >
              <span className="text-red-400">⚠️</span> View Full Report
            </button>
            <button
              type="button"
              onClick={() => { onClose(); onCopyCoordinates(); }}
              className="w-full text-left px-3 py-2 text-left hover:bg-slate-800 hover:text-cyan-200 transition"
            >
              <span className="text-slate-400">📋</span> Copy Coordinates
            </button>
          </>
        )}
      </div>
    );
  }

  return (
    <div
      data-broadcast={broadcastMode ? 'true' : 'false'}
      data-presenter={presenterMode ? 'true' : 'false'}
      className={`relative flex h-screen w-screen flex-col overflow-hidden bg-[#0b1220] font-sans text-slate-100 selection:bg-sky-500/30 ${broadcastMode ? 'broadcast-mode' : ''} ${presenterMode ? 'presenter-mode' : ''}`}
    >
      <div className="pointer-events-none absolute inset-x-0 top-0 z-50">
        <ProductInfoBanner
          tab={tab}
          product={bannerProduct}
          satelliteLabel={activeSatDef?.label}
          satelliteProductId={activeSatSel.productId}
          outlookDay={tab === 'Outlooks' ? activeOutlookDay : spcDay}
          outlookProductLabel={tab === 'Outlooks' ? activeOutlookProduct.label : 'SPC Convective Outlook'}
          outlookProductId={tab === 'Outlooks' ? outlookProduct : 'spc_convective'}
          modelLabel={activeModel?.name}
          modelFieldId={activeModelField?.id}
        />
      </div>

      <div data-top-nav="true" className="pointer-events-none absolute inset-x-0 top-[38px] z-40 flex flex-nowrap items-center justify-between gap-2 px-3 py-1.5 isolate">
        <div className="pointer-events-auto flex min-w-0 flex-wrap items-center gap-2">
          <button
            data-broadcast-chrome="true"
            onClick={() => setMenuOpen((v) => !v)}
            className="flex h-8 w-8 items-center justify-center rounded-full bg-[#181c22] text-amber-300 shadow-lg hover:bg-slate-700 transition font-black text-lg border border-slate-700 cursor-pointer"
            title="Menu & Layer Selector"
          >
            ☰
          </button>
        </div>

        <div data-broadcast-chrome="true" className="pointer-events-auto flex min-w-0 max-w-full flex-1 flex-col items-center">
          <div className="flex max-w-[calc(100vw-1rem)] items-center gap-2 overflow-hidden rounded-full bg-[#181c22]/85 px-3 py-1 shadow-lg border border-slate-700 backdrop-blur-sm">
            <div
              onClick={() => setMenuOpen((v) => !v)}
              className="flex items-center gap-2 pr-3 border-r border-slate-700 font-black text-xs text-slate-100 cursor-pointer hover:text-white transition"
            >
              <Image
                src="/logo.png"
                alt="MesoVortex Wx"
                width={26}
                height={26}
                className="rounded-full shadow-sm"
                priority
              />
              <span className="hidden sm:inline">MesoVortex<span className="text-sky-400">WX</span></span>
              <span className="text-[10px] text-slate-500">▾</span>
            </div>

            <button
              type="button"
              data-broadcast-chrome="true"
              onClick={() => { setSearchOpen((v) => !v); setSearchResults([]); }}
              className="flex h-8 w-8 items-center justify-center rounded-full border border-slate-600 bg-[#111827] text-slate-300 hover:bg-slate-700 hover:text-white transition"
              title="Search cities, ZIP, airports, radar sites, lat/lon, counties, states"
              aria-label="Search"
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><circle cx="11" cy="11" r="7"/><line x1="20" y1="20" x2="16.65" y2="16.65"/></svg>
            </button>

            <div className="flex min-w-0 flex-nowrap items-center justify-start gap-1 overflow-x-auto font-bold text-xs [scrollbar-width:none] [&::-webkit-scrollbar]:hidden [&>*]:shrink-0">
              {(['Radar', '3D Radar', 'Composite', 'Satellite', 'Outlooks', 'Models'] as ModeTab[]).map((modeTab) => (
                <button
                  key={modeTab}
                  onClick={() => {
                    setTab(modeTab);
                    // Workspace switches also clear mode-specific side panels so
                    // a Satellite/Model panel cannot clutter another workspace.
                    setOpenPanel(null);
                    // Product state is per workspace: switching tabs never
                    // rewrites another workspace's selected product.
                    setExpertMode(false);
                    setQuadMode(false);
                  }}
                  className={`rounded-full px-3.5 py-1 transition cursor-pointer flex items-center gap-1 border ${
                    !expertMode && !quadMode && tab === modeTab ? 'bg-sky-600 border-sky-500 text-white shadow-sm' : 'border-slate-700 bg-[#111827] text-slate-300 hover:bg-slate-700 hover:text-white'
                  }`}
                >
                  {modeTab}
                </button>
              ))}
                <button
                onClick={() => {
                  const next = !layeredMode;
                  setLayeredMode(next);
                  setExpertMode(false);
                  setQuadMode(false);
                  if (next) { setShowSatelliteOverlay(true); setShowModelOverlay(true); }
                }}
                data-layered-expert={layeredMode ? 'true' : 'false'}
                className={`rounded-full px-3.5 py-1 transition cursor-pointer flex items-center gap-1 border ${
                  layeredMode || expertMode ? 'bg-cyan-600 border-cyan-500 text-white shadow-sm' : 'border-slate-700 bg-[#111827] text-slate-300 hover:bg-slate-700 hover:text-white'
                }`}
                title="Layered analysis on one map: satellite + model (CAPE/dewpoint) overlays over radar. Split panes remain via Forecaster Workspace."
              >
                Expert
              </button>
              {expertMode && ([2, 3, 4] as const).map((count) => (
                <button
                  key={count}
                  type="button"
                  data-expert-pane-count={count}
                  onClick={() => setExpertPaneCount(count)}
                  className={`rounded-full px-3 py-1.5 transition cursor-pointer flex items-center gap-1 border ${
                    expertPaneCount === count ? 'bg-indigo-600 border-indigo-500 text-white shadow-sm' : 'border-slate-700 bg-[#111827] text-slate-300 hover:bg-slate-700 hover:text-white'
                  }`}
                  title={`${count} independent expert panes (${EXPERT_PANE_IDS.slice(0, count).map((id) => EXPERT_PANE_LABELS[id]).join(' ')})`}
                >
                  {count}×
                </button>
              ))}
              <button
                onClick={() => { setQuadMode((v) => !v); setExpertMode(false); }}
                className={`rounded-full px-3.5 py-1 transition cursor-pointer flex items-center gap-1 border ${
                  quadMode ? 'bg-violet-600 border-violet-500 text-white shadow-sm' : 'border-slate-700 bg-[#111827] text-slate-300 hover:bg-slate-700 hover:text-white'
                }`}
                title="Four synchronized panes (desktop/tablet)"
              >
                Quad
              </button>
            </div>
          </div>

          {tab === 'Composite' && !expertMode && !quadMode && (
            <div
              data-composite-source-bar="true"
              className="mt-1.5 flex max-w-[min(92vw,46rem)] flex-wrap items-center justify-center gap-1.5 rounded-full border border-slate-700 bg-[#181c22] px-2.5 py-1.5 shadow-lg"
            >
              <span className="text-[10px] font-black uppercase tracking-wider text-slate-400">Composite source</span>
              <select
                value={compositeSource}
                onChange={(e) => setCompositeSource(e.target.value)}
                className="min-w-0 max-w-[15rem] rounded-full border border-slate-700 bg-[#111827] px-2 py-1 text-[11px] text-slate-200"
                aria-label="Composite radar source"
              >
                {COMPOSITE_SOURCES.map((s) => (
                  <option key={s.id} value={s.id} disabled={s.status !== 'VERIFIED'}>
                    {s.label}{s.status !== 'VERIFIED' ? ' (DATA UNAVAILABLE)' : ''}
                  </option>
                ))}
              </select>
              <span className="hidden max-w-[20rem] truncate text-[10px] text-slate-400 lg:inline">
                {(() => { const s = COMPOSITE_SOURCES.find((x) => x.id === compositeSource); return s ? `${s.provenance} · refresh ${s.refreshMinutes ?? '—'} min · latency ${s.latencyMinutes ?? '—'} min` : ''; })()}
              </span>
              <div data-composite-options="true" className="relative">
                <button
                  type="button"
                  onClick={() => setCompositeOptionsExpanded((v) => !v)}
                  className="rounded-full border border-slate-700 bg-[#111827] px-2 py-1 text-[10px] text-slate-300 hover:bg-slate-700"
                  aria-expanded={compositeOptionsExpanded}
                  aria-label="Composite source details"
                >
                  {compositeOptionsExpanded ? '▾' : '▸'} Source details
                </button>
                {compositeOptionsExpanded && (
                  <div className="fixed right-2 top-16 z-50 max-h-[55vh] w-[min(16rem,calc(100vw-2rem))] overflow-y-auto rounded-lg border border-slate-700 bg-[#0b1220] p-2 text-[11px] shadow-xl">
                    <div className="mb-1 px-1 text-[10px] font-black uppercase tracking-wider text-slate-500">Composite sources</div>
                    {COMPOSITE_SOURCES.map((s) => {
                      const verified = s.status === 'VERIFIED';
                      const active = compositeSource === s.id;
                      return (
                        <button
                          key={s.id}
                          type="button"
                          disabled={!verified}
                          onClick={() => setCompositeSource(s.id)}
                          className={`flex w-full items-start gap-2 rounded border-b border-slate-800 px-1 py-1.5 text-left last:border-0 ${
                            verified ? 'cursor-pointer hover:bg-slate-800/60' : 'cursor-not-allowed opacity-70'
                          } ${active ? 'bg-sky-900/30' : ''}`}
                        >
                          <span className={verified ? 'text-emerald-300' : 'text-amber-300'}>{active ? '●' : verified ? '○' : '—'}</span>
                          <div className="min-w-0 flex-1">
                            <div className={`font-bold ${active ? 'text-sky-200' : 'text-slate-200'}`}>{s.label}</div>
                            <div className="text-slate-400">{s.provenance}</div>
                            <div className="text-slate-500">Refresh: {s.refreshMinutes ?? '—'} min · Latency: {s.latencyMinutes ?? '—'} min · Scope: {s.scope}</div>
                            <div className={verified ? 'text-slate-500' : 'text-amber-300'}>{verified ? (active ? 'Selected' : 'Click to select') : 'DATA UNAVAILABLE'}</div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}

          {searchOpen && (
            <div className="mt-2 w-[min(32rem,calc(100vw-2rem))] rounded-2xl border border-slate-700 bg-[#111827] p-3 shadow-lg text-slate-100">
              <div className="flex items-center gap-2">
                <input
                  autoFocus
                  value={searchQuery}
                  onChange={(e) => { const v=e.target.value; setSearchQuery(v); runSearch(v); }}
                  onKeyDown={(e) => { if (e.key === 'Escape') { setSearchOpen(false); } if (e.key === 'Enter' && searchResults[0]) handleSearchSelect(searchResults[0]); }}
                  placeholder="City, ZIP, airport, radar site, lat/lon, county, state..."
                  className="w-full rounded-full border border-slate-700 bg-[#0f172a] px-4 py-2 text-sm text-white outline-none placeholder:text-slate-500 focus:border-sky-500"
                />
                <button type="button" onClick={() => setSearchOpen(false)} className="rounded-full px-3 py-2 text-slate-400 hover:bg-slate-800 hover:text-white" aria-label="Close search">✕</button>
              </div>
              <div className="mt-1 text-[10px] text-slate-500">Supports: Cities, ZIP codes, Airports, Radar sites, Lat/Lon, Counties, States</div>
              <div className="mt-2 max-h-64 overflow-auto space-y-1">
                {searchBusy && <div className="px-2 py-1 text-xs text-slate-400">Searching...</div>}
                {!searchBusy && searchQuery.trim() && searchResults.length === 0 && <div className="px-2 py-1 text-xs text-slate-500">No results.</div>}
                {searchResults.map((r, i) => (
                  <button key={`${r.type}-${r.label}-${i}`} type="button" onClick={() => handleSearchSelect(r)} onMouseEnter={() => {
                    // Phase 21B: hovering a search result warms that radar so
                    // the click arrives at data, not a fetch.
                    if (r.siteId) warmRadarSite(r.siteId);
                    else if (Number.isFinite(r.lat) && Number.isFinite(r.lon) && r.type === 'County/Locality') warmRadarForLocation(r.lat as number, r.lon as number);
                  }} className="flex w-full items-center justify-between rounded-full px-3 py-1.5 text-left hover:bg-slate-800">
                    <span className="text-xs text-slate-200 truncate pr-2">{r.label}</span>
                    <span className="shrink-0 text-[10px] font-bold uppercase tracking-wide text-sky-400">{r.type}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {quadMode ? (
            <div className="mt-1.5 flex items-center gap-2 rounded-full bg-[#181c22] px-3 py-1.5 shadow-lg border border-slate-700 text-[11px] font-bold text-slate-200">
              <span className="text-violet-300">Quad View</span>
              <span className="text-slate-500">•</span>
              <span>4 panes synced</span>
              <span className="text-slate-500">•</span>
              <span className="text-slate-400">{isPlaying ? 'playback synced' : 'camera synced'}</span>
            </div>
          ) : expertMode ? (
            <div className="mt-1.5 flex items-center gap-2 rounded-full bg-[#181c22] px-3 py-1.5 shadow-lg border border-slate-700 text-[11px] font-bold text-slate-200">
              <span className="text-sky-300">Expert Mode</span>
              <span className="text-slate-500">•</span>
              <span>{leftPane}</span>
              <span className="text-slate-500">+</span>
              <span>{rightPane}</span>
              <span className="text-slate-500">•</span>
              <span className="text-slate-400">{isPlaying ? 'playback synced' : 'synced pan/zoom'}</span>
            </div>
          ) : tab === 'Satellite' ? (
            <div className="mt-1.5 flex items-center gap-2 rounded-full bg-[#181c22] px-3 py-1.5 shadow-lg border border-slate-700 text-[11px] font-bold text-slate-200">
              <span className="text-sky-300">{SATELLITE_BIRDS.find(b=>b.id===activeSatSel.bird)?.label}</span>
              <span className="text-slate-500">•</span>
              <span>{getSectorsForBird(activeSatSel.bird).find(s=>s.id===activeSatSel.sector)?.label}</span>
              <span className="text-slate-500">•</span>
              <span>{activeSatDef.shortLabel}</span>
              {!activeSatDef.available && <span className="text-amber-300">• DATA UNAVAILABLE</span>}
            </div>
          ) : tab === 'Models' ? (
            <div className="mt-1.5 flex items-center gap-2 rounded-full bg-[#181c22] px-3 py-1.5 shadow-lg border border-slate-700 text-[11px] font-bold text-slate-200">
              <span className="text-sky-300">{activeModel.name.split('(')[0].trim()}</span>
              <span className="text-slate-500">•</span>
              <span>{activeModelField.label}</span>
              <span className="text-slate-500">•</span>
              <span className={activeModelField.status==='READY_NOW' ? 'text-emerald-300' : 'text-amber-300'}>{activeModelField.status==='READY_NOW' ? 'VERIFIED' : 'DATA UNAVAILABLE'}</span>
            </div>
          ) : tab === 'Outlooks' ? (
            <div className="mt-1.5 flex items-center gap-2 rounded-full bg-[#181c22] px-3 py-1.5 shadow-lg border border-slate-700 text-xs font-bold text-slate-200">
              <label className="flex items-center gap-1">
                <span className="px-1 text-[10px] font-black uppercase tracking-wider text-slate-400">Product</span>
                <select
                  data-outlook-product="true"
                  value={outlookProduct}
                  onChange={(e) => {
                    const next = e.target.value as OutlookProductId;
                    setOutlookProduct(next);
                    const nextDayNumber = normalizeOutlookDay(next, spcDay);
                    setSpcDay(`Day ${nextDayNumber}`);
                  }}
                  className="rounded-full border border-slate-700 bg-[#111827] px-2 py-0.5 text-[11px] font-bold text-slate-200 outline-none"
                >
                  {OUTLOOK_PRODUCTS.map((p) => (
                    <option key={p.id} value={p.id}>{p.shortLabel}</option>
                  ))}
                </select>
              </label>
              <label className="flex items-center gap-1" title="Verified outlook polygon fill opacity">
                <span className="px-1 text-[10px] font-black uppercase tracking-wider text-slate-400">Opacity</span>
                <input
                  data-outlook-opacity="true"
                  type="range"
                  min={0.05}
                  max={0.8}
                  step={0.05}
                  value={outlookOpacity}
                  onChange={(e) => setOutlookOpacity(Number(e.target.value))}
                  className="h-1 w-16 accent-cyan-400"
                  aria-label="Outlook fill opacity"
                />
                <span className="w-8 font-mono text-[10px] text-sky-300">{Math.round(outlookOpacity * 100)}%</span>
              </label>
              {activeOutlookProduct.days.length > 0 && (
                <>
                  <span className="text-slate-600">|</span>
                  {activeOutlookProduct.days.map((dayNumber) => {
                    const label = `Day ${dayNumber}`;
                    return (
                      <button
                        key={label}
                        type="button"
                        onClick={() => setSpcDay(label)}
                        className={`rounded-full px-3 py-1 text-[11px] transition cursor-pointer border ${
                          activeOutlookDay === label ? 'bg-sky-600 border-sky-500 text-white' : 'border-slate-700 bg-[#111827] text-slate-300 hover:bg-slate-700 hover:text-white'
                        }`}
                      >
                        {label}
                      </button>
                    );
                  })}
                </>
              )}
              {outlookProduct === 'spc_convective' && (
                <>
                  <span className="text-slate-600">|</span>
                  {([['categorical', 'Cat'], ['tornado', 'Tornado'], ['wind', 'Wind'], ['hail', 'Hail']] as const).map(([hazard, hazardLabel]) => (
                    <button
                      key={hazard}
                      type="button"
                      data-spc-hazard={hazard}
                      onClick={() => setSpcHazard(hazard)}
                      title={spcDay === 'Day 3' && hazard !== 'categorical' ? 'SPC publishes hazard breakouts for Day 1–2 only' : `${hazardLabel} probabilistic outlook`}
                      className={`rounded-full px-3 py-1 text-[11px] transition cursor-pointer border ${
                        spcHazard === hazard ? 'bg-sky-600 border-sky-500 text-white' : 'border-slate-700 bg-[#111827] text-slate-300 hover:bg-slate-700 hover:text-white'
                      }`}
                    >
                      {hazardLabel}
                    </button>
                  ))}
                </>
              )}
            </div>
          ) : null}
        </div>

        <div className="pointer-events-auto relative" ref={alertsAnchorRef}>
          <div className="flex items-center gap-1 rounded-full bg-amber-400 px-1.5 py-1 shadow-lg border border-amber-300">
            <button
              onClick={() => setAlertsOpen((v) => !v)}
              className="flex items-center gap-1.5 rounded-full px-2 py-0.5 text-slate-950 font-black text-xs hover:bg-amber-300 transition cursor-pointer"
              title="Open Fast Alerts"
            >
              {alertsLoading && alerts.length === 0 ? (
                <span>Loading alerts…</span>
              ) : (
                <>
                  <span>{alerts.length || 0}</span>
                  <span className="hidden min-[480px]:inline">alerts</span>
                </>
              )}
            </button>
            <button
              onClick={() => setAlertSettingsOpen(true)}
              className="rounded-full px-2 py-0.5 text-[11px] font-black text-slate-900 hover:bg-amber-300 transition cursor-pointer"
              title="Alert settings"
              aria-label="Alert settings"
            >
              ⚙
            </button>
          </div>

          {alertsOpen && (
            <WeatherWiseAlertsPanel
              alerts={styledFilteredAlerts}
              lastUpdated={lastUpdated}
              error={alertError}
              loading={alertsLoading}
              onRefresh={refreshAlerts}
              onClose={() => { if (!alertSettings.sidebarPinned) setAlertsOpen(false); }}
              onSelectAlert={(a) => openAlertOnMap(a.id)}
              onHoverAlert={(a) => {
                // Phase 21B: start the nearest radar's volume fetch while the
                // operator is still reading the warning.
                const target = alertFocusTarget(a);
                if (target) warmRadarForLocation(target.center[1], target.center[0]);
              }}
              selectedAlertId={selectedAlertId}
              anchorTop={alertsAnchorTop}
            />
          )}
        </div>
      </div>

      <div className="relative min-h-0 flex-1 pb-10" data-emergency-mode={activeTornadoEmergency ? 'tornado-emergency' : 'none'}>
        {broadcastMode && (
          <div className="absolute left-1/2 top-1 z-[47] -translate-x-1/2">
            <BroadcastControls
              broadcastMode={broadcastMode}
              presenterMode={presenterMode}
              onToggleBroadcast={() => { setBroadcastMode((v) => !v); setPresenterMode(false); }}
              onTogglePresenter={() => setPresenterMode((v) => !v)}
              onFullscreenAlert={() => setBroadcastAlertOpen(true)}
              onToggleFullscreen={() => { if (document.fullscreenElement) void document.exitFullscreen?.(); else void document.documentElement.requestFullscreen?.().catch(() => {}); }}
            />
          </div>
        )}
        <BroadcastAlertGraphic
          alert={tornadoEmergencyAlert || (broadcastAlertOpen ? (styledAlerts.find((a) => a.category === 'warning') || null) : null)}
          open={broadcastMode && broadcastAlertOpen}
          onClose={() => setBroadcastAlertOpen(false)}
        />
        {activeTornadoEmergency && (
          <div data-tornado-emergency="true" className="absolute left-1/2 top-2 z-[46] w-[min(40rem,calc(100vw-2rem))] -translate-x-1/2 rounded-lg border-2 border-red-500 bg-red-950/95 px-3 py-2 text-center text-[11px] font-black uppercase tracking-wider text-red-100 shadow-2xl">
            TORNADO EMERGENCY{tornadoEmergencyAlert?.areaDesc ? ` — ${tornadoEmergencyAlert.areaDesc}` : ''}
            <div className="mt-0.5 text-[10px] font-semibold normal-case tracking-normal text-red-200">Seek shelter immediately. Emergency mode active. {alertSettings.emergencyEffects ? 'Special visualization on.' : ''} {alertSettings.emergencyReminders ? 'Special audio reminders on.' : ''}</div>
          </div>
        )}
        {!quadMode && !expertMode && (
          <HsiPanel
            open={hsiOpen}
            onClose={() => setHsiOpen(false)}
            siteId={currentSite.id}
            siteName={currentSite.name}
            siteLat={currentSite.lat}
            siteLon={currentSite.lon}
            alerts={styledAlerts}
            alertsAvailable={!alertsLoading && !alertError}
            customPolygon={toolDrawings.filter((d) => d.kind === 'polygon').slice(-1)[0]?.points ?? null}
            onStartDraw={() => setToolMode('draw-polygon')}
            onClearDraw={() => setToolDrawings((prev) => prev.filter((d) => d.kind !== 'polygon'))}
          />
        )}
        {/* Phase 20: full-screen HSI explainability dashboard (entry point: HSI). */}
        {!quadMode && !expertMode && (
          <HsiDashboard
            open={hsiDashboardOpen}
            onClose={() => setHsiDashboardOpen(false)}
            site={{ id: currentSite.id, name: currentSite.name, lat: currentSite.lat, lon: currentSite.lon }}
            alerts={styledAlerts}
            alertsAvailable={!alertsLoading && !alertError}
            customPolygon={toolDrawings.filter((d) => d.kind === 'polygon').slice(-1)[0]?.points ?? null}
          />
        )}
        {/* Phase 21: dedicated lightning workspace (entry point: Lightning Workspace). */}
        <LightningWorkspace
          open={lightningWorkspaceOpen}
          onClose={() => setLightningWorkspaceOpen(false)}
          showLightning={showLightning}
          onShowLightning={(value) => setShowLightning(value)}
        />
        {/* Phase 21: unified radar workspace (entry point: Radar Workspace). */}
        {!quadMode && !expertMode && (
          <RadarWorkspace
            open={radarWorkspaceOpen}
            onClose={() => setRadarWorkspaceOpen(false)}
            section={radarWorkspaceSection}
            mode={workspaceMode}
            site={{
              id: currentSite.id,
              radarId: RADAR_SITES.find((s) => s.id === controlSiteId || s.radarId === controlSiteId)?.radarId ?? currentSite.radarId,
              name: RADAR_SITES.find((s) => s.id === controlSiteId || s.radarId === controlSiteId)?.name ?? currentSite.name,
              network: currentSite.network,
            }}
            autoRadar={autoRadar}
            onAutoRadar={(value) => { setAutoRadar(value); if (value) setRadarLocked(false); }}
            radarLocked={radarLocked}
            onLockRadar={(value) => {
              setRadarLocked(value);
              // Locking stops following immediately; unlocking leaves the
              // operator in control of whether to re-enable it.
              if (value) setAutoRadar(false);
              setRadarWorkspaceSection('site');
            }}
            showRadarPills={showRadarPills}
            onShowRadarPills={(value) => setShowRadarPills(value)}
            overlays={{
              warnings: showWarnings,
              watches: showWatches,
              mcd: showMCD,
              lightning: showLightning,
              rangeRings: showRangeRings,
              counties: showCounties,
              spotters: showSpotters,
              cameras: showCameras,
            }}
            onOverlay={(key: RadarOverlayKey, value: boolean) => {
              if (key === 'warnings') setShowWarnings(value);
              if (key === 'watches') setShowWatches(value);
              if (key === 'mcd') setShowMCD(value);
              if (key === 'lightning') setShowLightning(value);
              if (key === 'rangeRings') setShowRangeRings(value);
              if (key === 'counties') setShowCounties(value);
              if (key === 'spotters') setShowSpotters(value);
              if (key === 'cameras') setShowCameras(value);
            }}
            radarFade={radarFade}
            onRadarFade={(value) => setRadarFade(value)}
            showFastScan={showFastScan}
            onShowFastScan={(value) => setShowFastScan(value)}
            showSatelliteOverlay={showSatelliteOverlay}
            onShowSatelliteOverlay={(value) => setShowSatelliteOverlay(value)}
            satelliteOverlayOpacityPct={satelliteOverlayOpacity}
            onSatelliteOverlayOpacityPct={(value) => setSatelliteOverlayOpacity(value)}
            showModelOverlay={showModelOverlay}
            onShowModelOverlay={(value) => setShowModelOverlay(value)}
            modelOverlayOpacityPct={modelOverlayOpacityPct}
            onModelOverlayOpacityPct={(value) => setModelOverlayOpacityPct(value)}
            colorTable={effectiveColorTable}
            onColorTable={(table) => selectColorTable(table)}
            paletteApplies={isLevel2Product(controlProduct)}
            paletteFamily={['super_res_vel', 'vel', 'srvel'].includes(controlProduct)
              ? 'velocity'
              : ['phi', 'cc', 'min_cc', 'zdr', 'kdp', 'sw'].includes(controlProduct)
                ? 'polarimetric'
                : 'reflectivity'}
            importedPal={importedPal}
            importedPalStatus={importedPalStatus || null}
            customPalettes={customPalettes}
            onForgetPalette={(id: string) => {
              setCustomPalettes((entries) => entries.filter((entry) => entry.id !== id));
              setImportedPal(null);
              setImportedPalStatus('Custom palette removed. The selected table is back to the built-in list.');
              if (effectiveColorTable === id) selectColorTable('nws');
            }}
            onImportPal={(file) => {
              void (async () => {
                try {
                  const text = await file.text();
                  const pal = parsePal(text, file.name.replace(/\.(pal|txt)$/i, ''));
                  const entry: CustomPalette = {
                    id: `custom:${pal.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || Date.now()}`,
                    name: pal.name,
                    family: paletteFamilyForProduct(controlProduct),
                    stops: pal.colors.map((color) => ({ value: color.value, r: color.r, g: color.g, b: color.b, a: color.a ?? 255 })),
                  };
                  setImportedPal(pal);
                  setCustomPalettes((entries) => [...entries.filter((e) => e.id !== entry.id), entry].slice(-12));
                  selectColorTable(entry.id);
                  setImportedPalStatus(`Imported ${entry.name} (${entry.stops.length} colors) for ${entry.family}. Applied to the Level II tiles of ${controlProduct}.`);
                } catch {
                  setImportedPal(null);
                  setImportedPalStatus('DATA UNAVAILABLE - could not parse palette file.');
                }
              })();
            }}
          >
            <WeatherWiseRadarCard
              mode={workspaceMode}
              embedded
              siteId={controlSiteId}
              siteName={expertMode
                ? (RADAR_SITES.find((s) => s.id === controlSiteId || s.radarId === controlSiteId)?.name ?? currentSite.name)
                : currentSite.name}
              product={controlProduct}
              tilt={controlTilt}
              radarLocked={radarLocked}
              maxRefWindow={maxRefWindow}
              loopAvailable={timelineLoopAvailable}
              frameMetadata={playbackMeta ?? undefined}
              isPlaying={isPlaying}
              expanded
              onExpandedChange={() => undefined}
              onSelectProduct={(p) => {
                if (workspaceMode === 'Composite') selectCompositeProduct(p);
                else selectRadarProduct(p);
                setVolumeInspectorOpen(p === 'volume_scan' && workspaceMode !== 'Composite');
              }}
              onSelectTilt={(t) => setTilt(t)}
              onSelectMaxRefWindow={(w) => setMaxRefWindow(w)}
              onTogglePlay={() => setIsPlaying((p) => !p)}
              onClose={() => setRadarWorkspaceOpen(false)}
              colorTable={effectiveColorTable}
              onOpenWorkspaceSection={(section) => setRadarWorkspaceSection(section)}
              radarOpacity={controlRadarOpacity}
              onChangeRadarOpacity={(value: number) => setRadarOpacity(value)}
              smoothing={smoothing}
              onToggleSmoothing={(value: boolean) => setSmoothing(value)}
              clutterFloorDbz={clutterFloorDbz}
              onChangeClutterFloor={(dbz: number) => setClutterFloorDbz(dbz)}
              paletteApplies={isLevel2Product(controlProduct)}
              paletteFamily={['super_res_vel', 'vel', 'srvel'].includes(controlProduct)
                ? 'velocity'
                : ['phi', 'cc', 'min_cc', 'zdr', 'kdp', 'sw'].includes(controlProduct)
                  ? 'polarimetric'
                  : 'reflectivity'}
              showFastScan={showFastScan}
              onToggleFastScan={() => setShowFastScan((v) => !v)}
              showRangeRings={showRangeRings}
              onToggleRangeRings={() => setShowRangeRings((v) => !v)}
              favorites={favoriteProducts}
              onToggleFavorite={(key) => setFavoriteProducts((prev) => prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key])}
              showStormTracks={showStormTracks}
              onToggleStormTracks={() => setShowStormTracks((v) => !v)}
              showRadarPills={showRadarPills}
              onToggleRadarPills={() => setShowRadarPills((v) => !v)}
              inspectionMode={inspectionMode}
              onToggleInspection={() => setInspectionMode((v) => !v)}
              satelliteBird={activeSatSel.bird}
              satelliteProductId={activeSatSel.productId}
              onSelectSatelliteBird={(bird) => {
                const b = bird as SatelliteSelection['bird'];
                const sectors = getSectorsForBird(b);
                const next = normalizeSatelliteSelection({ ...activeSatSel, bird: b, sector: sectors.some((s) => s.id === activeSatSel.sector) ? activeSatSel.sector : sectors[0]?.id });
                setSatelliteSelection(next);
              }}
              onSelectSatelliteProduct={(id) => {
                const next = normalizeSatelliteSelection({ ...activeSatSel, productId: id as SatelliteSelection['productId'] });
                setSatelliteSelection(next);
              }}
              satelliteProducts={SATELLITE_PRODUCTS.map((p) => ({ id: p.id, label: p.shortLabel, available: p.available }))}
              modelId={modelId}
              modelField={modelField}
              modelOptions={MODEL_CATALOG.map((m) => ({ id: m.id, label: m.name.split('(')[0].trim(), status: m.status }))}
              modelFieldOptions={activeModel.fields.map((f) => ({ id: f.id, label: f.label, status: f.status }))}
              onOpenModelControls={() => setOpenPanel('Models')}
              spcDay={spcDay}
              onSelectSpcDay={setSpcDay}
              compositeProduct={compositeProduct}
              onSelectCompositeProduct={selectCompositeProduct}
            />
          </RadarWorkspace>
        )}
        <MesoAIPanel
          open={mesoaiOpen}
          onClose={() => setMesoaiOpen(false)}
          site={{ id: currentSite.id, name: currentSite.name, lat: currentSite.lat, lon: currentSite.lon }}
          productKey={activeProduct}
          warning={mesoaiWarning}
          satelliteSelection={activeSatSel}
          surfaceStations={surfaceGeoJson}
        />
        {quadMode ? (
          <>
            <div className="hidden h-full w-full md:grid md:grid-cols-2 md:grid-rows-2">
              {quadPanes.map((pane, idx) => (
                <div key={idx} className={`min-h-0 min-w-0 ${idx % 2 === 0 ? 'border-r border-slate-700' : ''} ${idx < 2 ? 'border-b border-slate-700' : ''}`}>
                  {renderPane(
                    pane.mode,
                    pane.product,
                    pane.satelliteSelection,
                    String(idx),
                    'quad-main',
                    (mode) => setQuadPanes((prev) => prev.map((p, i) => (i === idx ? { ...p, mode } : p))),
                    (nextProduct) => setQuadPanes((prev) => prev.map((p, i) => (i === idx ? { ...p, product: nextProduct } : p))),
                    (nextSat) => setQuadPanes((prev) => prev.map((p, i) => (i === idx ? { ...p, satelliteSelection: nextSat } : p))),
                    true,
                    {
                      tilt: pane.tilt,
                      radarSite: pane.radarSite,
                      modelId: pane.modelId,
                      modelField: pane.modelField,
                      radarOpacity: pane.radarOpacity,
                      outlookProduct: pane.outlookProduct,
                      spcDay: pane.spcDay,
                      onOutlookProduct: (id: string) => setQuadPanes((prev) => prev.map((p, i) => (i === idx ? { ...p, outlookProduct: id } : p))),
                      onSpcDay: (day: string) => setQuadPanes((prev) => prev.map((p, i) => (i === idx ? { ...p, spcDay: day } : p))),
                      label: `Q${idx + 1}`,
                    }
                  )}
                </div>
              ))}
            </div>
            <div className="flex h-full w-full items-center justify-center p-6 md:hidden">
              <div className="max-w-sm rounded-md border border-slate-700 bg-[#111827] p-6 text-center shadow-lg">
                <div className="text-sm font-black uppercase tracking-wider text-violet-300">Quad View</div>
                <div className="mt-2 text-base font-bold text-white">Quad View is available on tablet and desktop.</div>
                <div className="mt-2 text-sm text-slate-400">Use a larger screen for four synchronized panes.</div>
                <button
                  type="button"
                  onClick={() => setQuadMode(false)}
                  className="mt-4 rounded-lg bg-violet-600 px-4 py-2 text-sm font-bold text-white hover:bg-violet-500"
                >
                  Return to single view
                </button>
              </div>
            </div>
          </>
        ) : expertMode ? (
<div
            className={`grid h-full w-full gap-px bg-slate-800 ${
              expertPaneCount === 2
                ? 'grid-cols-1 grid-rows-2 md:grid-cols-2 md:grid-rows-1'
                : expertPaneCount === 3
                  ? 'grid-cols-1 grid-rows-3 lg:grid-cols-3 lg:grid-rows-1'
                  : 'grid-cols-1 grid-rows-4 md:grid-cols-2 md:grid-rows-2'
            }`}
            data-expert-pane-count={expertPaneCount}
          >
            {/* Phase 21: panes A–D are generated from one definition so every
                pane gets the same independent controls (mode, product, tilt,
                site, satellite, model, opacity, outlook) and no pane can
                inherit another pane's selection. */}
            {EXPERT_PANE_IDS.slice(0, expertPaneCount).map((paneId) => {
              const paneState = expertPaneById(paneId);
              const paneMode = paneState.mode;
              const setPaneMode = (mode: PaneMode) => {
                if (paneId === 'left') setLeftPane(mode);
                if (paneId === 'right') setRightPane(mode);
                if (paneId === 'third') setThirdPane(mode);
                updateExpertPane(paneId, { mode });
                setActiveExpertPane(paneId);
              };
              return (
                <div
                  key={paneId}
                  data-expert-pane={EXPERT_PANE_LABELS[paneId]}
                  className={`relative min-h-0 min-w-0 bg-[#0b1220] ${
                    activeExpertPane === paneId ? 'ring-1 ring-inset ring-sky-500/60' : ''
                  }`}
                >
                  {renderPane(
                    paneMode,
                    productForMode(paneMode),
                    paneState.satelliteSelection,
                    paneId,
                    'expert-main',
                    setPaneMode,
                    (nextProduct) => updateExpertPane(paneId, { product: nextProduct }),
                    (nextSat) => updateExpertPane(paneId, { satelliteSelection: nextSat }),
                    false,
                    {
                      tilt: paneState.tilt,
                      radarSite: paneState.radarSite,
                      modelId: paneState.modelId,
                      modelField: paneState.modelField,
                      radarOpacity: paneState.radarOpacity,
                      outlookProduct: paneState.outlookProduct,
                      spcDay: paneState.spcDay,
                      onOutlookProduct: (id: string) => updateExpertPane(paneId, { outlookProduct: id }),
                      onSpcDay: (day: string) => updateExpertPane(paneId, { spcDay: day }),
                      satelliteOverlay: paneState.satelliteOverlay,
                      modelOverlay: paneState.modelOverlay,
                      onSatelliteOverlay: (value: boolean) => updateExpertPane(paneId, { satelliteOverlay: value }),
                      onModelOverlay: (value: boolean) => updateExpertPane(paneId, { modelOverlay: value }),
                      label: EXPERT_PANE_LABELS[paneId],
                      focused: activeExpertPane === paneId,
                      onFocus: () => setActiveExpertPane(paneId),
                    },
                  )}
                </div>
              );
            })}
          </div>
        ) : (
          <RadarMap
            {...paneProps}
            mode={tab}
            product={activeProduct}
            satelliteSelection={satelliteSelection}
            showSatelliteOverlay={showSatelliteOverlay}
            satelliteOverlayOpacity={satelliteOverlayOpacity}
            syncGroup={null}
            playbackIndex={playbackIndex}
            playbackActive={isPlaying && timelineLoopAvailable}
            toolMode={toolMode}
            toolRevision={toolRevision}
            onToolMeasurementsChange={setToolMeasurements}
            onToolDrawingsChange={setToolDrawings}
            onToolModeChange={setToolMode}
            onRecoverProduct={(nextProduct) => selectRadarProduct(nextProduct)}
            onOpen3D={(state) => { setCamera3DState(state); setCamera3DOpen(true); }}
          />
        )}
        {product === 'storm_analysis' && !quadMode && !expertMode && tab === 'Radar' && (
          <StormAnalysisPanel siteId={currentSite.id} siteName={currentSite.name} onClose={() => { setProduct('ref'); setRotationDetection(null); }} onRotationChange={setRotationDetection} />
        )}
        {volumeInspectorOpen && !quadMode && !expertMode && tab === 'Radar' && (
          <VolumeScanInspector
            siteId={currentSite.id}
            onSelectProduct={selectRadarProduct}
            onSelectTilt={setTilt}
            onSelectMoment={(nextProduct, nextTilt) => {
              // Moment selection must not close the volume inspector: it is the
              // workflow that lets an operator keep exploring elevation cuts.
              setProduct(nextProduct as RadarProduct);
              setTilt(nextTilt);
            }}
            onClose={() => setVolumeInspectorOpen(false)}
          />
        )}
        {sounding3DOpen && !quadMode && !expertMode && tab === 'Radar' && (
          <Sounding3D
            lat={currentSite.lat}
            lon={currentSite.lon}
            onClose={() => setSounding3DOpen(false)}
          />
        )}
        {hodograph3DOpen && !quadMode && !expertMode && tab === 'Radar' && (
          <Hodograph3D
            lat={currentSite.lat}
            lon={currentSite.lon}
            levels={(hodographData?.levels ?? null) as any}
            source={hodographData?.source ?? 'RAOB'}
            validAt={hodographData?.validAt ?? null}
            onClose={() => setHodograph3DOpen(false)}
          />
        )}
        {skewtOpen && !quadMode && !expertMode && (
          <>
            {soundingSource === 'HRRR' && (
              <>
                <button
                  type="button"
                  onClick={() => setSkewtOpen(false)}
                  className="absolute right-4 bottom-20 z-40 rounded-full border border-slate-700 bg-[#0b1220]/90 px-2.5 py-1.5 text-[10px] font-bold text-slate-200 shadow-2xl hover:bg-slate-800 hover:border-cyan-500 hover:text-cyan-200 transition"
                  title="Close Skew-T"
                  aria-label="Close Skew-T"
                >
                  ✕ Close
                </button>
                <SkewTCanvas
                  data={skewtData?.skewt}
                  params={{
                    lclPressure: skewtData?.parameters?.lcl ?? null,
                    lfcPressure: skewtData?.parameters?.lfc ?? null,
                    elPressure: skewtData?.parameters?.el ?? null,
                    cape: skewtData?.parameters?.sbcape ?? null,
                    cin: skewtData?.parameters?.sbcin ?? null,
                    freezingLevelPressure: computeFreezingLevelPressure(
                      skewtData?.skewt?.pressure,
                      skewtData?.skewt?.temperature
                    ) ?? undefined,
                  }}
                  error={skewtData?.error ?? null}
                  width={560}
                  height={700}
                />
              </>
            )}
            {soundingSource === 'RAOB' && analysisPoint && (
              <>
                <button
                  type="button"
                  onClick={() => setSkewtOpen(false)}
                  className="absolute right-4 bottom-20 z-40 rounded-full border border-slate-700 bg-[#0b1220]/90 px-2.5 py-1.5 text-[10px] font-bold text-slate-200 shadow-2xl hover:bg-slate-800 hover:border-cyan-500 hover:text-cyan-200 transition"
                  title="Close Skew-T"
                  aria-label="Close Skew-T"
                >
                  ✕ Close
                </button>
                <AtmosphericAnalysisPanel
                  open
                  lat={analysisPoint.lat}
                  lon={analysisPoint.lon}
                  onClose={() => { setSkewtOpen(false); setSoundingSource(null); setAnalysisPoint(null); }}
                />
              </>
            )}
          </>
        )}
        {openSoundingMap && !quadMode && !expertMode && (
          <SoundingMapEntry isOpen={openSoundingMap} onClose={() => setOpenSoundingMap(false)} />
        )}
        {stormXRayOpen && selectedStorm && !quadMode && !expertMode && tab === 'Radar' && (
          <StormXRay
            open={stormXRayOpen}
            storm={selectedStorm}
            onClose={() => setStormXRayOpen(false)}
          />
        )}
        {camera3DOpen && !quadMode && !expertMode && tab === 'Radar' && (
          <VolumetricRadar
            siteId={STATE_TO_SITE[camera3DState] || 'KLZK'}
            onExit={() => setCamera3DOpen(false)}
          />
        )}
        {tab === '3D Radar' && !quadMode && !expertMode && !sounding3DOpen && !hodograph3DOpen && (
          <VolumetricRadar
            siteId={currentSite.id}
            onExit={() => { setTab('Radar'); }}
          />
        )}
      </div>

      {contextMenu && (
        <MapContextMenu
          lat={contextMenu.lat}
          lon={contextMenu.lon}
          x={contextMenu.x}
          y={contextMenu.y}
          onClose={() => setContextMenu(null)}
          onPointSounding={() => {
            const now = new Date();
            const dateStr = now.toISOString().slice(0, 8);
            const run = `${dateStr}${String(now.getUTCHours()).padStart(2, '0')}`;
            setAnalysisPoint({ lat: contextMenu.lat, lon: contextMenu.lon });
            setSoundingSource('HRRR');
            void fetchHRRRSounding(contextMenu.lat, contextMenu.lon, run, forecastHour);
            setSkewtOpen(true);
          }}
          onInspectLocation={() => {
            setInspectPoint({ lat: contextMenu.lat, lon: contextMenu.lon, key: Date.now() });
          }}
          onOpenStormXRay={() => {
            const nearest = nearestRadarSite(contextMenu.lat, contextMenu.lon, { network: 'NEXRAD' });
            setSelectedStorm({
              lat: contextMenu.lat,
              lon: contextMenu.lon,
              siteId: nearest?.site?.id || 'KLZK',
              siteName: nearest?.site?.name || 'Unknown',
              product: tab === 'Composite' ? compositeProduct : product,
              timestamp: null,
            });
            setStormXRayOpen(true);
          }}
          onCopyCoordinates={() => {
            void navigator.clipboard
              ?.writeText(`${contextMenu.lat.toFixed(4)}, ${contextMenu.lon.toFixed(4)}`)
              .catch(() => {});
          }}
          onSelectWarningRef={onSelectWarningRef}
          setCameraModal={setCameraModal}
          setCameraModalOpen={setCameraModalOpen}
          setSpotterReportModal={setSpotterReportModal}
          setSpotterReportOpen={setSpotterReportOpen}
          setStormReportMeta={setStormReportMeta}
          setStormReportOpen={setStormReportOpen}
          featureType={contextMenu.featureType}
          featureId={contextMenu.featureId}
          featureMeta={contextMenu.featureMeta}
          featureOptions={contextMenu.featureOptions}
          onSelectFeature={(feature) => setContextMenu((current) => current ? { ...current, ...feature } : current)}
        />
      )}

      {crossSectionMode && (
        <div className="pointer-events-none absolute left-1/2 top-20 z-40 -translate-x-1/2 rounded-xl border border-amber-400/60 bg-slate-950/95 px-4 py-3 text-center text-xs text-amber-100 shadow-2xl">
          <div className="font-black tracking-wide">XSEC TRANSECT SELECTION · {xsecProductLabel(controlProduct).toUpperCase()} · {xsecSiteLabel}</div>
          <div className="mt-1 text-[11px] text-slate-300">
            {crossSectionPreviewInfo
              ? `Transect ${crossSectionPreviewInfo.lengthKm.toFixed(1)} km (${(crossSectionPreviewInfo.lengthKm * 0.621371).toFixed(1)} mi) · bearing ${crossSectionPreviewInfo.bearingDegrees.toFixed(0)}°`
              : 'Click Point A, then click Point B on the map. Press Escape to cancel.'}
          </div>
          <div className="mt-0.5 text-[10px] text-slate-400">Limits: 0.1–300 km long, both endpoints within 460 km of {xsecSiteLabel}. Selected tilt {controlTilt}°.</div>
        </div>
      )}
      {crossSectionLoading && (
        <div className="absolute left-1/2 top-1/2 z-[80] -translate-x-1/2 -translate-y-1/2 rounded-xl border border-sky-700 bg-slate-950 px-5 py-4 text-sm font-bold text-sky-200 shadow-2xl">Extracting measured Level II reflectivity gates…</div>
      )}
      {crossSectionError && (
        <div className="absolute left-1/2 top-20 z-[80] -translate-x-1/2 rounded-xl border border-rose-500/60 bg-slate-950 px-4 py-3 text-xs text-rose-200 shadow-2xl">
          <div className="font-bold">XSEC unavailable</div>
          <div className="mt-1">{crossSectionError}</div>
          <button type="button" className="mt-2 rounded bg-slate-800 px-2 py-1 text-slate-100" onClick={() => setCrossSectionError(null)}>Dismiss</button>
        </div>
      )}
      {crossSectionResult && <CrossSectionModal data={crossSectionResult} onClose={() => setCrossSectionResult(null)} liveUpdates={crossSectionLiveUpdates} onToggleLiveUpdates={toggleCrossSectionLiveUpdates} />}
      {verticalProfileData && <VerticalProfileModal data={verticalProfileData} onClose={() => { setVerticalProfileData(null); setVerticalProfileError(null); }} />}
      {selectedMcd && (
        <MCDModal
          number={selectedMcd.number}
          issueTime={selectedMcd.issueTime}
          url={selectedMcd.url}
          onClose={() => setSelectedMcd(null)}
        />
      )}

      {bottomBarOpen ? (
        <WeatherWiseRadarCard
          mode={controlMode}
          siteId={controlSiteId}
          siteName={expertMode ? (RADAR_SITES.find((s) => s.id === controlSiteId || s.radarId === controlSiteId)?.name ?? currentSite.name) : currentSite.name}
          product={controlProduct}
          tilt={controlTilt}
          radarLocked={radarLocked}
          maxRefWindow={maxRefWindow}
          loopAvailable={timelineLoopAvailable}
          frameMetadata={playbackMeta ?? undefined}
          isPlaying={isPlaying}
          expanded={radarDrawerOpen}
          onExpandedChange={(next) => { setRadarDrawerOpen(next); if (next) setHsiOpen(false); }}
          onSelectProduct={(p) => {
            if (expertMode) {
              // Phase 18E: product changes apply to the addressed pane only.
              updateExpertPane(activeExpertPane, { product: p });
              setVolumeInspectorOpen(p === 'volume_scan');
              return;
            }
            if (controlMode === 'Composite') selectCompositeProduct(p);
            else selectRadarProduct(p);
            setVolumeInspectorOpen(p === 'volume_scan' && controlMode !== 'Composite');
          }}
          onSelectTilt={(t) => {
            if (expertMode) updateExpertPane(activeExpertPane, { tilt: t });
            else setTilt(t);
          }}
          onSelectMaxRefWindow={(w) => setMaxRefWindow(w)}
          onTogglePlay={() => setIsPlaying((p) => !p)}
          onClose={() => setBottomBarOpen(false)}
          colorTable={effectiveColorTable}
          onOpenWorkspaceSection={(section) => { setRadarWorkspaceSection(section); setRadarWorkspaceOpen(true); }}
          paletteStops={selectedCustomPalette?.stops ?? null}
          radarOpacity={controlRadarOpacity}
          onChangeRadarOpacity={(value: number) => {
            if (expertMode) updateExpertPane(activeExpertPane, { radarOpacity: value });
            else setRadarOpacity(value);
          }}
          smoothing={smoothing}
          onToggleSmoothing={(value: boolean) => setSmoothing(value)}
          clutterFloorDbz={clutterFloorDbz}
          onChangeClutterFloor={(dbz: number) => setClutterFloorDbz(dbz)}
          // Phase 18C: only the Level II products this app renders itself honor
          // the selected palette; IEM raster tiles carry a baked-in palette.
          paletteApplies={isLevel2Product(controlProduct)}
          // The palette family also has to match the product, so a reflectivity
          // table is not offered against a velocity product.
          paletteFamily={['super_res_vel', 'vel', 'srvel'].includes(controlProduct)
            ? 'velocity'
            : ['phi', 'cc', 'min_cc', 'zdr', 'kdp', 'sw'].includes(controlProduct)
              ? 'polarimetric'
              : 'reflectivity'}
          showFastScan={showFastScan}
          onToggleFastScan={() => setShowFastScan((v) => !v)}
          showRangeRings={showRangeRings}
          onToggleRangeRings={() => setShowRangeRings((v) => !v)}
          favorites={favoriteProducts}
          onToggleFavorite={(key) => setFavoriteProducts((prev) => prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key])}
          showStormTracks={showStormTracks}
          onToggleStormTracks={() => setShowStormTracks((v) => !v)}
          showRadarPills={showRadarPills}
          onToggleRadarPills={() => setShowRadarPills((v) => !v)}
          inspectionMode={inspectionMode}
          onToggleInspection={() => setInspectionMode((v) => !v)}
          satelliteBird={activeSatSel.bird}
          satelliteProductId={activeSatSel.productId}
          onSelectSatelliteBird={(bird) => {
            const b = bird as SatelliteSelection['bird'];
            const sectors = getSectorsForBird(b);
            const next = normalizeSatelliteSelection({ ...activeSatSel, bird: b, sector: sectors.some(s=>s.id===activeSatSel.sector)?activeSatSel.sector:sectors[0]?.id });
            setSatelliteSelection(next);
            if (quadMode) setQuadPanes((prev)=>prev.map((p)=>p.mode==='Satellite'?{...p,satelliteSelection:next}:p));
          }}
          onSelectSatelliteProduct={(id) => {
            const next = normalizeSatelliteSelection({ ...activeSatSel, productId: id as SatelliteSelection['productId'] });
            setSatelliteSelection(next);
            if (quadMode) setQuadPanes((prev)=>prev.map((p)=>p.mode==='Satellite'?{...p,satelliteSelection:next}:p));
          }}
          satelliteProducts={SATELLITE_PRODUCTS.map(p => ({ id: p.id, label: p.shortLabel, available: p.available }))}
          modelId={modelId}
          modelField={modelField}
          modelOptions={MODEL_CATALOG.map(m => ({ id: m.id, label: m.name.split('(')[0].trim(), status: m.status }))}
          modelFieldOptions={activeModel.fields.map(f => ({ id: f.id, label: f.label, status: f.status }))}
          onOpenModelControls={() => setOpenPanel('Models')}
          spcDay={spcDay}
          onSelectSpcDay={(d) => setSpcDay(d as SpcDay)}
          compositeProduct={compositeProduct}
          onSelectCompositeProduct={selectCompositeProduct}
        />
      ) : (
        <button type="button" onClick={() => setBottomBarOpen(true)} className="absolute bottom-14 left-3 z-30 rounded-md border border-slate-700 bg-[#111827] px-3 py-2 text-[11px] font-bold text-slate-200 shadow-xl hover:bg-slate-900">Controls ▴</button>
      )}

      {styledBanner && warningPopup && alertSettings.warningDisplayBehavior !== 'sidebar-only' && (
        <div
          role="status"
          aria-live="polite"
          aria-atomic="true"
          className={`warning-banner-enter absolute left-1/2 top-24 ${PANEL_Z.menu} w-[min(560px,calc(100vw-2rem))] -translate-x-1/2 rounded-2xl border bg-[#0b1220] p-4 text-left shadow-lg`}
          style={{ borderColor: styledBanner.color }}
        >
          <div className="flex items-start gap-3">
            <button
              type="button"
              onClick={() => openAlertOnMap(styledBanner.id)}
              onMouseEnter={() => { const target = alertFocusTarget(styledBanner); if (target) warmRadarForLocation(target.center[1], target.center[0]); }}
              className="min-w-0 flex-1 text-left"
            >
              <div className="flex items-center gap-2">
                <span className="rounded-md px-2 py-0.5 text-[10px] font-black uppercase tracking-wider text-white" style={{ backgroundColor: styledBanner.color }}>
                  {ALERT_CATEGORY_META[styledBanner.category].singular}
                </span>
                <span className="text-[11px] font-semibold text-slate-400">{styledBanner.severity}</span>
                {styledBanner.wfo && <span className="text-[11px] font-semibold text-slate-500">{styledBanner.wfo}</span>}
              </div>
              <div className="mt-1 text-sm font-black text-white">{styledBanner.event}</div>
              <div className="mt-1 line-clamp-2 text-xs text-slate-300">{styledBanner.headline}</div>
              <div className="mt-1 truncate text-[11px] text-slate-500">{styledBanner.areaDesc}</div>
              <div className="mt-2 text-[10px] font-bold text-sky-300">Click for detailed warning panel</div>
            </button>
            <button
              type="button"
              onClick={dismissBanner}
              className="shrink-0 rounded-full p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
              aria-label="Dismiss alert banner"
            >
              ✕
            </button>
          </div>
        </div>
      )}

      {notificationPreview && (
        <div
          data-notification-preview="true"
          role="status"
          aria-live="polite"
          className="warning-banner-enter absolute left-1/2 top-24 z-[65] w-[min(560px,calc(100vw-2rem))] -translate-x-1/2 rounded-2xl border border-sky-500 bg-[#0b1220] p-4 text-left shadow-lg"
        >
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <span className="rounded-md bg-sky-600 px-2 py-0.5 text-[10px] font-black uppercase tracking-wider text-white">Test</span>
                <span className="text-[11px] font-semibold text-slate-400">{notificationPreview.label}</span>
              </div>
              <div className="mt-1 text-sm font-black text-white">{notificationPreview.event}</div>
              <div className="mt-1 line-clamp-2 text-xs text-slate-300">This is a preview of the configured notification, tone, and voice.</div>
            </div>
            <button type="button" onClick={() => setNotificationPreview(null)} className="shrink-0 rounded-full p-1 text-slate-400 hover:bg-slate-800 hover:text-white" aria-label="Dismiss test notification">✕</button>
          </div>
        </div>
      )}



      {inspectPoint && (() => {
        const near = nearestRadarSite(inspectPoint.lat, inspectPoint.lon);
        const warns = styledAlerts.filter((a) => a.geometry && pointInGeometry([inspectPoint.lon, inspectPoint.lat] as any, a.geometry));
        return (
          <div data-weather-inspect="true" className="absolute left-3 top-40 z-40 w-[min(17rem,calc(100vw-1.5rem))] rounded-xl border border-cyan-700 bg-[#0b1220]/95 p-3 shadow-2xl">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-black uppercase tracking-wider text-cyan-300">Right-click inspection</span>
              <button type="button" onClick={() => setInspectPoint(null)} className="text-slate-400 hover:text-white" aria-label="Close inspection">✕</button>
            </div>
            <div className="mt-1 font-mono text-[11px] text-slate-300">{inspectPoint.lat.toFixed(3)}, {inspectPoint.lon.toFixed(3)}</div>
            {near && (
              <button
                type="button"
                onClick={() => { setRadarSite(near.site.id); setFocusTarget({ lat: near.site.lat, lon: near.site.lon, zoom: 8, ts: Date.now() }); }}
                className="mt-2 block w-full rounded border border-slate-700 bg-slate-900 px-2 py-1.5 text-left text-[11px] text-slate-200 hover:border-sky-500"
              >
                <span className="font-black text-white">{near.site.id}</span> · {near.site.name} · {Math.round(near.distanceKm)} km
                <span className="block text-[10px] text-sky-300">Jump to nearest radar →</span>
              </button>
            )}
            <div className="mt-2">
              <div className="text-[10px] font-black uppercase tracking-wider text-slate-400">Warnings at point ({warns.length})</div>
              {warns.length ? warns.slice(0, 4).map((a) => (
                <button key={a.id} type="button" onClick={() => openAlertOnMap(a.id)} className="mt-1 block w-full rounded border border-slate-700 bg-slate-900 px-2 py-1 text-left text-[11px] text-slate-200 hover:border-amber-500">
                  <b>{a.event}</b> · {a.wfo || a.senderName || ''}
                </button>
              )) : <div className="mt-1 text-[11px] text-slate-400">No active alerts at this point.</div>}
            </div>
            <button
              type="button"
              onClick={() => { setAnalysisPoint({ lat: inspectPoint.lat, lon: inspectPoint.lon }); setInspectPoint(null); }}
              className="mt-2 w-full rounded-full border border-cyan-600 bg-cyan-950/60 px-2 py-1.5 text-[11px] font-bold text-cyan-100 hover:bg-cyan-900/60"
            >
              Open sounding here →
            </button>
            {near && (
              <button
                type="button"
                onClick={() => { void fetchVerticalProfile(inspectPoint.lat, inspectPoint.lon); setInspectPoint(null); }}
                className="mt-1 w-full rounded-full border border-sky-600 bg-sky-950/60 px-2 py-1.5 text-[11px] font-bold text-sky-100 hover:bg-sky-900/60"
              >
                Vertical profile here →
              </button>
            )}
          </div>
        );
      })()}

      {(selectedAlert || alertLocationContext) && (
        <AlertDetailsPanel
          alert={selectedAlert}
          context={alertLocationContext}
          onClose={() => { setSelectedAlertId(null); setLocationContext(null); setAlertPanelPinned(false); }}
          onSelectAlert={(a) => openAlertOnMap(a.id)}
          pinned={alertPanelPinned}
          onTogglePin={() => setAlertPanelPinned((v) => !v)}
          onSelectReport={(report) => setSelectedReport(report)}
          onSelectNearestRadar={(site) => {
            setRadarSite(site.id);
            setFocusTarget({ lat: site.lat, lon: site.lon, zoom: 8, ts: Date.now() });
          }}
        />
      )}

      {selectedReport && <ReportDetailPopup report={selectedReport} onClose={() => setSelectedReport(null)} />}

      {analysisPoint && (
        <AtmosphericAnalysisPanel
          open
          lat={analysisPoint.lat}
          lon={analysisPoint.lon}
          onClose={() => { setAnalysisPoint(null); setSoundingPickArmed(false); }}
          // Phase 24B: re-point the analysis by clicking the map, without
          // leaving the Forecaster Workspace.
          // Arming the map's sounding tool is what makes the click land: the
          // map only forwards a click while that tool is active.
          onPickPoint={() => { setToolMode('sounding'); setSoundingPickArmed(true); }}
          pickingPoint={soundingPickArmed}
        />
      )}

      {toolboxOpen && (
        <div className={`absolute bottom-16 right-3 ${PANEL_Z.rail} w-[min(20rem,calc(100vw-1.5rem))]`}>
          <ToolboxPanel
            toolMode={toolMode}
            onSetToolMode={setToolMode}
            measurements={toolMeasurements}
            drawings={toolDrawings}
            onClearMeasurements={() => { setToolMeasurements([]); setToolRevision((v) => v + 1); }}
            onClearDrawings={() => { setToolDrawings([]); setToolRevision((v) => v + 1); }}
            onUndoDrawing={() => { setToolDrawings((d) => d.slice(0, -1)); }}
            onUpdateDrawing={(id, patch) => { setToolDrawings((d) => d.map((item) => item.id === id ? { ...item, ...patch } : item)); }}
            onDeleteDrawing={(id) => { setToolDrawings((d) => d.filter((item) => item.id !== id)); }}
            onExportPng={exportMapPng}
            onExportGif={exportMapGif}
            exportBusy={exportBusy}
            exportStatus={exportStatus}
            canExport={true}
            cursor={cursor}
            onCopyCoordinates={() => {
              if (cursor) void navigator.clipboard?.writeText(`${cursor.lat.toFixed(5)}, ${cursor.lon.toFixed(5)}`).catch(() => {});
            }}
          />
        </div>
      )}

      {alertSettingsOpen && (
        <AlertSettingsPanel
          settings={alertSettings}
          onChange={setAlertSettings}
          onClose={() => setAlertSettingsOpen(false)}
          onPreviewNotification={(test) => setNotificationPreview(test)}
          alerts={styledAlerts}
          customPolygons={toolDrawings.filter((d) => d.kind === 'polygon').map((d) => ({ id: d.id, label: d.label, points: d.points }))}
        />
      )}

      {menuOpen && (
        <div className={`fixed inset-0 ${PANEL_Z.menu} flex`}>
          <div className="w-64 max-w-[min(16rem,85vw)] bg-[#0b1220] border-r border-slate-800 p-3 shadow-lg text-slate-100 overflow-y-auto max-h-screen">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3 mb-3">
              <span className="font-black text-sm tracking-wide text-sky-300">MesoVortex</span>
              <button onClick={() => setMenuOpen(false)} className="text-slate-400 hover:text-white">✕</button>
            </div>
            {/* Phase 27A forecast discoverability: point sounding was buried
                behind Forecaster Workspace; this entry opens it directly at
                the map center without entering Expert mode. */}
            <button
              type="button"
              data-menu-sounding="true"
              onClick={() => { setAnalysisPoint({ lat: mapCenter.lat, lon: mapCenter.lon }); setMenuOpen(false); }}
              className={`mb-3 flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-[13px] font-semibold transition ${analysisPoint ? 'bg-sky-900/30 text-sky-300 border border-sky-700' : 'text-slate-200 border border-cyan-800 bg-cyan-950/30 hover:bg-cyan-900/40'}`}
            >
              <span>Point Sounding — Skew-T + Hodograph</span>
              {analysisPoint && <span className="text-[10px] text-sky-400">open</span>}
            </button>
            <nav aria-label="Workstation panels" className="space-y-3 text-[13px] font-semibold">
              {MENU_GROUPS.map((group) => (
                <div key={group.label}>
                  <div className="mb-1 px-1 text-[10px] font-black uppercase tracking-wider text-slate-500">{group.label}</div>
                  <div className="space-y-0.5">
                    {group.items.map(({ id, label }) => (
                      <button key={id} type="button"
                        aria-current={openPanel === id || (id === 'Alerts' && alertsOpen) ? 'page' : undefined}
                        onClick={() => {
                          if (id === 'METAR') setSurfaceSource('metar');
                          if (id === 'ASOS') setSurfaceSource('asos');
                          if (id === 'Alerts') {
                            setAlertsOpen(true);
                            setOpenPanel(null);
                            setMenuOpen(false);
                            return;
                          }
                          if (id === 'XSEC') {
                            setCrossSectionError(null);
                            setCrossSectionResult(null);
                            setCrossSectionMode((active) => !active);
                            setToolMode('none');
                            setExpertMode(false);
                            setQuadMode(false);
                            setMenuOpen(false);
                            return;
                          }
                          if (id === 'SOUNDING_MAP') {
                            setOpenSoundingMap(true);
                            setMenuOpen(false);
                            return;
                          }
                          if (id === 'SOUNDING_HRRR' || id === 'SOUNDING_RAOB') {
                            const pt = analysisPoint ?? { lat: mapCenter.lat, lon: mapCenter.lon };
                            setAnalysisPoint(pt);
                            setSoundingSource(id === 'SOUNDING_HRRR' ? 'HRRR' : 'RAOB');
                            if (id === 'SOUNDING_HRRR') {
                              const now = new Date();
                              const dateStr = now.toISOString().slice(0, 8);
                              const run = `${dateStr}${String(now.getUTCHours()).padStart(2, '0')}`;
                              void fetchHRRRSounding(pt.lat, pt.lon, run, forecastHour);
                            }
                            setSkewtOpen(true);
                            setMenuOpen(false);
                            return;
                          }
                          setOpenPanel(id);
                          setMenuOpen(false);
                        }}
                        className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-left transition ${openPanel===id ? 'bg-sky-900/30 text-sky-300 border border-sky-700' : 'text-slate-300 hover:bg-slate-800 hover:text-white'}`}>
                        <span>{label}</span>
                        {(openPanel === id || (id === 'XSEC' && crossSectionMode) || (id === 'Alerts' && alertsOpen)) && <span className="text-[10px] text-sky-400">open</span>}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </nav>
            <div className="mt-3 border-t border-slate-800 pt-3">
              <div className="mb-1 text-[10px] font-black uppercase tracking-wider text-slate-500">Map</div>
              <div className="flex flex-wrap gap-1">
                {([['custom-weather', 'Dark'], ['light', 'Light'], ['satellite', 'Satellite'], ['hybrid', 'Hybrid Satellite']] as const).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => { handleSelectBasemap(id); setMenuOpen(false); }}
                    className={`rounded-full border px-2.5 py-1 text-[11px] font-bold ${
                      basemap === id && themeMode !== 'adaptive' ? 'border-sky-600 bg-sky-900/30 text-sky-200' : 'border-slate-700 text-slate-400 hover:bg-slate-800'
                    }`}
                  >
                    {label}
                  </button>
                ))}
                <button
                  type="button"
                  data-theme-adaptive="true"
                  title="Basemap follows sunrise/sunset at the map center"
                  onClick={() => { setThemeMode('adaptive'); setMenuOpen(false); }}
                  className={`rounded-full border px-2.5 py-1 text-[11px] font-bold ${
                    themeMode === 'adaptive' ? 'border-sky-600 bg-sky-900/30 text-sky-200' : 'border-slate-700 text-slate-400 hover:bg-slate-800'
                  }`}
                >
                  Adaptive
                </button>
                {themeMode === 'adaptive' && (() => {
                  const now = new Date();
                  const day = isDaytimeAt(mapCenter.lat, mapCenter.lon, now);
                  const times = sunTimes(mapCenter.lat, mapCenter.lon, now);
                  const next = day ? times?.sunset : times?.sunrise;
                  return (
                    <div data-adaptive-period="true" className="w-full text-[10px] text-slate-500">
                      Adaptive: {day ? 'Day' : 'Night'} at map center{next ? ` · switches ${next.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}` : ' (polar)'}
                    </div>
                  );
                })()}
              </div>
              <button
                key="ToggleCameras"
                type="button"
                data-menu-cameras="true"
                onClick={() => { setShowCameras((v) => !v); setMenuOpen(false); }}
                className={`w-full rounded-lg px-3 py-2 text-left text-sm font-semibold transition ${showCameras ? 'bg-cyan-900/30 text-cyan-200 border border-cyan-700' : 'text-slate-300 hover:bg-slate-800 hover:text-white'}`}
              >
                {showCameras ? 'Hide' : 'Show'} Weather &amp; Traffic Cameras
              </button>
              {showCameras && availableCameraTypes.length > 0 && (
                <div className="mt-3 border-t border-slate-800 pt-3 px-2">
                  <div className="text-[10px] uppercase text-slate-500 mb-1 px-1">Camera type</div>
                  <div className="flex flex-wrap gap-1">
                    <button
                      key="CamTypeAll"
                      type="button"
                      onClick={() => setCameraTypeFilter(null)}
                      className={`rounded px-2 py-1 text-[10px] font-bold transition ${cameraTypeFilter === null ? 'bg-cyan-900/30 text-cyan-200 border border-cyan-700' : 'border-slate-700 bg-slate-800/50 text-slate-300 hover:bg-slate-700'}`}
                    >
                      All
                    </button>
                    {availableCameraTypes.map((t) => (
                      <button
                        key={`CamType-${t}`}
                        type="button"
                        onClick={() => setCameraTypeFilter(t)}
                        className={`rounded px-2 py-1 text-[10px] font-bold transition ${cameraTypeFilter === t ? 'bg-amber-900/30 text-amber-200 border border-amber-700' : 'border-slate-700 bg-slate-800/50 text-slate-300 hover:bg-slate-700'}`}
                      >
                        {t}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
            <div className="mt-4 border-t border-slate-800 pt-3">
              <button
                key="MesoAI"
                type="button"
                data-menu-mesoai="true"
                onClick={() => { setMesoaiOpen((v) => !v); setMenuOpen(false); }}
                className="w-full rounded-lg px-3 py-2 text-left text-sm font-semibold text-slate-300 transition hover:bg-slate-800 hover:text-white"
              >
                {mesoaiOpen ? 'Hide MesoAI Analysis' : 'Show MesoAI Analysis'}
              </button>
              <button
                key="HazardSeverityIndex"
                type="button"
                data-menu-hsi-toggle="true"
                onClick={() => { setHsiOpen((v) => !v); setMenuOpen(false); }}
                className="w-full rounded-lg px-3 py-2 text-left text-sm font-semibold text-slate-300 transition hover:bg-slate-800 hover:text-white"
              >
                {hsiOpen ? 'Hide' : 'Show'} Hazard Severity Index (HSI)
              </button>
              <button
                key="HsiDashboard"
                type="button"
                data-menu-hsi-dashboard="true"
                onClick={() => { setHsiDashboardOpen((v) => !v); setMenuOpen(false); }}
                className="w-full rounded-lg px-3 py-2 text-left text-sm font-semibold text-cyan-300 transition hover:bg-slate-800 hover:text-white"
              >
                {hsiDashboardOpen ? 'Hide HSI Dashboard' : 'HSI'}
              </button>
              <button
                key="RadarWorkspace"
                type="button"
                data-menu-radar-workspace="true"
                onClick={() => { setRadarWorkspaceOpen((v) => !v); setMenuOpen(false); }}
                className="w-full rounded-lg px-3 py-2 text-left text-sm font-semibold text-sky-300 transition hover:bg-slate-800 hover:text-white"
              >
                {radarWorkspaceOpen ? 'Hide Radar Workspace' : 'Radar Workspace'}
              </button>
              <button
                key="LightningWorkspace"
                type="button"
                data-menu-lightning-workspace="true"
                onClick={() => { setLightningWorkspaceOpen((v) => !v); setMenuOpen(false); }}
                className="w-full rounded-lg px-3 py-2 text-left text-sm font-semibold text-amber-300 transition hover:bg-slate-800 hover:text-white"
              >
                {lightningWorkspaceOpen ? 'Hide Lightning Workspace' : 'Lightning Workspace'}
              </button>
              <button
                key="ForecasterToolbox"
                type="button"
                data-menu-toolbox="true"
                onClick={() => { setToolboxOpen((v) => !v); setMenuOpen(false); }}
                className="w-full rounded-lg px-3 py-2 text-left text-sm font-semibold text-slate-300 transition hover:bg-slate-800 hover:text-white"
              >
                {toolboxOpen ? 'Hide' : 'Show'} Forecaster Toolbox
              </button>
              <button
                key="BroadcastWorkspace"
                type="button"
                data-menu-broadcast="true"
                onClick={() => { setBroadcastMode((v) => !v); setMenuOpen(false); }}
                className="w-full rounded-lg px-3 py-2 text-left text-sm font-semibold text-slate-300 transition hover:bg-slate-800 hover:text-white"
              >
                {broadcastMode ? 'Exit' : 'Enter'} Broadcast Mode
              </button>
              <button
                key="TropicalMode"
                type="button"
                data-menu-tropical="true"
                onClick={() => { setTab('Satellite'); setShowHurricanes(true); setOpenPanel('Tropics'); setMenuOpen(false); }}
                className="w-full rounded-lg px-3 py-2 text-left text-sm font-semibold text-slate-300 transition hover:bg-slate-800 hover:text-white"
              >
                Open Tropical Mode
              </button>
              <button
                key="ForecasterWorkspace"
                type="button"
                data-menu-forecaster-workspace="true"
                onClick={() => {
                  const next = !forecasterWorkspace;
                  setForecasterWorkspace(next);
                  setExpertMode(next);
                  setQuadMode(false);
                  setExpertPaneCount(2);
                  if (next) {
                    setLeftPane('Radar');
                    setRightPane('Satellite');
                    setAnalysisPoint({ lat: mapCenter.lat, lon: mapCenter.lon });
                  } else setAnalysisPoint(null);
                  setMenuOpen(false);
                }}
                className="w-full rounded-lg px-3 py-2 text-left text-sm font-semibold text-slate-300 transition hover:bg-slate-800 hover:text-white"
              >
                {forecasterWorkspace ? 'Close' : 'Open'} Forecaster Workspace
              </button>
              <button
                type="button"
                data-menu-expert-preset="true"
                onClick={() => {
                  // Phase 29C prototype preset (existing panes only): Satellite | CAPE | Dewpoint | Radar.
                  setForecasterWorkspace(false);
                  setExpertMode(true);
                  setQuadMode(false);
                  setExpertPaneCount(4);
                  updateExpertPane('left', { mode: 'Satellite' });
                  updateExpertPane('right', { mode: 'Models', modelId: 'gdps', modelField: 'sbcape' });
                  updateExpertPane('third', { mode: 'Models', modelId: 'gdps', modelField: 'dewpoint' });
                  updateExpertPane('fourth', { mode: 'Radar', product: 'super_res_ref' });
                  // Layered prototype: satellite imagery under the radar pane.
                  setShowSatelliteOverlay(true);
                  setMenuOpen(false);
                }}
                className="w-full rounded-lg px-3 py-2 text-left text-sm font-semibold text-slate-300 transition hover:bg-slate-800 hover:text-white"
              >
                Expert Preset: Satellite + CAPE + Dewpoint + Radar
              </button>
              <a
                href="/about"
                data-menu-about="true"
                onClick={() => setMenuOpen(false)}
                className="block w-full rounded-lg px-3 py-2 text-left text-sm font-semibold text-slate-300 transition hover:bg-slate-800 hover:text-white"
              >
                Credits &amp; About
              </a>
            </div>
            <div className="mt-4 border-t border-slate-800 pt-3 text-[10px] text-slate-500">
              Weather data first. Panels open on demand.
            </div>
          </div>
          <div className="flex-1 bg-[#050a12]/80" onClick={() => setMenuOpen(false)} />
        </div>
      )}

      {openPanel && (
        <div className={`absolute right-4 top-20 bottom-24 ${PANEL_Z.rail} w-[22rem] max-h-[72vh] overflow-auto rounded-md border border-slate-700 bg-[#111827] p-4 shadow-lg text-slate-100`}>
          <div className="flex items-center justify-between gap-2 mb-3">
            <div className="min-w-0">
              <div className="truncate text-[11px] font-black uppercase tracking-wider text-sky-300">{PANEL_LABELS[openPanel] ?? openPanel}</div>
              <div className="text-[10px] text-slate-500">Esc closes this panel</div>
            </div>
            <button type="button" onClick={() => setOpenPanel(null)} className="rounded-md px-2 py-0.5 text-slate-400 hover:bg-slate-800 hover:text-white" aria-label="Close panel">✕</button>
          </div>

          {openPanel === 'Surface' && (
            <SurfaceLayersPanel
              layers={surfaceLayers}
              statuses={surfaceLayerStatus}
              counts={surfaceLayerCounts}
              stations={surfaceStationPlots}
              errors={surfaceLayerErrors}
              onToggle={toggleSurfaceLayer}
              onFocusStation={focusSurfaceStation}
              selectedStation={selectedStation}
              onClearStation={() => setSelectedStation(null)}
              favoriteIds={favoriteStations.map((f) => f.id)}
              onToggleFavorite={toggleFavoriteStation}
              favorites={favoriteStations}
              onFocusFavorite={(f) => { setFocusTarget({ lat: f.lat, lon: f.lon, zoom: Math.max(8, mapCenter.zoom), ts: Date.now() }); }}
              observationMode={observationMode}
              observationSubMode={observationSubMode}
              onToggleObservationMode={() => { setObservationMode((v) => !v); setTab('Radar'); setOpenPanel('Surface'); }}
              onSetObservationSubMode={(m) => { setObservationSubMode(m); if (m === 'station-inspection') setObservationMode(true); }}
              stormReports={spotterReportsForContext}
            />
          )}

          {openPanel === 'METAR' && (
            <div className="space-y-3">
              <label className="flex items-center gap-2 text-[11px] font-bold cursor-pointer" title={surfaceSource === 'asos' ? 'ASOS/AWOS stations are plotted by the Aviation layer' : 'METAR stations'}>
                <input
                  type="checkbox"
                  checked={surfaceSource === 'asos' ? surfaceLayers.aviation : surfaceLayers.metar}
                  onChange={(e) => {
                    // Phase 21C fix: with ASOS selected the checkbox used to write
                    // the METAR layer, so it controlled a layer the panel was not
                    // showing. It now writes the layer this view actually plots.
                    const layer = surfaceSource === 'asos' ? 'aviation' : 'metar';
                    if (layer === 'metar') setShowMetars(e.target.checked);
                    toggleSurfaceLayer(layer, e.target.checked);
                  }}
                />
                Show stations on map
              </label>
              <div data-surface-source-toggle="true" className="flex gap-1.5">
                {(['metar', 'asos'] as SurfaceSource[]).map((value) => (
                  <button
                    key={value}
                    type="button"
                    onClick={() => setSurfaceSource(value)}
                    className={`flex-1 rounded-md border px-2 py-1 text-[10px] font-bold uppercase tracking-wide ${
                      surfaceSource === value
                        ? 'border-sky-600 bg-sky-900/30 text-sky-300'
                        : 'border-slate-700 text-slate-400 hover:bg-slate-800'
                    }`}
                  >
                    {value === 'metar' ? 'METAR' : 'ASOS'}
                  </button>
                ))}
              </div>
              <METARPanel
                center={mapCenter}
                features={Array.isArray(surfaceGeoJson?.features)
                  ? surfaceGeoJson.features.filter((feature: any) => feature?.properties?.surfaceLayer === (surfaceSource === 'asos' ? 'aviation' : 'metar'))
                  : []}
                source={surfaceSource}
                status={surfaceStatus}
                error={surfaceError}
              />
            </div>
          )}

          {openPanel === 'Spotters' && (
            <div className="space-y-2 text-[11px] text-slate-300">
              <label className="flex items-center gap-2 font-bold cursor-pointer"><input type="checkbox" checked={showSpotters} onChange={(e)=>setShowSpotters(e.target.checked)} />Spotters</label>
              <label className="flex items-center gap-2 font-bold cursor-pointer"><input type="checkbox" checked={showSpotterReports} onChange={(e)=>setShowSpotterReports(e.target.checked)} />Spotter Reports</label>
              <div className="grid grid-cols-2 gap-1">
                {[['tornado','Tornado'],['funnel','Funnel Cloud'],['wallCloud','Wall Cloud'],['hail','Hail'],['wind','Wind Damage'],['flooding','Flooding']].map(([key,label]) => (
                  <label key={key} className="flex items-center gap-1.5 cursor-pointer">
                    <input type="checkbox" checked={(spotterFilters as any)[key]} onChange={(e)=>setSpotterFilters((prev)=>({...prev,[key]:e.target.checked}))} />
                    <span>{label}</span>
                  </label>
                ))}
              </div>
              <div className="text-[10px] text-slate-500">No permanent map card. Data appears on map only as layers when enabled.</div>
            </div>
          )}

          {openPanel === 'Reports' && (
            <div className="space-y-2 text-[11px] text-slate-300">
              <label className="flex items-center gap-2 font-bold cursor-pointer"><input type="checkbox" checked={showLSR} onChange={(e)=>setShowLSR(e.target.checked)} />Local Storm Reports</label>
              <label className="flex items-center gap-2 font-bold cursor-pointer"><input type="checkbox" checked={showSpotterReports} onChange={(e)=>setShowSpotterReports(e.target.checked)} />Spotter Reports</label>
              <div className="text-[10px] text-slate-500">Reports are shown on-map as data layers; details available on click/inspection where supported.</div>
            </div>
          )}

          {openPanel === 'Models' && (
            <div className="space-y-2 text-[11px] text-slate-300">
              <input value={modelSearch} onChange={(e)=>setModelSearch(e.target.value)} placeholder="Search models..." className="w-full rounded-md border border-slate-700 bg-slate-900 px-2 py-1.5 text-[11px] text-slate-200 outline-none placeholder:text-slate-500" />
              <label className="block"><div className="mb-1 text-[10px] font-bold uppercase tracking-wider text-slate-500">Model</div>
                <select value={modelId} onChange={(e)=>{ const id=e.target.value; setModelId(id); setModelField(modelFieldForSelection(id, modelField)); }} className="w-full rounded-md border border-slate-700 bg-slate-900 px-2 py-1.5 text-[11px] font-semibold text-slate-200 outline-none">
                  {MODEL_CATALOG.filter(m=>{ const q=modelSearch.toLowerCase().trim(); return !q || m.name.toLowerCase().includes(q) || m.category.toLowerCase().includes(q) || m.id.includes(q); }).map(m=> <option key={m.id} value={m.id}>{m.status==='READY_NOW'?'':'⛔ '}{m.name}</option>)}
                </select></label>
              <label className="block"><div className="mb-1 text-[10px] font-bold uppercase tracking-wider text-slate-500">Product selection</div>
                <select value={modelField} onChange={(e)=>setModelField(e.target.value)} className="w-full rounded-md border border-slate-700 bg-slate-900 px-2 py-1.5 text-[11px] font-semibold text-slate-200 outline-none">
                  {activeModel.fields.map(f=> <option key={f.id} value={f.id}>{f.status==='READY_NOW'?'':'⛔ '}{f.label}</option>)}
                </select></label>
              <div className="grid grid-cols-2 gap-2">
                <label className="block"><div className="mb-1 text-[10px] font-bold uppercase tracking-wider text-slate-500">Run</div>
                  {modelId === 'hrrr' ? (
                    <select value={modelRun} onChange={(e)=>setModelRun(e.target.value)} className="w-full rounded-md border border-slate-700 bg-slate-900 px-2 py-1.5 text-[11px]">
                      {[0,1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18].map(h => {
                        const runStr = `${new Date().toISOString().slice(0,8)}${String(h).padStart(2,'0')}`;
                        return <option key={runStr} value={runStr}>{String(h).padStart(2,'0')}Z</option>;
                      })}
                    </select>
                  ) : (
                    <select value={modelRun} onChange={(e)=>setModelRun(e.target.value)} className="w-full rounded-md border border-slate-700 bg-slate-900 px-2 py-1.5 text-[11px]"><option value="latest">Latest</option></select>
                  )}
                </label>
                {modelId === 'hrrr' || /\{(hour|fhour|forecastHour)\}/i.test(activeModelField?.tileUrlTemplate || '') ? (
                  <label className="block"><div className="mb-1 text-[10px] font-bold uppercase tracking-wider text-slate-500">Forecast Hour</div><select value={modelForecastHour} onChange={(e)=>{ const h=Number(e.target.value); setModelForecastHour(h); setForecastHour(h); }} className="w-full rounded-md border border-slate-700 bg-slate-900 px-2 py-1.5 text-[11px]">{[0,1,3,6,12,24,48].map(h=> <option key={h} value={h}>F{String(h).padStart(3,'0')}</option>)}</select></label>
                ) : (
                  <div><div className="mb-1 text-[10px] font-bold uppercase tracking-wider text-slate-500">Forecast Hour</div><div className="rounded-md border border-slate-800 bg-slate-900 px-2 py-1.5 text-[10px] text-slate-500">Latest run (F0) — hour not wired for this layer</div></div>
                )}
              </div>
              <div className="rounded-lg border border-slate-800 bg-[#111827] p-2 space-y-1 text-[10px]">
                <div><span className="text-slate-500">Source:</span> {activeModel.source}</div>
                <div><span className="text-slate-500">Run:</span> {modelRun==='latest'?'Latest available':modelRun}</div>
                <div><span className="text-slate-500">Forecast hour:</span> {/\{(hour|fhour|forecastHour)\}/i.test(activeModelField?.tileUrlTemplate || '') ? `F${String(modelForecastHour).padStart(3,'0')}` : 'Latest run (F0) — hour not wired for this layer'}</div>
                <div><span className="text-slate-500">Update:</span> {activeModel.updateFrequency || 'Unknown'}</div>
                <div><span className="text-slate-500">Availability:</span> {activeModelField.status==='READY_NOW' ? <span className="text-emerald-300">Available</span> : <span className="text-amber-300">DATA UNAVAILABLE — {activeModelField.note || activeModel.status}</span>}</div>
                <div><span className="text-slate-500">License:</span> {activeModel.license}</div>
              </div>
              {/* Phase 29E: capability matrix + briefing below the working
                  selectors (were pushing daily controls down the panel). */}
              <ForecastWorkspace vtxInputs={{
                alerts: {
                  warnings: styledAlerts.filter((a) => a.category === 'warning').length,
                  watches: styledAlerts.filter((a) => a.category === 'watch').length,
                  advisories: styledAlerts.filter((a) => a.category === 'advisory' || a.category === 'statement' || a.category === 'other').length,
                  total: styledAlerts.length,
                },
                spc: { label: activeOutlookProduct.label, day: activeOutlookDay, hazard: spcHazard },
              }} />
            </div>
          )}

          {openPanel === 'Satellite' && (
            <div className="space-y-2 text-[11px] text-slate-300">
              <button type="button" onClick={() => setOpenPanel('SatelliteHistory')} className="w-full rounded-md border border-slate-700 bg-[#111827] px-2 py-1.5 text-[11px] font-bold text-slate-200 hover:bg-slate-800">GOES History & Playback</button>
              <div className="grid grid-cols-2 gap-2">
                <label className="block"><div className="mb-1 text-[10px] font-bold uppercase tracking-wider text-slate-500">Satellite</div>
                  <select value={activeSatSel.bird} onChange={(e)=>{ const bird=e.target.value as SatelliteSelection['bird']; const sectors=getSectorsForBird(bird); const next=normalizeSatelliteSelection({ ...activeSatSel, bird, sector: sectors.some(s=>s.id===activeSatSel.sector)?activeSatSel.sector:sectors[0]?.id }); setSatelliteSelection(next); if(quadMode) setQuadPanes((prev)=>prev.map((p)=>p.mode==='Satellite'?{...p,satelliteSelection:next}:p)); }} className="w-full rounded-md border border-slate-700 bg-slate-900 px-2 py-1.5 text-[11px] font-semibold text-slate-200 outline-none">
                    {SATELLITE_BIRD_GROUPS.map((group) => (
                      <optgroup key={group.id} label={group.label}>
                        {group.birds.map((id) => <option key={id} value={id}>{SATELLITE_BIRDS.find((b) => b.id === id)?.label || id}</option>)}
                      </optgroup>
                    ))}
                  </select></label>
                <label className="block"><div className="mb-1 text-[10px] font-bold uppercase tracking-wider text-slate-500">Sector</div>
                  <select value={activeSatSel.sector} onChange={(e)=>{ const next=normalizeSatelliteSelection({ ...activeSatSel, sector: e.target.value as SatelliteSelection['sector'] }); setSatelliteSelection(next); if(quadMode) setQuadPanes((prev)=>prev.map((p)=>p.mode==='Satellite'?{...p,satelliteSelection:next}:p)); }} className="w-full rounded-md border border-slate-700 bg-slate-900 px-2 py-1.5 text-[11px] font-semibold text-slate-200 outline-none">
                    {getSectorsForBird(activeSatSel.bird).map((s)=> <option key={s.id} value={s.id}>{s.label}</option>)}
                  </select></label>
              </div>
              <label className="block"><div className="mb-1 text-[10px] font-bold uppercase tracking-wider text-slate-500">Product</div>
                <select value={activeSatSel.productId} onChange={(e)=>{ const next=normalizeSatelliteSelection({ ...activeSatSel, productId: e.target.value as SatelliteSelection['productId'] }); setSatelliteSelection(next); if(quadMode) setQuadPanes((prev)=>prev.map((p)=>p.mode==='Satellite'?{...p,satelliteSelection:next}:p)); }} className="w-full rounded-md border border-slate-700 bg-slate-900 px-2 py-1.5 text-[11px] font-semibold text-slate-200 outline-none">
                  {['Featured','Visible/IR','Water Vapor','RGB','Channels'].map((group)=>{ const items=SATELLITE_PRODUCTS.filter((p)=>p.group===group); if(!items.length) return null; return <optgroup key={group} label={group}>{items.map((p)=> <option key={p.id} value={p.id} disabled={!p.available}>{p.available ? '' : '⛔ '}{p.label}</option>)}</optgroup>; })}
                </select></label>
              {!activeSatDef.available && <div className="rounded-md border border-amber-500/40 bg-amber-500/10 px-2 py-1 text-[10px] font-semibold text-amber-300">DATA UNAVAILABLE — {activeSatDef.unavailableReason || 'No verified real tile source'}</div>}
              <div className="text-[10px] text-slate-500">{activeSatDef.description}</div>
              <div className="rounded-lg border border-slate-800 bg-[#111827] p-2 space-y-1.5">
                <div className="text-[10px] font-black uppercase tracking-wider text-slate-400">Overlays</div>
                <label className="flex items-center gap-2 font-bold cursor-pointer"><input type="checkbox" checked={showSatelliteOverlay} onChange={(e)=>setShowSatelliteOverlay(e.target.checked)} />Satellite over radar/composite</label>
                <label className="block text-[10px] text-slate-400">Opacity: {satelliteOverlayOpacity}%
                  <input type="range" min={10} max={90} step={5} value={satelliteOverlayOpacity} onChange={(e)=>setSatelliteOverlayOpacity(Number(e.target.value))} className="w-full accent-sky-400" aria-label="Satellite overlay opacity" />
                </label>
                <div className="text-[10px] text-slate-500">Warnings, reports, observations and GLM remain independently toggled layers in their own panels.</div>
              </div>
            </div>
          )}

          {openPanel === 'Tropics' && (
            <>
              <TropicalWorkspace showHurricanes={showHurricanes} onToggle={setShowHurricanes} jtwcProducts={jtwcProducts} />
              <div className="sr-only">No placeholder storms.</div>
            </>
          )}

          {openPanel === 'SatelliteHistory' && (
            <SatelliteHistoryPanel bird={activeSatSel.bird === 'goes-west' ? 'goes-west' : 'goes-east'} onClose={() => setOpenPanel(null)} />
          )}

          {openPanel === 'Discussions' && (
            <div className="space-y-2 text-[11px] text-slate-300">
              <label className="flex items-center gap-2 font-bold cursor-pointer"><input type="checkbox" checked={showMCD} onChange={(e)=>setShowMCD(e.target.checked)} />SPC Mesoscale Discussions</label>
              <div className="text-[10px] text-slate-500">MCD polygons render on map when enabled. Click a polygon to read the official discussion text.</div>
            </div>
          )}

          {openPanel === 'AFD' && (
            <AFDWorkspace lat={currentSite?.lat} lon={currentSite?.lon} />
          )}

          {openPanel === 'Lightning' && (
            <div className="space-y-2 text-[11px] text-slate-300">
              <label className="flex items-center gap-2 font-bold cursor-pointer"><input type="checkbox" checked={showLightning} onChange={(e)=>setShowLightning(e.target.checked)} />GLM Lightning</label>
              <div className="rounded-lg border border-slate-800 bg-[#111827] p-2 space-y-1 text-[10px]">
                <div><span className="text-slate-500">Source:</span> NOAA GOES-R GLM-L2-LCFA (AWS Open Data)</div>
                <div><span className="text-slate-500">Availability:</span> {showLightning ? 'Enabled (data-dependent)' : 'Disabled by user'}</div>
                <div className="text-slate-500">No synthetic lightning. Data unavailable is shown in-layer behavior, not permanent cards.</div>
              </div>
            </div>
          )}

          {openPanel === 'Settings' && (
            <div className="space-y-3 text-[11px] text-slate-300 max-h-[70vh] overflow-auto pr-1">
              <div data-settings-nav="true" className="sticky top-0 z-10 -mx-1 space-y-1 border-b border-slate-800 bg-[#111827]/95 px-1 pb-2 pt-1 backdrop-blur">
                <input
                  value={settingsSearch}
                  onChange={(e) => setSettingsSearch(e.target.value)}
                  placeholder="Search settings sections…"
                  aria-label="Search settings sections"
                  data-settings-search="true"
                  className="w-full rounded border border-slate-700 bg-slate-900 px-2 py-1 text-[11px] text-slate-200 outline-none placeholder:text-slate-600"
                />
                <div className="flex flex-wrap gap-1">
                  {SETTINGS_SECTIONS.filter((section) => section.label.toLowerCase().includes(settingsSearch.trim().toLowerCase()) || section.id.includes(settingsSearch.trim().toLowerCase())).map((section) => (
                    <button
                      key={section.id}
                      type="button"
                      onClick={() => goToSettingsSection(section.id)}
                      aria-current={settingsSection === section.id ? 'true' : undefined}
                      title={`Jump to ${section.label}`}
                      className={`rounded-full border px-2 py-0.5 text-[10px] font-bold transition ${
                        settingsSection === section.id
                          ? 'border-sky-500 bg-sky-900/40 text-sky-200'
                          : 'border-slate-700 text-slate-400 hover:bg-slate-800 hover:text-white'
                      }`}
                    >
                      {section.label}
                    </button>
                  ))}
                </div>
                <div className="flex items-center justify-between text-[10px] text-slate-500">
                  <span data-settings-current={settingsSection}>Current: {SETTINGS_SECTIONS.find((s) => s.id === settingsSection)?.label ?? settingsSection}</span>
                  <span data-settings-last-restored={settingsLastRestored ?? ''}>
                    {settingsLastRestored ? `Last section remembered: ${SETTINGS_SECTIONS.find((s) => s.id === settingsLastRestored)?.label ?? settingsLastRestored}` : 'Last section: default'}
                  </span>
                </div>
              </div>

<div id="settings-section-severe" className="scroll-mt-12 rounded-lg border border-sky-700/60 bg-sky-950/20 p-2 space-y-2" data-settings-section="severe">
                <div className="text-[10px] font-black uppercase tracking-wider text-sky-400">Severe Weather</div>
                {/* Phase 21C: this section used to carry a second copy of the radar
                    overlay switches (lightning, range rings, storm tracks,
                    spotters, tower pills, auto radar) plus opacity, smoothing,
                    clutter filter and tile fade — all of which the Radar
                    Workspace owns. They are gone from here; these buttons open
                    the owning surface at the section that holds the control. */}
                <div className="flex flex-wrap gap-1">
                  <button type="button" onClick={() => { setRadarWorkspaceSection('site'); setRadarWorkspaceOpen(true); }} className="rounded-full border border-sky-600 bg-sky-900/40 px-2.5 py-1 text-[11px] font-bold text-sky-200 hover:bg-sky-800/60">Radar site & auto radar</button>
                  <button type="button" onClick={() => { setRadarWorkspaceSection('products'); setRadarWorkspaceOpen(true); }} className="rounded-full border border-sky-600 bg-sky-900/40 px-2.5 py-1 text-[11px] font-bold text-sky-200 hover:bg-sky-800/60">Radar products & tilts</button>
                  <button type="button" onClick={() => { setRadarWorkspaceSection('overlays'); setRadarWorkspaceOpen(true); }} className="rounded-full border border-sky-600 bg-sky-900/40 px-2.5 py-1 text-[11px] font-bold text-sky-200 hover:bg-sky-800/60">Radar overlays</button>
                  <button type="button" onClick={() => { setRadarWorkspaceSection('display'); setRadarWorkspaceOpen(true); }} className="rounded-full border border-sky-600 bg-sky-900/40 px-2.5 py-1 text-[11px] font-bold text-sky-200 hover:bg-sky-800/60">How the radar reads</button>
                  <button type="button" onClick={() => { setLightningWorkspaceOpen(true); }} className="rounded-full border border-amber-500/60 bg-amber-900/30 px-2.5 py-1 text-[11px] font-bold text-amber-200 hover:bg-amber-800/50">Lightning</button>
                  <button type="button" onClick={() => { setToolboxOpen(true); }} className="rounded-full border border-slate-600 bg-slate-800 px-2.5 py-1 text-[11px] font-bold text-slate-200 hover:bg-slate-700">Storm analysis</button>
                </div>
                <label className="flex items-center gap-2 font-bold cursor-pointer" title="Alert policy lives in Alert Settings; this only shows the warning polygons">
                  <input type="checkbox" checked={mapWarnings} onChange={(e)=>setShowWarnings(e.target.checked)} />Warning polygons on the map
                </label>
                <button type="button" onClick={()=>setAlertSettingsOpen(true)} className="w-full rounded-lg bg-slate-800 px-3 py-2 text-left text-[11px] font-bold text-slate-200 hover:bg-slate-700">
                  Alert Settings (per-event-type visibility, voice, colours) →
                </button>
                <div className="text-[10px] leading-snug text-slate-500">
                  Radar display controls live in the Radar Workspace; they were duplicated here and this section only linked now.
                </div>
              </div>

              <div id="settings-section-flooding" className="scroll-mt-12 rounded-lg border border-slate-800 bg-[#111827] p-2 space-y-2" data-settings-section="flooding">
                <div className="text-[10px] font-black uppercase tracking-wider text-cyan-400">Flooding</div>
                <div className="flex flex-wrap gap-1">
                  <button type="button" onClick={() => { setRadarWorkspaceOpen(true); setRadarWorkspaceSection('color-tables'); }} className="rounded-full border border-cyan-600 bg-cyan-900/40 px-2.5 py-1 text-[11px] font-bold text-cyan-200 hover:bg-cyan-800/60">QPE products</button>
                  <button type="button" onClick={() => { setToolboxOpen(true); }} className="rounded-full border border-slate-600 bg-slate-800 px-2.5 py-1 text-[11px] font-bold text-slate-200 hover:bg-slate-700">Basin tools</button>
                </div>
                <label className="flex items-center gap-2 font-bold cursor-pointer"><input type="checkbox" checked={showCounties} onChange={(e)=>setShowCounties(e.target.checked)} />County boundaries</label>
                <label className="flex items-center gap-2 font-bold cursor-pointer"><input type="checkbox" checked={showRangeRings} onChange={(e)=>setShowRangeRings(e.target.checked)} />Range rings</label>
                <label className="flex items-center gap-2 font-bold cursor-pointer"><input type="checkbox" checked={showLightning} onChange={(e)=>setShowLightning(e.target.checked)} />Lightning (heavy-rain cores)</label>
                <div className="border-t border-slate-800 pt-2">
                  <div className="mb-1 text-[10px] font-black uppercase tracking-wider text-slate-400">Surface observations</div>
                  <label className="flex items-center gap-2 font-bold cursor-pointer">
                    <input type="checkbox" checked={surfaceLayers.observations} onChange={(e)=>toggleSurfaceLayer('observations', e.target.checked)} />
                    OBSERVATIONS (all supported networks)
                  </label>
                  <details>
                    <summary className="cursor-pointer text-[10px] text-slate-400">Network-specific controls (advanced)</summary>
                    <div className="mt-1 space-y-1">
                      {OBSERVATION_MASTER_LAYERS.map((id) => {
                        const layer = SURFACE_LAYERS.find((l) => l.id === id);
                        return (
                          <label key={id} className={`flex items-center gap-2 font-bold ${surfaceLayers.observations ? 'text-slate-500' : 'cursor-pointer'}`}>
                            <input type="checkbox" checked={surfaceLayers.observations || surfaceLayers[id]} disabled={surfaceLayers.observations} onChange={(e)=>toggleSurfaceLayer(id, e.target.checked)} />
                            {layer?.name ?? id.toUpperCase()}
                          </label>
                        );
                      })}
                    </div>
                  </details>
                </div>
                <div className="border-t border-slate-800 pt-2">
                  <div className="mb-1 flex items-center justify-between text-[10px] font-black uppercase tracking-wider text-slate-400"><span>Radar opacity</span><span className="font-mono">{Math.round(radarOpacity * 100)}%</span></div>
                  <input type="range" min={0.2} max={1} step={0.02} value={radarOpacity} onChange={(e)=>setRadarOpacity(Number(e.target.value))} className="w-full" aria-label="Radar opacity" />
                </div>
                <div className="text-[10px] leading-snug text-slate-500">
                  Rainfall products (1-hour, storm-total and 3-hour QPE) live in the Radar Workspace so the product and its colour table can never disagree.
                </div>
              </div>

              <div id="settings-section-winter" className="scroll-mt-12 rounded-lg border border-slate-800 bg-[#111827] p-2 space-y-2" data-settings-section="winter">
                <div className="text-[10px] font-black uppercase tracking-wider text-slate-300">Winter</div>
                <div className="text-[10px] leading-snug text-slate-400">
                  No dedicated winter dataset is verified in this build. These are the winter-relevant controls that do exist; everything else a winter workflow needs is reached through the workspaces named here.
                </div>
                <div>
                  <div className="text-[10px] font-black uppercase tracking-wider text-slate-500">Velocity Units</div>
                  <div className="mt-1 flex gap-1">
                    {(['mph','knots','kmh'] as const).map(u => (
                      <button key={u} type="button" onClick={()=>setVelocityUnit(u)} className={`rounded-full px-2 py-1 text-[11px] font-bold ${velocityUnit===u?'bg-cyan-600 text-white':'bg-slate-800 text-slate-200'}`}>{u==='kmh'?'km/h':u}</button>
                    ))}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] font-black uppercase tracking-wider text-slate-500">Surface observations</div>
                  <label className="mt-1 flex items-center gap-2 font-bold cursor-pointer">
                    <input type="checkbox" checked={surfaceLayers.observations} onChange={(e)=>toggleSurfaceLayer('observations', e.target.checked)} />
                    OBSERVATIONS (all supported networks)
                  </label>
                  <div className="text-[10px] leading-snug text-slate-500">Temperature, dew point and pressure from every verified surface network, plotted with frozen-precip aware text labels.</div>
                </div>
                <div className="flex flex-wrap gap-1">
                  <button type="button" onClick={() => { setRadarWorkspaceOpen(true); }} className="rounded-full border border-sky-600 bg-sky-900/40 px-2.5 py-1 text-[11px] font-bold text-sky-200 hover:bg-sky-800/60">Radar Workspace</button>
                  <button type="button" onClick={() => { setOpenPanel('Models'); }} className="rounded-full border border-slate-600 bg-slate-800 px-2.5 py-1 text-[11px] font-bold text-slate-200 hover:bg-slate-700">Forecast Workspace</button>
                </div>
                <div className="text-[10px] leading-snug text-slate-500">
                  Snow-mix detection is a radar product in the Radar Workspace, not a setting: choose it there so the product, its tilt and its colour table stay together.
                </div>
              </div>

              <div id="settings-section-tropical" className="scroll-mt-12 rounded-lg border border-slate-800 bg-[#111827] p-2 space-y-2" data-settings-section="tropical">
                <div className="text-[10px] font-black uppercase tracking-wider text-emerald-400">Tropical</div>
                <label className="flex items-center gap-2 font-bold cursor-pointer"><input type="checkbox" checked={showHurricanes} onChange={(e)=>setShowHurricanes(e.target.checked)} />Hurricane tracks & cones (NHC)</label>
                <label className="flex items-center gap-2 font-bold cursor-pointer"><input type="checkbox" checked={showLightning} onChange={(e)=>setShowLightning(e.target.checked)} />Lightning</label>
                <div className="flex flex-wrap gap-1">
                  <button type="button" onClick={() => { setOpenPanel('Tropics'); }} className="rounded-full border border-emerald-600 bg-emerald-900/40 px-2.5 py-1 text-[11px] font-bold text-emerald-200 hover:bg-emerald-800/60">Open Tropical Workspace</button>
                  <button type="button" onClick={() => { setTab('Outlooks'); setExpertMode(false); setQuadMode(false); setOutlookProduct((OUTLOOK_PRODUCTS.find((p) => p.id.includes('tropical') || p.agency === 'NHC') ?? OUTLOOK_PRODUCTS[0]).id); }} className="rounded-full border border-slate-600 bg-slate-800 px-2.5 py-1 text-[11px] font-bold text-slate-200 hover:bg-slate-700">NHC tropical outlook</button>
                </div>
                <div className="text-[10px] leading-snug text-slate-500">
                  Tropical outlook products are outlook products: they live in the Outlooks workspace where the day and risk colours are defined, not as a map toggle that could imply a hazard with no polygon.
                </div>
              </div>

              <div id="settings-section-display" className="scroll-mt-12 rounded-lg border border-slate-800 bg-[#111827] p-2 space-y-2" data-settings-section="display">
                <div className="text-[10px] font-black uppercase tracking-wider text-slate-400">Display & Map</div>
                <div>
                  <div className="mb-1 text-[10px] font-black uppercase tracking-wider text-slate-500">Map Projection</div>
                  <div className="grid grid-cols-2 gap-1">
                    <button type="button" onClick={()=>handleSelectProjection('mercator')} className={`rounded-lg px-2 py-1.5 text-[11px] font-black ${projectionMode==='mercator'?'bg-slate-100 text-slate-900':'bg-slate-800 text-slate-200'}`}>Flat Map</button>
                    <button type="button" onClick={()=>handleSelectProjection('globe')} className={`rounded-lg px-2 py-1.5 text-[11px] font-black ${projectionMode==='globe'?'bg-cyan-600 text-white':'bg-slate-800 text-slate-200'}`}>Globe</button>
                  </div>
                </div>
                <div><div className="mb-1 flex items-center justify-between text-[10px] font-black uppercase tracking-wider text-slate-500"><span>3D View · camera pitch/tilt</span><span>{mapPitch}°</span></div><input type="range" min={0} max={60} step={5} value={mapPitch} onChange={(e)=>setMapPitch(Number(e.target.value))} className="w-full" /><div className="mt-1 text-[10px] leading-snug text-slate-500">Camera pitch over the radar raster. This is a 3-D view, not a 3-D radar volume: there is no terrain, no vertical exaggeration, and no volumetric rendering. Verified 3-D radar rendering is UNAVAILABLE in this build.</div></div>
                <div className="border-t border-slate-800 pt-2">
                  <div className="text-[10px] font-black uppercase tracking-wider text-slate-500">Color Tables / Palettes</div>
                  {/* Phase 27A single ownership: Radar Workspace owns palettes
                      (selection + .pal import). Settings shows status + deep link. */}
                  <div data-settings-palette-status="true" className="mt-1 flex items-center justify-between gap-2 rounded-md border border-slate-700 bg-slate-900 px-2 py-1.5">
                    <span className="text-[11px] text-slate-200">{effectiveColorTable} · {activePaletteFamily}</span>
                    <button type="button" onClick={() => { setRadarWorkspaceSection('color-tables'); setRadarWorkspaceOpen(true); }} className="rounded-full border border-sky-600 bg-sky-900/40 px-2 py-0.5 text-[10px] font-bold text-sky-200 hover:bg-sky-800/60">Palettes…</button>
                  </div>
                  <div className="mt-1 text-[10px] text-slate-500">Palette selection and .pal import live in the Radar Workspace Color Tables section (one owner). Assignment is remembered per product group and validated by moment family at render time.</div>
                  <div className="mt-1 text-[10px] leading-snug text-slate-500">Level II products (super-resolution reflectivity, super-resolution velocity, differential phase) honour the selected table; legacy raster tiles carry their own colours and say so in the Radar Workspace.</div>
                </div>
                <div className="border-t border-slate-800 pt-2">
                  <div className="text-[10px] font-black uppercase tracking-wider text-slate-500">Map Boundaries</div>
                  {/* Phase 42M-A — Country borders */}
                  <div className="mt-2 space-y-1">
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input type="checkbox" checked={boundaryPrefs.showCountryBorders} onChange={(e)=>setBoundaryPrefs({...boundaryPrefs, showCountryBorders: e.target.checked})} className="accent-cyan-400 h-4 w-4 rounded cursor-pointer" />
                      <span className="text-[11px] font-bold text-slate-200">Country borders</span>
                    </label>
                    <div className="flex items-center gap-2 ml-4 text-xs">
                      <span className="text-slate-400">Color</span>
                      <input type="color" value={boundaryPrefs.countryBorderColor} onChange={(e)=>setBoundaryPrefs({...boundaryPrefs, countryBorderColor: e.target.value})} className="h-5 w-6 cursor-pointer border-none bg-transparent p-0" />
                      <span className="text-slate-400">Width</span>
                      <input type="range" min={0.5} max={6} step={0.25} value={boundaryPrefs.countryBorderWidth} onChange={(e)=>setBoundaryPrefs({...boundaryPrefs, countryBorderWidth: parseFloat(e.target.value)})} className="w-24 accent-cyan-400" />
                      <span className="text-slate-400 font-mono text-[10px]">{boundaryPrefs.countryBorderWidth}px</span>
                      <span className="text-slate-400">Opacity</span>
                      <input type="range" min={0} max={1} step={0.05} value={boundaryPrefs.countryBorderOpacity} onChange={(e)=>setBoundaryPrefs({...boundaryPrefs, countryBorderOpacity: parseFloat(e.target.value)})} className="w-20 accent-cyan-400" />
                      <span className="text-slate-400 font-mono text-[10px]">{Math.round(boundaryPrefs.countryBorderOpacity*100)}%</span>
                      <span className="text-slate-400">Style</span>
                      <select value={boundaryPrefs.countryBorderStyle} onChange={(e)=>setBoundaryPrefs({...boundaryPrefs, countryBorderStyle: e.target.value as 'solid' | 'dashed'})} className="text-[10px] border border-slate-700 bg-slate-900 px-1 py-0.5 rounded text-slate-200 focus:outline-none">
                        <option value="solid">Solid</option>
                        <option value="dashed">Dashed</option>
                      </select>
                    </div>
                  </div>
                  {/* Phase 42M-A — State/Province borders */}
                  <div className="mt-2 space-y-1">
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input type="checkbox" checked={boundaryPrefs.showStateBorders} onChange={(e)=>setBoundaryPrefs({...boundaryPrefs, showStateBorders: e.target.checked})} className="accent-cyan-400 h-4 w-4 rounded cursor-pointer" />
                      <span className="text-[11px] font-bold text-slate-200">State / Province borders</span>
                    </label>
                    <div className="flex items-center gap-2 ml-4 text-xs">
                      <span className="text-slate-400">Color</span>
                      <input type="color" value={boundaryPrefs.stateBorderColor} onChange={(e)=>setBoundaryPrefs({...boundaryPrefs, stateBorderColor: e.target.value})} className="h-5 w-6 cursor-pointer border-none bg-transparent p-0" />
                      <span className="text-slate-400">Width</span>
                      <input type="range" min={0.5} max={6} step={0.25} value={boundaryPrefs.stateBorderWidth} onChange={(e)=>setBoundaryPrefs({...boundaryPrefs, stateBorderWidth: parseFloat(e.target.value)})} className="w-24 accent-cyan-400" />
                      <span className="text-slate-400 font-mono text-[10px]">{boundaryPrefs.stateBorderWidth}px</span>
                      <span className="text-slate-400">Opacity</span>
                      <input type="range" min={0} max={1} step={0.05} value={boundaryPrefs.stateBorderOpacity} onChange={(e)=>setBoundaryPrefs({...boundaryPrefs, stateBorderOpacity: parseFloat(e.target.value)})} className="w-20 accent-cyan-400" />
                      <span className="text-slate-400 font-mono text-[10px]">{Math.round(boundaryPrefs.stateBorderOpacity*100)}%</span>
                      <span className="text-slate-400">Style</span>
                      <select value={boundaryPrefs.stateBorderStyle} onChange={(e)=>setBoundaryPrefs({...boundaryPrefs, stateBorderStyle: e.target.value as 'solid' | 'dashed'})} className="text-[10px] border border-slate-700 bg-slate-900 px-1 py-0.5 rounded text-slate-200 focus:outline-none">
                        <option value="solid">Solid</option>
                        <option value="dashed">Dashed</option>
                      </select>
                    </div>
                  </div>
                  {/* Phase 42M-A — County borders */}
                  <div className="mt-2 space-y-1">
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input type="checkbox" checked={boundaryPrefs.showCountyBorders} onChange={(e)=>setBoundaryPrefs({...boundaryPrefs, showCountyBorders: e.target.checked})} className="accent-cyan-400 h-4 w-4 rounded cursor-pointer" />
                      <span className="text-[11px] font-bold text-slate-200">County borders</span>
                    </label>
                    <div className="flex items-center gap-2 ml-4 text-xs">
                      <span className="text-slate-400">Color</span>
                      <input type="color" value={boundaryPrefs.countyBorderColor} onChange={(e)=>setBoundaryPrefs({...boundaryPrefs, countyBorderColor: e.target.value})} className="h-5 w-6 cursor-pointer border-none bg-transparent p-0" />
                      <span className="text-slate-400">Width</span>
                      <input type="range" min={0.5} max={6} step={0.25} value={boundaryPrefs.countyBorderWidth} onChange={(e)=>setBoundaryPrefs({...boundaryPrefs, countyBorderWidth: parseFloat(e.target.value)})} className="w-24 accent-cyan-400" />
                      <span className="text-slate-400 font-mono text-[10px]">{boundaryPrefs.countyBorderWidth}px</span>
                      <span className="text-slate-400">Opacity</span>
                      <input type="range" min={0} max={1} step={0.05} value={boundaryPrefs.countyBorderOpacity} onChange={(e)=>setBoundaryPrefs({...boundaryPrefs, countyBorderOpacity: parseFloat(e.target.value)})} className="w-20 accent-cyan-400" />
                      <span className="text-slate-400 font-mono text-[10px]">{Math.round(boundaryPrefs.countyBorderOpacity*100)}%</span>
                      <span className="text-slate-400">Style</span>
                      <select value={boundaryPrefs.countyBorderStyle} onChange={(e)=>setBoundaryPrefs({...boundaryPrefs, countyBorderStyle: e.target.value as 'solid' | 'dashed'})} className="text-[10px] border border-slate-700 bg-slate-900 px-1 py-0.5 rounded text-slate-200 focus:outline-none">
                        <option value="solid">Solid</option>
                        <option value="dashed">Dashed</option>
                      </select>
                    </div>
                  </div>
                </div>
                {/* Phase 42M-A — Border presets */}
                <div className="border-t border-slate-800 pt-2 mt-2">
                  <div className="text-[10px] font-black uppercase tracking-wider text-slate-500 mb-1">Presets</div>
                  <div className="flex gap-1 flex-wrap">
                    {[
                      { id: 'professional-dark', label: 'Professional Dark' },
                      { id: 'professional-light', label: 'Professional Light' },
                      { id: 'satellite-contrast', label: 'Satellite Contrast' },
                      { id: 'high-visibility', label: 'High Visibility' },
                      { id: 'custom', label: 'Custom' },
                    ].map((preset) => {
                      const isActive = boundaryPrefs.boundaryPreset === preset.id;
                      return (
                        <button
                          key={preset.id}
                          onClick={() => applyBoundaryPreset(preset.id as BoundaryPreset)}
                          className={`rounded-md border px-2 py-1 text-[9px] font-bold transition cursor-pointer ${
                            isActive
                              ? 'border-blue-500 bg-blue-950/40 text-blue-200 ring-2 ring-blue-500/40'
                              : 'border-slate-800 bg-slate-900 text-slate-400 hover:text-white hover:border-slate-600'
                          }`}
                        >
                          {preset.label}
                        </button>
                      );
                    })}
                  </div>
                  <div className="text-[10px] text-slate-500 mt-1">
                    Customize any control to switch to <span className="text-slate-200">Custom</span>.
                  </div>
                </div>
                <div className="border-t border-slate-800 pt-2">
                  <label className="flex items-center gap-2 font-bold cursor-pointer"><input type="checkbox" checked={radarFade} onChange={(e)=>setRadarFade(e.target.checked)} />Radar tile fade</label>
                  <div className="text-[10px] leading-snug text-slate-500">Cross-fade tiles when a new scan arrives. Off makes each update a hard swap.</div>
                </div>
              </div>

              <div id="settings-section-alerts" className="scroll-mt-12 rounded-lg border border-slate-800 bg-[#111827] p-2 space-y-2" data-settings-section="alerts">
                <div className="text-[10px] font-black uppercase tracking-wider text-slate-500">Alerts</div>
                <label className="flex items-center gap-2 font-bold cursor-pointer"><input type="checkbox" checked={warningPopup} onChange={(e)=>setWarningPopup(e.target.checked)} />Show warning banners</label>
                <button type="button" onClick={()=>setAlertSettingsOpen(true)} className="w-full rounded-lg bg-slate-800 px-3 py-2 text-left text-[11px] font-bold text-slate-200 hover:bg-slate-700">
                  Open Alert Settings →
                </button>
                <div className="text-[10px] text-slate-500">Voice, sounds, colors, per-type overrides, and reminder cadence live in one place: Alert Settings.</div>
              </div>

              <div id="settings-section-workspaces" className="scroll-mt-12 space-y-2" data-settings-section="workspaces">
                <div className="rounded-lg border border-slate-800 bg-[#111827] p-2 space-y-2">
                  <div className="text-[10px] font-black uppercase tracking-wider text-slate-500">Overlay profiles by mode</div>
                  {OVERLAY_MODES.map((mode) => (
                    <div key={mode.id} className="rounded border border-slate-800 p-2">
                      <div className="mb-1 text-[10px] font-bold text-sky-300">{mode.label} mode</div>
                      <div className="grid grid-cols-2 gap-x-2 gap-y-1">
                        {OVERLAY_MODE_FIELDS[mode.id].map((key) => {
                          const field = OVERLAY_FIELDS.find((item) => item.key === key);
                          const label = field?.label ?? key;
                          return (
                            <label key={key} title={label} className="flex min-w-0 items-center gap-1 text-[10px]">
                              <input
                                type="checkbox"
                                className="shrink-0"
                                checked={overlayProfiles[mode.id][key]}
                                onChange={(e) => setOverlayProfiles((prev) => ({ ...prev, [mode.id]: { ...prev[mode.id], [key]: e.target.checked } }))}
                              />
                              <span className="truncate">{label}</span>
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                  <div className="text-[10px] text-slate-500">Profiles only hide layers; global switches remain the outer gate.</div>
                </div>
                <div className="rounded-lg border border-slate-800 bg-[#111827] p-2 space-y-2">
                  <div className="text-[10px] font-black uppercase tracking-wider text-slate-500">Workspace panels</div>
                  {OVERLAY_MODES.map((mode) => (
                    <div key={mode.id} className="mb-1 rounded border border-slate-800 p-1.5">
                      <div className="text-[10px] font-bold text-slate-300">{mode.label}</div>
                      <div className="mt-1 grid grid-cols-2 gap-x-2 gap-y-1">
                        {WORKSPACE_PANEL_FIELDS.map((field) => (
                          <label key={field.key} title={field.label} className="flex min-w-0 items-center gap-1 text-[10px]">
                            <input
                              type="checkbox"
                              className="shrink-0"
                              checked={workspacePanels[mode.id][field.key]}
                              onChange={(e) => setWorkspacePanels((prev) => ({ ...prev, [mode.id]: { ...prev[mode.id], [field.key]: e.target.checked } }))}
                            />
                            <span className="truncate">{field.label}</span>
                          </label>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
                <div className="rounded-lg border border-slate-800 bg-[#111827] p-2">
                  <div className="mb-1 text-[10px] font-black uppercase tracking-wider text-slate-400">Tools & export</div>
                  <ToolboxPanel
                    toolMode={toolMode}
                    onSetToolMode={setToolMode}
                    measurements={toolMeasurements}
                    drawings={toolDrawings}
                    onClearMeasurements={() => { setToolMeasurements([]); setToolRevision((v)=>v+1); }}
                    onClearDrawings={() => { setToolDrawings([]); setToolRevision((v)=>v+1); }}
                    onUndoDrawing={() => { setToolDrawings((d)=>d.slice(0,-1)); }}
                    onUpdateDrawing={(id, patch) => { setToolDrawings((d) => d.map((item) => item.id === id ? { ...item, ...patch } : item)); }}
                    onDeleteDrawing={(id) => { setToolDrawings((d) => d.filter((item) => item.id !== id)); }}
                    onExportPng={exportMapPng}
                    onExportGif={exportMapGif}
                    exportBusy={exportBusy}
                    exportStatus={exportStatus}
                    canExport={true}
                    cursor={cursor}
                    onCopyCoordinates={() => {
                      if (cursor) void navigator.clipboard?.writeText(`${cursor.lat.toFixed(5)}, ${cursor.lon.toFixed(5)}`).catch(() => {});
                    }}
                  />
                </div>
                <div className="rounded-lg border border-slate-800 bg-[#111827] p-2 text-[10px] text-slate-500">
                  Pane layout (Expert 2/3/4 panes, Quad) is controlled from the top toolbar so there is only one place to switch it.
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      <footer
        className="shrink-0 border-t border-slate-800/40 bg-[#050a12] px-3 py-1 text-center text-[10px] leading-tight text-slate-500"
        aria-label="Workstation footer"
      >
        <p className="mx-auto max-w-4xl px-2 text-slate-500/90">
          He sends forth the lightning with the rain and brings forth the wind from His storehouses.{' '}
          <span className="text-slate-500">Psalm 135:7</span>{' '}
          <a href="/about" className="text-slate-400 underline hover:text-white">Credits &amp; About</a>
        </p>
      </footer>
    </div>
  );
}
