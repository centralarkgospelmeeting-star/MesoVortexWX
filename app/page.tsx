'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Image from 'next/image';
import { RadarMap, BasemapType, ModeTab } from '../components/RadarMap';
import { CrossSectionModal } from '../components/CrossSectionModal';
import { StormAnalysisPanel } from '../components/radar/StormAnalysisPanel';
import type { LiveCrossSectionResult } from '../lib/radar/cross-section-types';
import { VolumeScanInspector } from '../components/radar/VolumeScanInspector';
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
import { RADAR_SITES } from '../lib/radar-config';
import { getRadarCapability } from '../lib/radar/capability-matrix';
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
import { alertFocusTarget, distanceMeters } from '../lib/map-tools/geo';
import { nearestRadarSite } from '../lib/radar-utils';
import { getCompositeSource, COMPOSITE_SOURCES } from '../lib/radar/composite-sources';
import { ProductInfoBanner } from '../components/ProductInfoBanner';
import { ReportDetailPopup, type ReportDetail } from '../components/reports/ReportDetailPopup';
import { AtmosphericAnalysisPanel } from '../components/sounding/AtmosphericAnalysisPanel';
import { HsiPanel } from '../components/hsi/HsiPanel';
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
import { DEFAULT_ALERT_SETTINGS, loadAlertSettings, saveAlertSettings, applyAlertSettingsToAlert, type AlertSettings } from '../lib/alerts/settings';
import { PANEL_Z } from '../lib/ui/panel-layers';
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
type PaneMode = 'Radar' | 'Satellite' | 'Composite' | 'Models';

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
/** Phase 18E: expert pane layout is its own key so the pref blob stops growing. */
const EXPERT_PANES_KEY = 'mesovortex_expert_panes_v1';

export type ExpertPaneId = 'left' | 'right' | 'third';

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
};

function loadExpertPanes(): ExpertPaneState[] {
  const fallback: ExpertPaneState[] = [
    { id: 'left', mode: 'Radar', product: 'ref', tilt: '0.5', radarSite: 'KLZK', satelliteSelection: DEFAULT_SATELLITE_SELECTION, modelId: 'gdps-geml', modelField: 'temp', radarOpacity: 0.88 },
    { id: 'right', mode: 'Radar', product: 'vel', tilt: '0.5', radarSite: 'KLZK', satelliteSelection: DEFAULT_SATELLITE_SELECTION, modelId: 'gdps-geml', modelField: 'temp', radarOpacity: 0.88 },
    { id: 'third', mode: 'Composite', product: 'ref', tilt: '0.5', radarSite: 'KLZK', satelliteSelection: DEFAULT_SATELLITE_SELECTION, modelId: 'gdps-geml', modelField: 'temp', radarOpacity: 0.88 },
  ];
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(EXPERT_PANES_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return fallback;
    const valid = parsed.filter((pane: any) => pane && ['left','right','third'].includes(pane.id));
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
const PANE_MODES: PaneMode[] = ['Radar', 'Satellite', 'Composite', 'Models'];

/** Menu grouped by task instead of one flat 13-item list. */
const MENU_GROUPS: Array<{ label: string; items: Array<{ id: string; label: string }> }> = [
  {
    label: 'Workspaces',
    items: [
      { id: 'Weather', label: 'View status' },
      { id: 'Models', label: 'Model data' },
      { id: 'Satellite', label: 'Satellite data' },
      { id: 'Tropics', label: 'Tropical cyclones' },
      { id: 'Discussions', label: 'SPC discussions' },
      { id: 'AFD', label: 'Area Forecast Discussion' },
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
    label: 'Observations',
    items: [
      { id: 'Surface', label: 'Surface observations' },
      { id: 'METAR', label: 'METAR observations' },
      { id: 'ASOS', label: 'ASOS stations' },
      { id: 'Lightning', label: 'GLM lightning' },
    ],
  },
  {
    label: 'Advanced / Tools / Analysis',
    items: [
      { id: 'XSEC', label: 'XSEC cross-section' },
    ],
  },
  {
    label: 'Data & settings',
    items: [{ id: 'Settings', label: 'Settings' }],
  },
];

const SETTINGS_SECTIONS: Array<{ id: string; label: string }> = [
  { id: 'layers', label: 'Layers' },
  { id: 'observations', label: 'Observations' },
  { id: 'overlays', label: 'Overlays & panels' },
  { id: 'units', label: 'Units' },
  { id: 'palettes', label: 'Palettes' },
  { id: 'alerts', label: 'Alerts' },
  { id: 'map', label: 'Map' },
  { id: 'tools', label: 'Tools & export' },
];

/** Friendly panel titles; never show a raw state key in the header. */
const PANEL_LABELS: Record<string, string> = {  Weather: 'View status',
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
  DataSources: 'Data sources',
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
  /** Phase 18D: reflectivity dBZ clutter floor. 0 disables the filter. */
  clutterFloorDbz: number;
  colorTable: string;
  showRadarPills: boolean;
  showLightning: boolean;
  showLSR: boolean;
  showWatches: boolean;
  showWarnings: boolean;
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
  colorTable: 'nws',
  showRadarPills: true,
  showLightning: true,
  showLSR: false,
  showWatches: true,
  showWarnings: true,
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
  observationMode: false,
  observationSubMode: 'observation',
  modelId: 'gdps-geml',
  modelRun: 'latest',
  modelForecastHour: 0,
  modelField: 'temp',
};

function loadUserPrefs(): UserPrefs {
  if (typeof window === 'undefined') return DEFAULT_PREFS;
  try {
    const raw = localStorage.getItem(PREFS_STORAGE_KEY);
    if (!raw) return DEFAULT_PREFS;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return DEFAULT_PREFS;
    const p = parsed as Partial<UserPrefs>;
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
      clutterFloorDbz: typeof p.clutterFloorDbz === 'number' && Number.isFinite(p.clutterFloorDbz)
        ? Math.max(0, Math.min(45, Math.round(p.clutterFloorDbz)))
        : DEFAULT_PREFS.clutterFloorDbz,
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
    } as UserPrefs;
  } catch {
    return DEFAULT_PREFS;
  }
}

export default function MesoVortexWorkstation() {
  const initialPrefs = useMemo(() => loadUserPrefs(), []);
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
  const [tab, setTab] = useState<ModeTab>((['Radar','Satellite','Outlooks','Models','Composite'].includes(initialPrefs.workspaceTab) ? initialPrefs.workspaceTab : 'Radar') as ModeTab);
  const [compositeSource, setCompositeSource] = useState<string>('iem_n0q');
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
  const [outlookProduct, setOutlookProduct] = useState<OutlookProductId>(DEFAULT_OUTLOOK_PRODUCT);
  const [product, setProduct] = useState<RadarProduct>(initialPrefs.product);
  const [compositeProduct, setCompositeProduct] = useState<RadarProduct>(initialPrefs.compositeProduct);
  const [settingsSection, setSettingsSection] = useState<string>('layers');
  const [settingsSearch, setSettingsSearch] = useState('');
  const [settingsLastRestored, setSettingsLastRestored] = useState<string | null>(null);
  useEffect(() => {
    try {
      const stored = window.localStorage.getItem('mesovortex_settings_section_v1');
      if (stored) {
        setSettingsSection(stored);
        // Phase 4H: verify last-section memory.
        const known = SETTINGS_SECTIONS.some((s) => s.id === stored);
        setSettingsLastRestored(known ? stored : null);
        if (!known) window.localStorage.setItem('mesovortex_settings_section_v1', 'layers');
      }
    } catch {}
  }, []);
  const [tilt, setTilt] = useState(initialPrefs.tilt);
  const [volumeInspectorOpen, setVolumeInspectorOpen] = useState(false);
  const [rotationDetection, setRotationDetection] = useState<RotationDetectionResult | null>(null);
  // Rotation markers are scan-derived diagnostics; never leave them on the map
  // after the analysis workspace is closed or the product changes.
  useEffect(() => {
    if (product !== 'storm_analysis') setRotationDetection(null);
  }, [product]);
  const [radarSite, setRadarSite] = useState(initialPrefs.radarSite);
  const [autoRadar, setAutoRadar] = useState(initialPrefs.autoRadar);
  const [clutterFloorDbz, setClutterFloorDbz] = useState(initialPrefs.clutterFloorDbz);
  const clutterFloorRef = useRef(clutterFloorDbz);
  useEffect(() => { clutterFloorRef.current = clutterFloorDbz; }, [clutterFloorDbz]);
  // Refs keep the camera-callback handler stable without re-binding the map
  // every time the site or the setting changes.
  const autoRadarRef = useRef(autoRadar);
  const radarSiteRef = useRef(radarSite);
  useEffect(() => { autoRadarRef.current = autoRadar; }, [autoRadar]);
  useEffect(() => { radarSiteRef.current = radarSite; }, [radarSite]);
  const [maxRefWindow, setMaxRefWindow] = useState(10);
  const [isPlaying, setIsPlaying] = useState(false);
  const [playbackSpeed, setPlaybackSpeed] = useState<0.5 | 1 | 2>(initialPrefs.playbackSpeed);
  const [playbackDirection, setPlaybackDirection] = useState<'forward' | 'backward'>(initialPrefs.playbackDirection);
  const [loopPauseMs, setLoopPauseMs] = useState(initialPrefs.loopPauseMs);

  const [expertMode, setExpertMode] = useState(false);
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
  useEffect(() => {
    try { localStorage.setItem(PANEL_STATE_KEY, JSON.stringify({ openPanel, bottomBarOpen })); } catch {}
  }, [openPanel, bottomBarOpen]);
  const [quadPanes, setQuadPanes] = useState<Array<{ mode: PaneMode; product: RadarProduct; satelliteSelection: SatelliteSelection; modelId: string; modelField: string }>>([
    { mode: 'Radar', product: 'ref', satelliteSelection: DEFAULT_SATELLITE_SELECTION, modelId: 'gdps-geml', modelField: 'temp' },
    { mode: 'Radar', product: 'vel', satelliteSelection: DEFAULT_SATELLITE_SELECTION, modelId: 'gdps-geml', modelField: 'temp' },
    { mode: 'Radar', product: 'cc', satelliteSelection: DEFAULT_SATELLITE_SELECTION, modelId: 'gdps-geml', modelField: 'temp' },
    { mode: 'Satellite', product: 'ref', satelliteSelection: DEFAULT_SATELLITE_SELECTION, modelId: 'gdps-geml', modelField: 'temp' },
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
  const [colorTable, setColorTable] = useState(initialPrefs.colorTable);
  const [velocityUnit, setVelocityUnit] = useState<'mph' | 'knots' | 'kmh'>('mph');
  const [warningPopup, setWarningPopup] = useState(true);
  const [importedPal, setImportedPal] = useState<PalTable | null>(null);
  const [importedPalStatus, setImportedPalStatus] = useState<string>('');

  const [showLightning, setShowLightning] = useState(initialPrefs.showLightning);
  const [showStormTracks, setShowStormTracks] = useState(initialPrefs.showStormTracks);
  const [showRadarSites, setShowRadarSites] = useState(true);
  const [showRadarPills, setShowRadarPills] = useState(initialPrefs.showRadarPills);
  const [showRangeRings, setShowRangeRings] = useState(initialPrefs.showRangeRings);
  const [showCounties, setShowCounties] = useState(initialPrefs.showCounties);
  const [showTornadoAnalysis, setShowTornadoAnalysis] = useState(initialPrefs.showTornadoAnalysis);
  const [showLSR, setShowLSR] = useState(initialPrefs.showLSR);
  const [showWatches, setShowWatches] = useState(initialPrefs.showWatches);
  const [showWarnings, setShowWarnings] = useState(initialPrefs.showWarnings);
  const [showMCD, setShowMCD] = useState(initialPrefs.showMCD);
  const [showSpotters, setShowSpotters] = useState(initialPrefs.showSpotters);
  const [showHurricanes, setShowHurricanes] = useState(initialPrefs.showHurricanes);
  const [projectionMode, setProjectionMode] = useState<'mercator' | 'globe'>(initialPrefs.projectionMode);
  const [mapPitch, setMapPitch] = useState(initialPrefs.mapPitch);
  const [showSpotterReports, setShowSpotterReports] = useState(initialPrefs.showSpotterReports);
  const [showMetars, setShowMetars] = useState(initialPrefs.showMetars);
  const [surfaceLayers, setSurfaceLayers] = useState<Record<SurfaceLayerId, boolean>>(initialPrefs.surfaceLayers);

  const [surfaceSource, setSurfaceSource] = useState<SurfaceSource>('metar');
  const [surfaceGeoJson, setSurfaceGeoJson] = useState<any>({ type: 'FeatureCollection', features: [] });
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
  const [toolMode, setToolMode] = useState<ToolMode>('none');
  const [toolRevision, setToolRevision] = useState(0);
  const [toolMeasurements, setToolMeasurements] = useState<Array<{id:string;kind:'distance'|'area';label:string;value:string;points:Array<[number,number]>}>>([]);
  const [exportBusy, setExportBusy] = useState(false);
  const [exportStatus, setExportStatus] = useState('');
  const [tripleMode, setTripleMode] = useState(false);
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
        clutterFloorDbz,
        colorTable,
        showRadarPills,
        showLightning,
        showLSR,
        showWatches,
        showWarnings,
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
      };
      localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(prefs));
    } catch {}
  }, [projectionMode, mapPitch, showRangeRings, radarOpacity, smoothing, playbackSpeed, playbackDirection, loopPauseMs, favoriteProducts, product, compositeProduct, tilt, radarSite, colorTable, showRadarPills, showLightning, showLSR, showWatches, showWarnings, showMCD, showSpotters, showSpotterReports, showMetars, surfaceLayers, showStormTracks, showCounties, showTornadoAnalysis, showHurricanes, alertsOpen, tab, openPanel, broadcastMode, presenterMode, observationMode, observationSubMode, modelId, modelRun, modelForecastHour, modelField, autoRadar, clutterFloorDbz]);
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
      else if (alertsOpen && !alertSettings.sidebarPinned) setAlertsOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [menuOpen, openPanel, alertSettingsOpen, selectedAlertId, locationContext, alertsOpen, alertSettings.sidebarPinned]);

  // Panel stack manager -------------------------------------------------------
  // Right rail: Settings/observations/etc., Fast Alerts, and MesoAI never
  // stack on top of each other. Left map rail: the warning card, HSI, and the
  // radar/satellite drawer are mutually exclusive so one never hides another.
  useEffect(() => {
    if (!openPanel) return;
    if (openPanel !== 'Alerts' && !alertSettings.sidebarPinned) setAlertsOpen(false);
    if (openPanel !== 'Alerts') {
      setSelectedAlertId(null);
      setLocationContext(null);
    }
    setMesoaiOpen(false);
  }, [openPanel, alertSettings.sidebarPinned]);

  useEffect(() => {
    if (!alertsOpen) return;
    setMesoaiOpen(false);
    if (!openPanel || openPanel === 'Alerts') return;
    setOpenPanel(null);
  }, [alertsOpen, openPanel]);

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
  }, [selectedAlertId, locationContext]);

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
  }, [tab, expertMode, quadMode, tripleMode]);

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
    () => (autoRadar ? nearestRadarSite(mapCenter.lat, mapCenter.lon)?.site ?? null : null),
    [autoRadar, mapCenter.lat, mapCenter.lon]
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
  const controlProduct: RadarProduct = controlMode === 'Composite' ? compositeProduct : expertMode ? activePane!.product : product;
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
      if (saved === 'satellite-streets' || saved === 'custom-weather' || saved === 'light') {
        setBasemap(saved);
        setBasemapStatus(saved === 'satellite-streets' ? 'Satellite Streets (Default)' : saved === 'light' ? 'Light Map' : 'Dark Map');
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

  const basemapLabel = (id: BasemapType) =>
    id === 'satellite-streets' ? 'Satellite Streets (Default)' : id === 'light' ? 'Light Map' : 'Dark Map';
  const handleSelectBasemap = (selected: BasemapType) => {
    setBasemap(selected);
    setBasemapStatus(basemapLabel(selected));
    try {
      localStorage.setItem(BASEMAP_STORAGE_KEY, selected);
    } catch {
      // fallback
    }
  };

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
  const openAlertOnMap = useCallback((alertId: string) => {
    const alert = styledAlerts.find((a) => a.id === alertId) || null;
    setLocationContext(null);
    setSelectedAlertId(alertId);
    setAlertsOpen(true);
    const target = alert ? alertFocusTarget(alert) : null;
    if (target) setFocusTarget({ lat: target.center[1], lon: target.center[0], zoom: target.zoom, ts: target.ts });
  }, [styledAlerts]);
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
    return buildLocationContext(locationContext.lat, locationContext.lon, visibleMapAlerts, RADAR_SITES as any, spotterReportsForContext, mcdFeaturesForContext);
  }, [locationContext, visibleMapAlerts, spotterReportsForContext, mcdFeaturesForContext]);

  useEffect(() => {
    if (!crossSectionMode) return;
    const cancelSelection = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setCrossSectionMode(false);
    };
    window.addEventListener('keydown', cancelSelection);
    return () => window.removeEventListener('keydown', cancelSelection);
  }, [crossSectionMode]);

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
    // decoded here.
    setCrossSectionMode(false);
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
    void crossSectionRequest(pointA, pointB, normalized, xsecSite.radarId || xsecSite.id, controlTilt);
  };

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
        counts[query.layer] = layerFeatures.length;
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
    outlookProduct,
    outlookOpacity,
    radarOpacity,
    smoothing,
    clutterFloorDbz,
    colorTable,
    showRangeRings,
    showRadarPills,
    showLightning,
    showLSR,
    showMetars: mapObservations.metar,
    surfaceLayers: mapObservations,
    surfaceGeoJson,
    onCameraChange: (next: { lat: number; lon: number; zoom: number }) => setMapCenter((prev) => (
      Math.abs(prev.lat - next.lat) < 1e-6
      && Math.abs(prev.lon - next.lon) < 1e-6
      && Math.abs(prev.zoom - next.zoom) < 1e-6
        ? prev
        : next
    )),
    // Phase 18A: optional auto radar selection. When enabled, panning the map
    // moves the selected radar to the one nearest the viewport center.
    onAutoRadarSelection: (lat: number, lon: number) => {
      if (!autoRadarRef.current) return;
      const nearest = nearestRadarSite(lat, lon);
      if (!nearest || nearest.site.id === radarSiteRef.current) return;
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
    onCrossSectionComplete: handleCrossSectionComplete,
    onCrossSectionPreview: crossSectionPreview,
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
    onMapContextClick: (lat: number, lon: number) => {
      // Only the warning summary panel is shown, and only inside polygons.
      // Outside warning polygons: clear context so no summary panel appears,
      // unless the detail panel is pinned for active warning work.
      if (alertPanelPinned) return;
      setSelectedAlertId(null);
      setLocationContext(null);
      if (alertSettings.sidebarAutoHide && !alertSettings.sidebarPinned) setAlertsOpen(false);
    },
    onCursorMove: (lat: number, lon: number) => setCursor({ lat, lon }),
    onSoundingPoint: (lat: number, lon: number) => { setAnalysisPoint({ lat, lon }); setToolMode('none'); },
    onSelectMcd: (discussion: { number: string; name: string; issueTime: string | null; url: string | null }) => setSelectedMcd(discussion),
    toolDrawings,
    focusTarget,
    onSelectSite: (id: string) => setRadarSite(id),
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
      if (token && query.length >= 2) {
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
            }
          }
        }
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
    return (
    <div className="relative h-full w-full min-h-0 min-w-0 overflow-hidden">
      <div className="pointer-events-none absolute left-3 top-3 z-30 flex items-center gap-2">
        <div className="rounded-lg border border-slate-700 bg-[#0b1220] px-2.5 py-1 text-[10px] font-black uppercase tracking-wider text-sky-300 shadow-xl">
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
        {isPlaying && timelineLoopAvailable && (
          <div className="rounded-lg border border-slate-700 bg-[#0b1220] px-2.5 py-1 text-[10px] font-bold text-amber-300 shadow-xl">
            {currentPlaybackFrame?.label || 'PLAYBACK'}
          </div>
        )}
      </div>

      {onModeChange && (
        <div className={`absolute left-2 ${compact ? 'top-9' : 'top-10'} z-20 flex items-center gap-0.5 rounded-lg border border-slate-700/70 bg-slate-950/75 p-0.5 shadow-lg`}>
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
        </div>
      )}

      <RadarMap
        {...paneProps}
        radarSite={paneSite}
        tilt={paneTilt}
        radarOpacity={paneOpacity}
        modelId={paneModelId}
        modelField={paneModelField}
        mode={paneMode}
        product={effectiveProduct}
        satelliteSelection={paneSatelliteSelection}
        showSatelliteOverlay={showSatelliteOverlay}
        satelliteOverlayOpacity={satelliteOverlayOpacity}
        syncGroup={syncGroup}
        playbackIndex={playbackIndex}
        playbackActive={isPlaying && timelineLoopAvailable}
        toolMode={toolMode}
        toolRevision={toolRevision}
        onToolMeasurementsChange={setToolMeasurements}
        onToolDrawingsChange={setToolDrawings}
        onToolModeChange={setToolMode}
        onPaneActivate={paneLayout?.onFocus}
      />
    </div>
    );
  };

  const activePaneLabel = quadMode
    ? `Quad: ${quadPanes.map((p) => (p.mode === 'Radar' ? p.product.toUpperCase() : p.mode)).join(' / ')}`
    : expertMode
      ? `${leftPane} + ${rightPane}`
      : tab;

  const hasSatellitePane = quadMode
    ? quadPanes.some((p) => p.mode === 'Satellite')
    : expertMode
      ? leftPane === 'Satellite' || rightPane === 'Satellite'
      : tab === 'Satellite';

  const hasModelsPane = quadMode
    ? quadPanes.some((p) => p.mode === 'Models')
    : expertMode
      ? leftPane === 'Models' || rightPane === 'Models'
      : tab === 'Models';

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
    : expertMode ? `${leftPane}+${rightPane}` : tab === 'Radar' || tab === 'Composite' ? activeProduct : tab;
  const bannerProduct = activeProduct;

  return (
    <div
      data-broadcast={broadcastMode ? 'true' : 'false'}
      data-presenter={presenterMode ? 'true' : 'false'}
      className={`relative flex h-screen w-screen flex-col overflow-hidden bg-[#0b1220] font-sans text-slate-100 selection:bg-sky-500/30 ${broadcastMode ? 'broadcast-mode' : ''} ${presenterMode ? 'presenter-mode' : ''}`}
    >
      <div className="z-50 shrink-0">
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

      <div data-top-nav="true" className="pointer-events-none relative z-40 flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-slate-800 bg-[#0b0f14] px-4 py-2 isolate">
        <div className="pointer-events-auto flex min-w-0 flex-wrap items-center gap-2">
          <button
            onClick={() => setMenuOpen((v) => !v)}
            className="flex h-10 w-10 items-center justify-center rounded-full bg-[#181c22] text-amber-300 shadow-lg hover:bg-slate-700 transition font-black text-lg border border-slate-700 cursor-pointer"
            title="Menu & Layer Selector"
          >
            ☰
          </button>
          <div className="flex items-center rounded-full border border-slate-700 bg-[#181c22] p-0.5 shadow-lg">
            <button
              type="button"
              onClick={() => handleSelectBasemap('custom-weather')}
              className={`rounded-full px-3 py-1 text-xs font-bold transition cursor-pointer ${
                basemap === 'custom-weather'
                  ? 'bg-sky-600 text-white shadow-sm border border-sky-500'
                  : 'text-slate-400 hover:text-white'
              }`}
              title="Custom weather basemap"
            >
              Custom basemap
            </button>
          </div>
        </div>

        <div className="pointer-events-auto flex min-w-0 flex-col items-center">
          <div className="flex items-center gap-2 rounded-full bg-[#181c22] px-3 py-1.5 shadow-lg border border-slate-700">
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
              <span>MesoVortex<span className="text-sky-400">WX</span></span>
              <span className="text-[10px] text-slate-500">▾</span>
            </div>

            <button
              type="button"
              onClick={() => { setSearchOpen((v) => !v); setSearchResults([]); }}
              className="flex h-8 w-8 items-center justify-center rounded-full border border-slate-600 bg-[#111827] text-slate-300 hover:bg-slate-700 hover:text-white transition"
              title="Search cities, ZIP, airports, radar sites, lat/lon, counties, states"
              aria-label="Search"
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><circle cx="11" cy="11" r="7"/><line x1="20" y1="20" x2="16.65" y2="16.65"/></svg>
            </button>

            <div className="flex min-w-0 flex-wrap items-center justify-center gap-1 font-bold text-xs">
              {(['Radar', 'Composite', 'Satellite', 'Outlooks', 'Models'] as ModeTab[]).map((modeTab) => (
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
                  className={`rounded-full px-3.5 py-1.5 transition cursor-pointer flex items-center gap-1 border ${
                    !expertMode && !quadMode && tab === modeTab ? 'bg-sky-600 border-sky-500 text-white shadow-sm' : 'border-slate-700 bg-[#111827] text-slate-300 hover:bg-slate-700 hover:text-white'
                  }`}
                >
                  {modeTab}
                </button>
              ))}
                <button
                onClick={() => { setExpertMode((v) => !v); setQuadMode(false); }}
                className={`rounded-full px-3.5 py-1.5 transition cursor-pointer flex items-center gap-1 border ${
                  expertMode ? 'bg-cyan-600 border-cyan-500 text-white shadow-sm' : 'border-slate-700 bg-[#111827] text-slate-300 hover:bg-slate-700 hover:text-white'
                }`}
                title="Pair any two modes side-by-side with synchronized camera movement"
              >
                Expert
              </button>
              <button
                onClick={() => { setTripleMode((v)=>!v); setExpertMode(true); setQuadMode(false); }}
                className={`rounded-full px-3.5 py-1.5 transition cursor-pointer flex items-center gap-1 border ${
                  tripleMode ? 'bg-indigo-600 border-indigo-500 text-white shadow-sm' : 'border-slate-700 bg-[#111827] text-slate-300 hover:bg-slate-700 hover:text-white'
                }`}
                title="Three synchronized panes (Expert layout)"
              >
                Triple
              </button>
              <button
                onClick={() => { setQuadMode((v) => !v); setExpertMode(false); setTripleMode(false); }}
                className={`rounded-full px-3.5 py-1.5 transition cursor-pointer flex items-center gap-1 border ${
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
                  <button key={`${r.type}-${r.label}-${i}`} type="button" onClick={() => handleSearchSelect(r)} className="flex w-full items-center justify-between rounded-full px-3 py-1.5 text-left hover:bg-slate-800">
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
                  <span>alerts</span>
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
        {!quadMode && !expertMode && workspacePanels[overlayMode].hsi && (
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
        <MesoAIPanel
          open={mesoaiOpen && workspacePanels[overlayMode].mesoai}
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
                    true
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
          <div className={`flex h-full w-full ${tripleMode ? 'flex-col lg:flex-row' : ''}`}>
            <div className={`min-h-0 min-w-0 ${tripleMode ? 'flex-1 border-b lg:border-b-0 lg:border-r border-slate-700' : 'flex-1'} ${activeExpertPane === 'left' ? 'ring-1 ring-inset ring-sky-500/60' : ''}`}>
              {renderPane(
                leftPane,
                productForMode(leftPane),
                expertPaneById('left').satelliteSelection,
                'left',
                'expert-main',
                (mode) => { setLeftPane(mode); updateExpertPane('left', { mode }); setActiveExpertPane('left'); },
                (nextProduct) => { updateExpertPane('left', { product: nextProduct }); },
                (nextSat) => updateExpertPane('left', { satelliteSelection: nextSat }),
                false,
                {
                  tilt: expertPaneById('left').tilt,
                  radarSite: expertPaneById('left').radarSite,
                  modelId: expertPaneById('left').modelId,
                  modelField: expertPaneById('left').modelField,
                  radarOpacity: expertPaneById('left').radarOpacity,
                  focused: activeExpertPane === 'left',
                  onFocus: () => setActiveExpertPane('left'),
                },
              )}
            </div>
            <div className={`${tripleMode ? 'hidden lg:block w-px bg-slate-700/80' : 'w-px bg-slate-700/80 '}`} />
            <div className={`min-h-0 min-w-0 ${tripleMode ? 'flex-1 border-b lg:border-b-0 lg:border-r border-slate-700' : 'flex-1'} ${activeExpertPane === 'right' ? 'ring-1 ring-inset ring-sky-500/60' : ''}`}>
              {renderPane(
                rightPane,
                productForMode(rightPane),
                expertPaneById('right').satelliteSelection,
                'right',
                'expert-main',
                (mode) => { setRightPane(mode); updateExpertPane('right', { mode }); setActiveExpertPane('right'); },
                (nextProduct) => { updateExpertPane('right', { product: nextProduct }); },
                (nextSat) => updateExpertPane('right', { satelliteSelection: nextSat }),
                false,
                {
                  tilt: expertPaneById('right').tilt,
                  radarSite: expertPaneById('right').radarSite,
                  modelId: expertPaneById('right').modelId,
                  modelField: expertPaneById('right').modelField,
                  radarOpacity: expertPaneById('right').radarOpacity,
                  focused: activeExpertPane === 'right',
                  onFocus: () => setActiveExpertPane('right'),
                },
              )}
            </div>
            {tripleMode && (
              <>
                <div className="hidden lg:block w-px bg-slate-700/80" />
                <div className={`min-h-0 min-w-0 flex-1 ${activeExpertPane === 'third' ? 'ring-1 ring-inset ring-sky-500/60' : ''}`}>
                  {renderPane(
                    thirdPane,
                    productForMode(thirdPane),
                    expertPaneById('third').satelliteSelection,
                    'third',
                    'expert-main',
                    (mode) => { setThirdPane(mode); updateExpertPane('third', { mode }); setActiveExpertPane('third'); },
                    (nextProduct) => { updateExpertPane('third', { product: nextProduct }); },
                    (nextSat) => updateExpertPane('third', { satelliteSelection: nextSat }),
                    false,
                    {
                      tilt: expertPaneById('third').tilt,
                      radarSite: expertPaneById('third').radarSite,
                      modelId: expertPaneById('third').modelId,
                      modelField: expertPaneById('third').modelField,
                      radarOpacity: expertPaneById('third').radarOpacity,
                      focused: activeExpertPane === 'third',
                      onFocus: () => setActiveExpertPane('third'),
                    },
                  )}
                </div>
              </>
            )}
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
      </div>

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
      {crossSectionResult && <CrossSectionModal data={crossSectionResult} onClose={() => setCrossSectionResult(null)} />}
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
          colorTable={colorTable}
          onChangeColorTable={(tbl) => setColorTable(tbl)}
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
          paletteApplies={['super_res_ref', 'super_res_vel', 'phi'].includes(controlProduct)}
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
          onToggleRadarPills={() => { setShowRadarPills((v) => !v); setShowRadarSites((v) => !v); }}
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
          onSelectModel={(id) => { setModelId(id); setModelField(modelFieldForSelection(id, modelField)); }}
          onSelectModelField={(id) => setModelField(id)}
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
          onClose={() => setAnalysisPoint(null)}
        />
      )}

      {toolboxOpen && workspacePanels[overlayMode].toolbox && (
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
                            setTripleMode(false);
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
                {([['custom-weather', 'Dark'], ['light', 'Light']] as const).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => { handleSelectBasemap(id); setMenuOpen(false); }}
                    className={`rounded-full border px-2.5 py-1 text-[11px] font-bold ${
                      basemap === id ? 'border-sky-600 bg-sky-900/30 text-sky-200' : 'border-slate-700 text-slate-400 hover:bg-slate-800'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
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

          {openPanel === 'Weather' && (
            <div className="space-y-2 text-[11px] text-slate-300">
              <div><span className="text-slate-500">Active view:</span> {activePaneLabel}</div>
              <div><span className="text-slate-500">Basemap:</span> {basemapStatus}</div>
              <div><span className="text-slate-500">Radar site:</span> {currentSite?.id || radarSite}</div>
              <div className="text-slate-500">Map is primary. Open other panels only when needed.</div>
            </div>
          )}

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

          {(openPanel === 'METAR' || openPanel === 'ASOS') && (
            <div className="space-y-3">
              <label className="flex items-center gap-2 text-[11px] font-bold cursor-pointer">
                <input
                  type="checkbox"
                  checked={showMetars}
                  onChange={(e) => { setShowMetars(e.target.checked); setSurfaceLayers((prev) => ({ ...prev, metar: e.target.checked })); }}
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
              <ForecastWorkspace />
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
                <label className="block"><div className="mb-1 text-[10px] font-bold uppercase tracking-wider text-slate-500">Run</div><select value={modelRun} onChange={(e)=>setModelRun(e.target.value)} className="w-full rounded-md border border-slate-700 bg-slate-900 px-2 py-1.5 text-[11px]"><option value="latest">Latest</option></select></label>
                <label className="block"><div className="mb-1 text-[10px] font-bold uppercase tracking-wider text-slate-500">Forecast Hour</div><select value={modelForecastHour} onChange={(e)=>setModelForecastHour(Number(e.target.value))} className="w-full rounded-md border border-slate-700 bg-slate-900 px-2 py-1.5 text-[11px]">{[0,1,3,6,12,24,48].map(h=> <option key={h} value={h}>F{String(h).padStart(3,'0')}</option>)}</select></label>
              </div>
              <div className="rounded-lg border border-slate-800 bg-[#111827] p-2 space-y-1 text-[10px]">
                <div><span className="text-slate-500">Source:</span> {activeModel.source}</div>
                <div><span className="text-slate-500">Run:</span> {modelRun==='latest'?'Latest available':modelRun}</div>
                <div><span className="text-slate-500">Forecast hour:</span> F{String(modelForecastHour).padStart(3,'0')}</div>
                <div><span className="text-slate-500">Update:</span> {activeModel.updateFrequency || 'Unknown'}</div>
                <div><span className="text-slate-500">Availability:</span> {activeModelField.status==='READY_NOW' ? <span className="text-emerald-300">Available</span> : <span className="text-amber-300">DATA UNAVAILABLE — {activeModelField.note || activeModel.status}</span>}</div>
                <div><span className="text-slate-500">License:</span> {activeModel.license}</div>
              </div>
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

          {openPanel === 'DataSources' && (
            <div className="space-y-3 text-[11px] text-slate-300">
              <div className="text-slate-400">Evidence-based source registry. Status reflects MesoVortexWX implementation/verification, not upstream existence.</div>
              <div className="flex flex-wrap gap-1">
                {(['ALL','IMPLEMENTED','PARTIAL','NOT_IMPLEMENTED'] as const).map((s) => (
                  <button key={s} type="button" onClick={() => setDataSourceFilter(s)} className={`rounded-full px-2 py-1 text-[10px] font-bold ${dataSourceFilter===s ? 'bg-cyan-600 text-white' : 'bg-slate-800 text-slate-200 hover:bg-slate-700'}`}>
                    {s === 'ALL' ? 'All' : DATA_SOURCE_STATUS_LABEL[s]}
                  </button>
                ))}
              </div>
              <div className="space-y-2 max-h-[55vh] overflow-auto pr-1">
                {DATA_SOURCES.filter((d) => dataSourceFilter === 'ALL' || d.status === dataSourceFilter).map((d) => (
                  <div key={d.id} className="rounded-lg border border-slate-800 bg-[#111827] p-2">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="font-bold text-slate-100">{d.data}</div>
                        <div className="text-[10px] text-slate-400">{d.source}{d.attribution ? ` · ${d.attribution}` : ''}</div>
                      </div>
                      <span className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-black uppercase ${d.status==='IMPLEMENTED' ? 'bg-emerald-500/20 text-emerald-300' : d.status==='PARTIAL' ? 'bg-amber-500/20 text-amber-300' : 'bg-slate-700 text-slate-300'}`}>
                        {DATA_SOURCE_STATUS_LABEL[d.status]}
                      </span>
                    </div>
                    <div className="mt-1 text-[10px] text-slate-500">{d.category}{d.url ? <> · <a href={d.url} target="_blank" rel="noreferrer" className="text-sky-400 hover:underline">source</a></> : null}</div>
                    {d.notes && <div className="mt-1 text-[10px] text-slate-400">{d.notes}</div>}
                  </div>
                ))}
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

              <div id="settings-section-layers" className="scroll-mt-12 rounded-lg border border-slate-800 bg-[#111827] p-2 space-y-1">
                <div className="text-[10px] font-black uppercase tracking-wider text-slate-500">Layers</div>
                <label className="flex items-center gap-2 font-bold cursor-pointer"><input type="checkbox" checked={showLightning} onChange={(e)=>setShowLightning(e.target.checked)} />Lightning</label>
                <label className="flex items-center gap-2 font-bold cursor-pointer"><input type="checkbox" checked={showRadarPills} onChange={(e)=>{ setShowRadarPills(e.target.checked); setShowRadarSites(e.target.checked); }} />Secondary Towers / Radar Pills</label>
                <label className="flex items-center gap-2 font-bold cursor-pointer"><input type="checkbox" checked={showRangeRings} onChange={(e)=>setShowRangeRings(e.target.checked)} />Range rings</label>
                <label className="flex items-center gap-2 font-bold cursor-pointer"><input type="checkbox" checked={showCounties} onChange={(e)=>setShowCounties(e.target.checked)} />County boundaries</label>
                <label className="flex items-center gap-2 font-bold cursor-pointer" title="Automatically select the radar nearest the map center while you pan">
                  <input type="checkbox" checked={autoRadar} onChange={(e)=>setAutoRadar(e.target.checked)} data-settings-auto-radar="true" />Auto radar selection
                </label>
                <div className="text-[10px] text-slate-500">
                  {autoRadar
                    ? `Auto: nearest radar to the map center${nearestAutoSite ? ` (${nearestAutoSite.name})` : ''}.`
                    : 'Auto: off — the selected radar site stays put unless you pick a tower pill or a search result.'}
                </div>
              </div>

              <div id="settings-section-observations" className="scroll-mt-12 rounded-lg border border-slate-800 bg-[#111827] p-2 space-y-1">
                <div className="text-[10px] font-black uppercase tracking-wider text-slate-500">Surface observations</div>
                <label className="flex items-center gap-2 font-bold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={surfaceLayers.observations}
                    onChange={(e)=>toggleSurfaceLayer('observations', e.target.checked)}
                  />
                  OBSERVATIONS (all supported networks)
                </label>
                <details>
                  <summary className="cursor-pointer text-[10px] text-slate-400">Network-specific controls (advanced)</summary>
                  <div className="mt-1 space-y-1">
                    {OBSERVATION_MASTER_LAYERS.map((id) => {
                      const layer = SURFACE_LAYERS.find((l) => l.id === id);
                      return (
                        <label key={id} className={`flex items-center gap-2 font-bold ${surfaceLayers.observations ? 'text-slate-500' : 'cursor-pointer'}`}>
                          <input
                            type="checkbox"
                            checked={surfaceLayers.observations || surfaceLayers[id]}
                            disabled={surfaceLayers.observations}
                            onChange={(e)=>toggleSurfaceLayer(id, e.target.checked)}
                          />
                          {layer?.name ?? id.toUpperCase()}
                        </label>
                      );
                    })}
                  </div>
                </details>
                <div className="text-[10px] text-slate-500">When OBSERVATIONS is on, every supported network plots together; duplicate stations resolve by source priority. Vendor networks without a verified feed stay DATA UNAVAILABLE.</div>
              </div>

              <div id="settings-section-overlays" className="scroll-mt-12 rounded-lg border border-slate-800 bg-[#111827] p-2 space-y-2">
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
                <div className="mt-2 border-t border-slate-800 pt-2">
                  <div className="mb-1 text-[10px] font-black uppercase tracking-wider text-slate-400">Workspace panels</div>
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
              </div>

              <div id="settings-section-units" className="scroll-mt-12 rounded-lg border border-slate-800 bg-[#111827] p-2 space-y-2">
                <div className="text-[10px] font-black uppercase tracking-wider text-slate-500">Velocity Units</div>
                <div className="flex gap-1">
                  {(['mph','knots','kmh'] as const).map(u => (
                    <button key={u} type="button" onClick={()=>setVelocityUnit(u)} className={`rounded-full px-2 py-1 text-[11px] font-bold ${velocityUnit===u?'bg-cyan-600 text-white':'bg-slate-800 text-slate-200'}`}>{u==='kmh'?'km/h':u}</button>
                  ))}
                </div>
              </div>

              <div id="settings-section-palettes" className="scroll-mt-12 rounded-lg border border-slate-800 bg-[#111827] p-2 space-y-2">
                <div className="text-[10px] font-black uppercase tracking-wider text-slate-500">Color Tables / Palettes</div>
                <label className="block text-[10px] text-slate-500">Reflectivity Palette</label>
                <select value={colorTable} onChange={(e)=>setColorTable(e.target.value)} className="w-full rounded-md border border-slate-700 bg-slate-900 px-2 py-1.5 text-[11px] text-slate-200 outline-none">
                  <option value="nws">NWS</option><option value="br">BR</option><option value="vel">Velocity</option><option value="cc">CC</option>
                </select>
                <label className="block text-[10px] text-slate-500">Import .pal (Gibson Ridge / NOAA Weather / WX Tools compatible)</label>
                <input type="file" accept=".pal,.txt,text/plain" onChange={async (e)=>{
                  const f=e.target.files?.[0]; if(!f) return;
                  try { const txt=await f.text(); const pal=parsePal(txt, f.name.replace(/\.(pal|txt)$/i,'')); setImportedPal(pal); setImportedPalStatus(`Imported ${pal.name} (${pal.colors.length} colors). Rendering uses existing verified palette pipeline; custom palette mapping is not yet applied to raster tiles.`); }
                  catch { setImportedPal(null); setImportedPalStatus('DATA UNAVAILABLE - could not parse palette file.'); }
                  e.currentTarget.value='';
                }} className="block w-full text-[10px] text-slate-400 file:mr-2 file:rounded file:border-0 file:bg-slate-800 file:px-2 file:py-1 file:text-[10px] file:font-bold file:text-slate-200" />
                {importedPalStatus && <div className="text-[10px] text-slate-400">{importedPalStatus}</div>}
              </div>

              <div id="settings-section-alerts" className="scroll-mt-12 rounded-lg border border-slate-800 bg-[#111827] p-2 space-y-2">
                <div className="text-[10px] font-black uppercase tracking-wider text-slate-500">Alerts</div>
                <label className="flex items-center gap-2 font-bold cursor-pointer"><input type="checkbox" checked={warningPopup} onChange={(e)=>setWarningPopup(e.target.checked)} />Show warning banners</label>
                <button type="button" onClick={()=>setAlertSettingsOpen(true)} className="w-full rounded-lg bg-slate-800 px-3 py-2 text-left text-[11px] font-bold text-slate-200 hover:bg-slate-700">
                  Open Alert Settings →
                </button>
                <div className="text-[10px] text-slate-500">Voice, sounds, colors, per-type overrides, and reminder cadence live in one place: Alert Settings.</div>
              </div>

              <div id="settings-section-map" className="scroll-mt-12 rounded-lg border border-slate-800 bg-[#111827] p-2">
                <div className="mb-1 text-[10px] font-black uppercase tracking-wider text-slate-500">Map Projection</div>
                <div className="grid grid-cols-2 gap-1">
                  <button type="button" onClick={()=>handleSelectProjection('mercator')} className={`rounded-lg px-2 py-1.5 text-[11px] font-black ${projectionMode==='mercator'?'bg-slate-100 text-slate-900':'bg-slate-800 text-slate-200'}`}>Flat Map</button>
                  <button type="button" onClick={()=>handleSelectProjection('globe')} className={`rounded-lg px-2 py-1.5 text-[11px] font-black ${projectionMode==='globe'?'bg-cyan-600 text-white':'bg-slate-800 text-slate-200'}`}>Globe</button>
                </div>
                <div className="mt-2"><div className="mb-1 flex items-center justify-between text-[10px] font-black uppercase tracking-wider text-slate-500"><span>3D View · camera pitch/tilt</span><span>{mapPitch}°</span></div><input type="range" min={0} max={60} step={5} value={mapPitch} onChange={(e)=>setMapPitch(Number(e.target.value))} className="w-full" /><div className="mt-1 text-[10px] leading-snug text-slate-500">Camera pitch over the radar raster. This is a 3-D view, not a 3-D radar volume: there is no terrain, no vertical exaggeration, and no volumetric rendering. Verified 3-D radar rendering is UNAVAILABLE in this build.</div></div>
              </div>
              <div className="rounded-lg border border-slate-800 bg-[#111827] p-2 text-[10px] text-slate-500">
                Pane layout (Expert, Triple, Quad) is controlled from the top toolbar so there is only one place to switch it.
              </div>

              <div id="settings-section-tools" className="scroll-mt-12">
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
