'use client';

import { useEffect, useRef, useState, useCallback } from 'react';
import * as maplibregl from 'maplibre-gl';
import type { Map as MapLibreMap } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { RADAR_SITES } from '../lib/radar-config';
import { computeMaxReflectivityCanvas, interpolateReflectivityFrames } from '../lib/max-reflectivity';
import { registerSyncedMap } from '../lib/map-sync';
import {
  DEFAULT_SATELLITE_SELECTION,
  getSatelliteProbeTile,
  applySatelliteProbeTile,
  getSatelliteTileBounds,
  getSatelliteTileMaxzoom,
  getSatelliteTileUrl,
  normalizeSatelliteSelection,
  type SatelliteSelection,
} from '../lib/satellite';
import { buildBasemapStyle, applyBoundaryPreferences } from '../lib/map/basemap-styles';
import { getModelById } from '../lib/model-registry';
import { isPageVisible } from '../lib/perf/visibility';
import { fetchSharedJson } from '../lib/perf/shared-fetch';
import { getRadarRasterRenderConfig } from '../lib/radar/render-config';
import { level2MomentForProduct } from '../lib/radar/level2-product-map';
import { encodePaletteStops, type PaletteFamily, type TransferredStop } from '../lib/radar/palette-transfer';
import { CameraPopupModal } from './CameraPopupModal';
import { distanceMeters, formatArea, formatDistance, polygonAreaMeters2, polylineMeters, type LngLat } from '../lib/map-tools/geo';

declare global {
  interface Window {
    __mesoMap?: import('maplibre-gl').Map;
  }
}

/**
 * Phase 22 — no unexplained blank radar.
 *
 * MapLibre exposes only the HTTP status of a failed tile, not the route's JSON
 * body. This maps the status to an honest sentence that names what failed, why,
 * and what the operator can do next. When a status alone is not enough, the map
 * follows up with `/api/radar/availability`, which returns the measured reason
 * from the same shared volume cache.
 */
/** Phase 26B: display-only short source label (host) — full provenance
 *  stays in the data-model-source attribute; the chip no longer prints
 *  raw URLs with query strings across the map. */
export function shortSourceLabel(source: string): string {
  try { return new URL(source).host || source; } catch { return source; }
}

export function describeRadarFailure(status: number | string, context: { site?: string; product?: string; tilt?: string }): string {
  const site = context.site || 'this site';
  const product = (context.product || 'radar').toUpperCase();
  if (status === 502) {
    return `RADAR UNAVAILABLE — the upstream Level II source returned 502 for ${site}. The feed is not answering; try again in a minute or choose another radar site.`;
  }
  if (status === 503) {
    return `RADAR UNAVAILABLE — ${site} is temporarily unavailable (503). Try again shortly.`;
  }
  if (status === 404) {
    return `PRODUCT UNAVAILABLE — ${product} is not produced for ${site}. Choose a product this radar measures, or a different site.`;
  }
  return `RADAR UNAVAILABLE — ${site} ${product} could not be loaded (${status}). Try another site, or refresh to retry.`;
}

import { declusterStationPlots, normalizeStationPlots, stationDetailFields, DATA_UNAVAILABLE } from '../lib/surface/station-model';
import { drawStationModels, hitTestStationModels, type PositionedStationPlot } from '../lib/surface/draw-station-model';
import { getCompositeSource, COMPOSITE_SOURCES } from '../lib/radar/composite-sources';
import { assessStormRotation, rotationMarkersGeoJson, type RotationDetectionResult } from '../lib/radar/rotation-detection';
import { DEFAULT_OUTLOOK_PRODUCT, getOutlookProduct, normalizeOutlookDay, outlookFeatureColors, outlookFeatureLabel } from '../lib/outlooks';
import { isEmergencyEvent } from '../lib/alerts/categories';
import type { SurfaceLayerId, StationPlot } from '../lib/surface/types';

// Next/webpack bundles maplibre-gl, so the library's relative worker URL
// (./maplibre-gl-worker.mjs) resolves to a chunk that does not exist. Serve the
// worker that ships with the pinned maplibre-gl version from /public instead
// (scripts/copy-maplibre-worker.mjs copies it on install).
maplibregl.setWorkerUrl('/maplibre/maplibre-gl-worker.mjs');

export type ModeTab = 'Radar' | '3D Radar' | 'Composite' | 'Satellite' | 'Outlooks' | 'Models' | 'Soundings';
export type MapContextFeatureType = 'warning' | 'camera' | 'storm-report' | 'spotter';

export interface MapContextCandidate {
  featureType: MapContextFeatureType;
  featureId: string | null;
  featureMeta: Record<string, any>;
  featureCoordinates: [number, number] | null;
  openDetails?: () => void;
}

export type BasemapType = 'satellite-streets' | 'custom-weather' | 'mapbox' | 'satellite' | 'hybrid' | 'light';
export type BasemapId = BasemapType;

export type MapToolMode = 'none' | 'measure-distance' | 'measure-area' | 'draw-point' | 'draw-line' | 'draw-polygon' | 'annotate' | 'sounding';

export interface MapToolMeasurement {
  id: string;
  kind: 'distance' | 'area';
  label: string;
  value: string;
  points: Array<[number, number]>;
}

export interface MapToolDrawing {
  id: string;
  kind: 'point' | 'line' | 'polygon' | 'annotation';
  label?: string;
  points: Array<[number, number]>;
  color: string;
}

export interface SpotterPin {
  id: string;
  hazardType: string;
  description: string;
  hailSize?: string;
  lat: number;
  lon: number;
  timestamp: string;
  callsign: string;
}

export interface RadarMapProps {
  product?: string;
  radarSite?: string;
  mode?: ModeTab | string;
  tilt?: string;
  maxRefWindow?: number;
  basemap?: BasemapType | string;
  spcDay?: 'Day 1' | 'Day 2' | 'Day 3' | string;
  /** SPC convective hazard breakdown (categorical/tornado/wind/hail). */
  spcHazard?: string;
  /** Selected verified outlook product: convective, fire weather, ERO, drought, CPC. */
  outlookProduct?: string;
  /** Verified outlook polygon fill opacity (0.05-0.8). */
  outlookOpacity?: number;
  radarOpacity?: number;
  crossSectionMode?: boolean;
  inspectionMode?: boolean;
  showRangeRings?: boolean;
  showRadarPills?: boolean;
  showLightning?: boolean;
  showLSR?: boolean;
  /** Legacy alias for the METAR station-model layer. */
  showMetars?: boolean;
  /** Independent workstation surface layers. */
  surfaceLayers?: Partial<Record<SurfaceLayerId, boolean>>;
  surfaceGeoJson?: any;
  /** Phase 30 DOT camera pilot: UDOT camera GeoJSON (undefined = layer off). */
  cameraGeoJson?: any;
  /** Fires on camera settle so panels can query stations near the current view. */
  onCameraChange?: (center: { lat: number; lon: number; zoom: number }) => void;
  showWatches?: boolean;
  showWarnings?: boolean;
  compositeSource?: string;
  showMCD?: boolean;
  /** Deterministic rotation detection result from Level II storm analysis. */
  rotationAnalysis?: any | null;
  showSpotters?: boolean; // people/positions layer
  showSpotterReports?: boolean; // report events layer
  /** Overlay the live MRMS 30-minute rotation-track raster on single-site radar. */
  showStormTracks?: boolean;
  spotterFilters?: {
    tornado?: boolean;
    funnel?: boolean;
    wallCloud?: boolean;
    hail?: boolean;
    wind?: boolean;
    flooding?: boolean;
  };
  showFastScan?: boolean;
  fastScan?: boolean;
  showFlashReflectivity?: boolean;
  flashReflectivity?: boolean;
  flashRange?: [number, number];
  spotterReports?: SpotterPin[];
  spotterData?: any[];
  /** Normalized NWS alerts (warnings, watches, advisories, statements). */
  alertFeatures?: any;
  /** Join camera movement with other maps sharing this id. */
  syncGroup?: string | null;
  /** Shared playback frame index (aligned to 5-min IEM archive cadence). */
  playbackIndex?: number;
  /** True when global playback is active; used to show LIVE ONLY on non-archived sources. */
  playbackActive?: boolean;
  /** GOES satellite selection when mode is Satellite. */
  satelliteSelection?: SatelliteSelection;
  showSatelliteOverlay?: boolean;
  satelliteOverlayOpacity?: number;
  /** Flat mercator or globe projection. */
  projectionMode?: 'mercator' | 'globe';
  /** Show official NHC/CPHC active tropical cyclones. */
  showHurricanes?: boolean;
  /** Map pitch in degrees for 3D camera view (0-75). */
  mapPitch?: number;
  /** Model workstation selection (verified sources only). */
  modelId?: string;
  modelField?: string;
  modelRun?: string;
  modelForecastHour?: number;
  /** Phase 29E layering: render the model raster OVER the radar in Radar mode. */
  modelOverlay?: boolean;
  modelOverlayOpacity?: number;
  /** Phase 29E: right-click weather inspection point callback. */
  onWeatherInspect?: (lat: number, lon: number) => void;
  onNewScan?: (info: { latencySec: number; timestamp: string; site: string }) => void;
  onSelectSite?: (siteId: string) => void;
  /** Phase 25B: one-click recovery from the tile-error banner (e.g. switch
   *  SR velocity → SR reflectivity when the moment is absent at this site). */
  onRecoverProduct?: (product: string) => void;
  /** Phase 22: predictive warming — hover intent loads the volume before the click. */
  onWarmSite?: (siteId: string) => void;
  /** Phase 18A: auto radar selection. Receives the viewport center on moveend. */
  onAutoRadarSelection?: (lat: number, lon: number) => void;
  /** Phase 18C: operator radar smoothing preference (linear vs nearest resampling). */
  smoothing?: boolean;
  /** Phase 21: operator tile-fade preference. */
  radarFade?: boolean;
  /** Phase 18C: selected color table (nws | br | vel | cc). */
  colorTable?: string;
  /** Phase 24B: stops of an imported custom palette, when one is selected. */
  paletteStops?: TransferredStop[] | null;
  paletteFamily?: PaletteFamily;
  /** Phase 18D: reflectivity dBZ clutter floor. 0 disables the filter. */
  clutterFloorDbz?: number;
  onSelectWarningFromMap?: (w: any, lat?: number, lon?: number) => void;
  /** Opens the official SPC mesoscale discussion reader. */
  onSelectMcd?: (discussion: { number: string; name: string; issueTime: string | null; url: string | null }) => void;
  /** Right-click on the map: receives coordinates, the primary feature, and all distinct overlapping feature candidates. */
  onMapContextClick?: (lat: number, lon: number, screenX: number, screenY: number, featureType?: 'warning' | 'camera' | 'spotter' | 'storm-report' | 'empty', featureId?: string | null, featureMeta?: any, featureOptions?: Array<{ featureType: 'warning' | 'camera' | 'spotter' | 'storm-report'; featureId: string | null; featureMeta: any }>) => void;
  onCursorMove?: (lat: number, lon: number) => void;
  alertOutlineThickness?: number;
  emergencyEffects?: boolean;
  onCrossSectionComplete?: (pointA: [number, number], pointB: [number, number]) => void;
  /** Phase 18E: live cursor position while a cross-section line is being drawn. */
  onCrossSectionPreview?: (point: [number, number] | null, startPoint?: [number, number] | null) => void;
  /** Phase 31A: controlled cross-section line (A/B endpoints) for drag-to-place editing. */
  crossSectionLine?: { a: [number, number]; b: [number, number] } | null;
  /** Phase 31A: fires while an endpoint is being dragged, for real-time re-fetch. */
  onCrossSectionDrag?: (endpoint: 'a' | 'b', lon: number, lat: number) => void;
  /** Phase 18E: makes this pane the one the control bar addresses. */
  onPaneActivate?: () => void;
  onToolMeasurementsChange?: (items: MapToolMeasurement[]) => void;
  onToolDrawingsChange?: (items: MapToolDrawing[]) => void;
  /** Controlled user drawings. When provided, the parent owns persistence. */
  toolDrawings?: MapToolDrawing[];
  onToolModeChange?: (mode: MapToolMode) => void;
  onSoundingPoint?: (lat: number, lon: number) => void;
  /** Phase 36 P7: open the 3D radar volume for a camera's state. */
  onOpen3D?: (state: string) => void;
  focusTarget?: { lat: number; lon: number; zoom?: number; ts?: number } | null;

  /** Phase 42M-A — Map boundary customization preferences. */
  boundaryPrefs?: {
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
  };
  onBoundaryPrefsChange?: (prefs: {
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
  }) => void;
  [key: string]: any;
}

/** Accept either a precomputed Phase 18 result or a raw storm-analysis payload. */
function asRotationDetection(value: any): RotationDetectionResult | null {
  if (!value) return null;
  if (value.detector === 'DETERMINISTIC_ROTATION_DETECTION_ONLY' && Array.isArray(value.markers)) {
    return value as RotationDetectionResult;
  }
  return assessStormRotation(value);
}

/**
 * Active weather gate for the quiet-weather scan notification. Only warnings,
 * emergencies, or a detected circulation qualify; ordinary watches/advisories
 * do not.
 */
function hasActiveWeather(alerts: any, rotationAnalysis: any): boolean {
  const features = Array.isArray(alerts?.features) ? alerts.features : [];
  const warningActive = features.some((feature: any) => {
    const props = feature?.properties || {};
    const category = String(props.category || '').toLowerCase();
    const event = String(props.event || '');
    return category === 'warning'
      || /tornado|severe thunderstorm|flash flood|storm surge|hurricane|typhoon|emergency/i.test(event);
  });
  if (warningActive) return true;
  const detection = asRotationDetection(rotationAnalysis);
  return Boolean(detection?.available && detection.markers.length > 0);
}

const RADAR_SOURCE_ID = 'mv-radar-source';
const RADAR_LAYER_ID = 'mv-radar-layer';
const RADAR_PREVIOUS_SOURCE_ID = 'mv-radar-previous-source';
const RADAR_PREVIOUS_LAYER_ID = 'mv-radar-previous-layer';
const SATELLITE_SOURCE_ID = 'mv-satellite-source';
const SATELLITE_LAYER_ID = 'mv-satellite-layer';
const SATELLITE_OVERLAY_SOURCE_ID = 'mv-satellite-overlay-source';
const SATELLITE_OVERLAY_LAYER_ID = 'mv-satellite-overlay-layer';
const ROTATION_SOURCE_ID = 'mv-rotation-tracks-source';
const ROTATION_LAYER_ID = 'mv-rotation-tracks-layer';
const ROTATION_MARKER_SOURCE_ID = 'mv-rotation-detection-source';
const ROTATION_MARKER_HALO_ID = 'mv-rotation-detection-halo';
const ROTATION_MARKER_CIRCLE_ID = 'mv-rotation-detection-circle';
const ROTATION_MARKER_RING_SOURCE_ID = 'mv-rotation-detection-ring-source';
const ROTATION_MARKER_RING_LINE_ID = 'mv-rotation-detection-ring-line';
const ROTATION_MARKER_RING_FILL_ID = 'mv-rotation-detection-ring-fill';
const ROTATION_MARKER_TRACK_SOURCE_ID = 'mv-rotation-detection-track-source';
const ROTATION_MARKER_TRACK_LAYER_ID = 'mv-rotation-detection-track-line';
const ROTATION_MARKER_LABEL_ID = 'mv-rotation-detection-label';
const XSEC_LINE_SOURCE_ID = 'mv-xsec-line-source';
const XSEC_LINE_LAYER_ID = 'mv-xsec-line';
const XSEC_MARKER_SOURCE_ID = 'mv-xsec-marker-source';
const XSEC_MARKER_LAYER_ID = 'mv-xsec-marker';
const XSEC_LABEL_LAYER_ID = 'mv-xsec-label';
const RASTER_SOURCE_IDS = [RADAR_SOURCE_ID, RADAR_PREVIOUS_SOURCE_ID, SATELLITE_SOURCE_ID, SATELLITE_OVERLAY_SOURCE_ID];
const FASTSCAN_REVEAL_MS = 6000;
// Phase 18D: the radar layer never drops below this fraction during a scan
// reveal. A new scan arriving is the moment an operator most needs the radar.
const REVEAL_FLOOR_OPACITY = 0.35;
const WARNINGS_SOURCE_ID = 'mv-warnings-source';
const WARNINGS_FILL_ID = 'mv-warnings-fill';
const WARNINGS_LINE_OUTER_ID = 'mv-warnings-line-outer';
const WARNINGS_LINE_INNER_ID = 'mv-warnings-line-inner';
const MCD_SOURCE_ID = 'mv-mcd-source';
const MCD_FILL_ID = 'mv-mcd-fill';
const MCD_LINE_ID = 'mv-mcd-line';
const MCD_LABEL_ID = 'mv-mcd-label';
const SURFACE_SOURCE_ID = 'mv-surface-source';
const SURFACE_POINT_ID = 'mv-surface-point';
const SURFACE_LABEL_ID = 'mv-surface-label';
const RINGS_SOURCE_ID = 'mv-rings-source';
const RINGS_LAYER_ID = 'mv-rings-layer';
const RINGS_LABEL_ID = 'mv-rings-label';
const SWEEP_SOURCE_ID = 'mv-sweep-source';
const SWEEP_LINE_ID = 'mv-sweep-line';
const SWEEP_FILL_ID = 'mv-sweep-fill';
const SPOTTER_SOURCE_ID = 'mv-spotters-source';
const SPOTTER_TRAIL_SOURCE_ID = 'mv-spotters-trail-source';
const SPOTTER_TRAIL_LAYER_ID = 'mv-spotters-trail';
const SPOTTER_HALO_LAYER_ID = 'mv-spotters-halo';
const TOOL_SOURCE_ID = 'mv-tool-source';
const TOOL_FILL_ID = 'mv-tool-fill';
const TOOL_LINE_ID = 'mv-tool-line';
const TOOL_POINT_ID = 'mv-tool-point';
const TOOL_LABEL_ID = 'mv-tool-label';
const TOOL_DRAFT_SOURCE_ID = 'mv-tool-draft-source';
const TOOL_DRAFT_LINE_ID = 'mv-tool-draft-line';
const TOOL_DRAFT_POINT_ID = 'mv-tool-draft-point';
const HURRICANE_CONE_SOURCE_ID = 'mv-hurricane-cone-source';
const HURRICANE_CONE_FILL_ID = 'mv-hurricane-cone-fill';
const HURRICANE_CONE_LINE_ID = 'mv-hurricane-cone-line';
const HURRICANE_TRACK_SOURCE_ID = 'mv-hurricane-track-source';
const HURRICANE_TRACK_LINE_ID = 'mv-hurricane-track-line';
const HURRICANE_RADII_SOURCE_ID = 'mv-hurricane-radii-source';
const HURRICANE_RADII_FILL_ID = 'mv-hurricane-radii-fill';
const HURRICANE_RADII_LINE_ID = 'mv-hurricane-radii-line';
const HURRICANE_POINTS_SOURCE_ID = 'mv-hurricane-points-source';
const HURRICANE_POINTS_CIRCLE_ID = 'mv-hurricane-points-circle';
const HURRICANE_POINTS_LABEL_ID = 'mv-hurricane-points-label';
const HURRICANE_CURRENT_SOURCE_ID = 'mv-hurricane-current-source';
const HURRICANE_CURRENT_HALO_ID = 'mv-hurricane-current-halo';
const HURRICANE_CURRENT_CIRCLE_ID = 'mv-hurricane-current-circle';
const HURRICANE_CURRENT_LABEL_ID = 'mv-hurricane-current-label';
const GLM_SOURCE_ID = 'mv-glm-source';
const GLM_DENSITY_SOURCE_ID = 'mv-glm-density-source';
const GLM_DENSITY_LAYER_ID = 'mv-glm-density';
const GLM_LAYER_ID = 'mv-glm-layer';
const GLM_GLOW_ID = 'mv-glm-glow';
const MODEL_SOURCE_ID = 'mv-model-source';
const MODEL_LAYER_ID = 'mv-model-layer';
const SPOTTER_PULSE_LAYER_ID = 'mv-spotters-pulse';
const SPOTTER_POSITION_LAYER_ID = 'mv-spotters-position';
const SPOTTER_REPORT_LAYER_ID = 'mv-spotters-report';

const REPORT_SOURCE_ID = 'mv-reports-source';
const REPORT_HALO_LAYER_ID = 'mv-reports-halo';
const REPORT_POINT_LAYER_ID = 'mv-reports-point';
const REPORT_ICON_LAYER_ID = 'mv-reports-icon';
const OUTLOOK_SOURCE_ID = 'mv-outlook-source';
const OUTLOOK_FILL_ID = 'mv-outlook-fill';
const OUTLOOK_LINE_ID = 'mv-outlook-line';
const OUTLOOK_LABEL_ID = 'mv-outlook-label';

/**
 * Phase 31 — representative sampling for national presence.
 *
 * Never returns zero objects when the input is non-empty: always returns at
 * least one representative object per grid cell, so national zoom still shows
 * actual cameras/reports/spotters instead of count bubbles or empty space.
 * Grid cell size shrinks as zoom increases, so density grows smoothly with
 * zoom rather than appearing/disappearing at hard cutoffs.
 */
function sampleByGrid(features: any[], cellSizeDegrees: number): any[] {
  const grid = new Map<string, any>();
  const result: any[] = [];
  for (const f of features) {
    const coords = f?.geometry?.coordinates;
    if (!Array.isArray(coords) || coords.length < 2) continue;
    const [lon, lat] = coords;
    if (!Number.isFinite(lon) || !Number.isFinite(lat)) continue;
    const key = `${Math.floor(lon / cellSizeDegrees)},${Math.floor(lat / cellSizeDegrees)}`;
    if (!grid.has(key)) {
      grid.set(key, f);
      result.push(f);
    }
  }
  if (result.length === 0 && features.length > 0) result.push(features[0]);
  return result;
}

/** Sample camera features by zoom: national zoom shows a sparse grid of real
 *  cameras (never zero), regional zoom shows more, local zoom shows all. */
function sampleCameras(features: any[], zoom: number): any[] {
  if (zoom >= 7) return features;
  if (zoom >= 5.5) return sampleByGrid(features, 0.75);
  if (zoom >= 4.5) return sampleByGrid(features, 2);
  if (zoom < 3) return sampleByGrid(features, 8);
  return sampleByGrid(features, 4);
}

/** Sample spotter report features by zoom, same principle as cameras. */
function sampleReports(features: any[], zoom: number): any[] {
  if (zoom >= 6.5) return features;
  if (zoom >= 5) return sampleByGrid(features, 1);
  if (zoom < 3) return sampleByGrid(features, 6);
  return sampleByGrid(features, 3);
}

/** Sample radar tower sites by zoom: national zoom shows a sparse grid of real
 *  sites (never zero), regional zoom shows more, local zoom shows all. Sites
 *  have lon/lat directly (not GeoJSON coordinates). */
function sampleSitesByGrid(sites: any[], zoom: number): any[] {
  if (zoom >= 7) return sites;
  if (zoom >= 5.5) return sampleByGridSites(sites, 0.75);
  if (zoom >= 4.5) return sampleByGridSites(sites, 2);
  if (zoom < 3) return sampleByGridSites(sites, 8);
  return sampleByGridSites(sites, 4);
}

/** Grid-based sampling for plain site objects with lon/lat properties. */
function sampleByGridSites(sites: any[], cellSizeDegrees: number): any[] {
  const grid = new Map<string, any>();
  const result: any[] = [];
  for (const s of sites) {
    if (!Number.isFinite(s.lon) || !Number.isFinite(s.lat)) continue;
    const key = `${Math.floor(s.lon / cellSizeDegrees)},${Math.floor(s.lat / cellSizeDegrees)}`;
    if (!grid.has(key)) {
      grid.set(key, s);
      result.push(s);
    }
  }
  if (result.length === 0 && sites.length > 0) result.push(sites[0]);
  return result;
}

/** Escape untrusted upstream text before it reaches MapLibre's setHTML. */
function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .slice(0, 600)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function makeRangeRings(lat: number, lon: number) {
  const rings = [25, 50, 100, 124];
  const features: any[] = [];

  rings.forEach((nm) => {
    const coords: [number, number][] = [];
    const pts = 64;
    const radDeg = (nm * 1.852) / 111.32;

    for (let i = 0; i <= pts; i++) {
      const a = (i * 2 * Math.PI) / pts;
      coords.push([
        lon + (radDeg * Math.cos(a)) / Math.cos((lat * Math.PI) / 180),
        lat + radDeg * Math.sin(a),
      ]);
    }

    features.push({
      type: 'Feature',
      geometry: { type: 'LineString', coordinates: coords },
      properties: { label: `${nm} nm` },
    });

    features.push({
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [lon, lat + radDeg] },
      properties: { label: `${nm} nm` },
    });
  });

  return { type: 'FeatureCollection', features };
}

function makeSweepGeoJSON(lat: number, lon: number, angleDeg: number) {
  const radiusNm = 124;
  const radDeg = (radiusNm * 1.852) / 111.32;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const endLat = lat + radDeg * Math.cos(toRad(angleDeg));
  const endLon = lon + (radDeg * Math.sin(toRad(angleDeg))) / Math.cos(toRad(lat));
  // Small wedge behind the sweep line for a "paint" feel.
  const wedgeWidth = 18; // degrees
  const wedgeCoords: [number, number][] = [[lon, lat]];
  for (let a = angleDeg - wedgeWidth; a <= angleDeg; a += 2) {
    const wLat = lat + radDeg * Math.cos(toRad(a));
    const wLon = lon + (radDeg * Math.sin(toRad(a))) / Math.cos(toRad(lat));
    wedgeCoords.push([wLon, wLat]);
  }
  wedgeCoords.push([lon, lat]);
  return {
    type: 'FeatureCollection' as const,
    features: [
      {
        type: 'Feature' as const,
        geometry: { type: 'LineString' as const, coordinates: [[lon, lat], [endLon, endLat]] },
        properties: {},
      },
      {
        type: 'Feature' as const,
        geometry: { type: 'Polygon' as const, coordinates: [wedgeCoords] },
        properties: {},
      },
    ],
  };
}

type SpotterObservation = {
  lon: number;
  lat: number;
  timeMs: number;
};

const SPOTTER_HISTORY_WINDOW_MS = 30 * 60 * 1000;

/** Great-circle distance in statute miles. */
function distanceMiles(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)) * 0.621371;
}

export type CameraProperties = {
  station?: string | null;
  name: string;
  state: string;
  route?: string | null;
  direction?: string | null;
  status?: string | null;
  imageUrl?: string | null;
  videoUrl?: string | null;
  videoType?: 'hls' | 'dash' | 'mp4' | 'mjpeg' | null;
  cameraType?: 'Traffic' | 'Weather' | 'Tower' | 'Hazard' | 'Wildfire' | 'Coastal' | null;
  externalUrl?: string | null;
  attribution: string;
  stillAvailable: boolean;
  lastUpdated?: string | null;
  /** Spec §3 media taxonomy. Stills are REFRESHING_SNAPSHOT, never LIVE_VIDEO. */
  mediaClass?: 'LIVE_VIDEO' | 'LIVE_PANORAMA' | 'REFRESHING_SNAPSHOT' | 'TIMELAPSE' | 'OFFLINE' | 'RESTRICTED' | 'UNKNOWN' | null;
  /** FAA WeatherCams directional camera — image resolved lazily via /api/cameras/faa/image. */
  faaCameraId?: number | null;
  /** Official FAA 360° panorama viewer URL (clear-day imagery) when available. */
  panoramaUrl?: string | null;
  /** MDOT (Mississippi) site id — stream resolved lazily via regional/ms-stream. */
  msSiteId?: number | null;
  /** Feature coordinates for the optional nearby-weather overlay (§17). */
  latitude?: number | null;
  longitude?: number | null;
};

export function RadarMap({
  product = 'ref',
  radarSite = 'KLZK',
  mode = 'Radar',
  spcDay = 'Day 1',
  spcHazard = 'categorical',
  outlookProduct = DEFAULT_OUTLOOK_PRODUCT,
  tilt = '0.5',
  maxRefWindow = 10,
  basemap = 'satellite-streets',
  radarOpacity = 0.88,
  smoothing,
  radarFade,
  colorTable,
  onRecoverProduct,
  paletteStops = null,
  paletteFamily = 'reflectivity',
  clutterFloorDbz = 0,
  crossSectionMode = false,
  crossSectionLine = null,
  inspectionMode = false,
  toolMode = 'none',
  toolRevision = 0,
  showRangeRings = true,
  showRadarPills = true,
  showWarnings = true,
  compositeSource = 'iem_n0q',
  showWatches = true,
  showMCD = true,
  rotationAnalysis = null,
  showSpotters = false,
  showSpotterReports = false,
  showStormTracks = false,
  spotterFilters = {
    tornado: true,
    funnel: true,
    wallCloud: true,
    hail: true,
    wind: true,
    flooding: true,
  },
  showFastScan = false,
  fastScan: fastScanProp,
  showFlashReflectivity = false,
  flashReflectivity: flashReflectivityProp,
  flashRange = [60, 80],
  showLightning = false,
  showMetars = false,
  surfaceLayers,
  surfaceGeoJson = { type: 'FeatureCollection', features: [] },
  cameraGeoJson,
  onCameraChange,
  spotterData = [],
  alertFeatures = { type: 'FeatureCollection', features: [] },
  syncGroup = null,
  playbackIndex = 0,
  playbackActive = false,
  satelliteSelection = DEFAULT_SATELLITE_SELECTION,
  showSatelliteOverlay = false,
  satelliteOverlayOpacity = 35,
  projectionMode = 'mercator',
  outlookOpacity = 0.25,
  showHurricanes = false,
  mapPitch = 0,
  modelId = 'gdps-geml',
  modelField = 'temp',
  modelRun = 'latest',
  modelForecastHour = 0,
  modelOverlay = false,
  modelOverlayOpacity = 0.45,
  onWeatherInspect,
  onNewScan,
  onSelectSite,
  onWarmSite,
  onSelectWarningFromMap,
  onSelectMcd,
  onMapContextClick,
  onCursorMove,
  onAutoRadarSelection,
  alertOutlineThickness = 2,
  emergencyEffects = true,
  onCrossSectionComplete,
  onCrossSectionPreview,
  onCrossSectionDrag,
  onPaneActivate,
  onToolMeasurementsChange,
  onToolDrawingsChange,
  toolDrawings: controlledToolDrawings,
  onToolModeChange,
  onSoundingPoint,
  /** Phase 36 P7: open the 3D radar volume for a camera's state. */
  onOpen3D,
  focusTarget = null,
  /** Phase 42M-A — boundary preferences passed from page.tsx. */
  boundaryPrefs,
}: RadarMapProps) {
  const [scanIngesting, setScanIngesting] = useState(false);
  /**
   * Phase 21A — a site or product change re-fetches the upstream Level II
   * volume (measured 6.6-7.9 s cold, 30-80 ms afterwards). Until a tile from
   * the new source actually arrives the operator is still looking at the
   * previous site's radar, so the map says so instead of showing stale data.
   */
  const [radarIngestLoading, setRadarIngestLoading] = useState(false);
  /**
   * Phase 24B: whether the load in progress is this session's first for the
   * site, or a scan refresh. The chip used to always say "First scan fetch for
   * this site takes a few seconds", which is wrong for an update that arrives
   * minutes into a storm and reads as a broken radar.
   */
  const [radarIngestFirst, setRadarIngestFirst] = useState(true);
  /** Sites whose tiles have actually been drawn in this session. */
  const drawnSitesRef = useRef<Set<string>>(new Set());
  /**
   * Phase 21B: true once the new raster's first tile has actually arrived.
   * FastScan used to run for a fixed FASTSCAN_REVEAL_MS and stop on the timer,
   * so the sweep could finish before (or after) the scan it was announcing.
   * Arrival now completes the reveal; the timer stays only as a ceiling.
   */
  const revealArrivedRef = useRef(false);
  const revealMapRef = useRef<MapLibreMap | null>(null);
  /** Full radar opacity, restored when the reveal completes early. */
  const revealFloorOpacityRef = useRef<number | null>(null);
  const [scanIngestDismissed, setScanIngestDismissed] = useState(false);
  const [fastScanStatus, setFastScanStatus] = useState<{ available: boolean; scanTime: string | null; source: string | null }>({ available: false, scanTime: null, source: null });
  // One-shot, active-weather-only scan notification. It is intentionally not
  // an interval/flash loop; the pill pulses once and the timestamp updates.
  const [scanNotice, setScanNotice] = useState<{ scanTime: string; site: string; token: number } | null>(null);
  const [inspectionResult, setInspectionResult] = useState<{ lat: number; lon: number; product: string; site: string; tilt: string; time: string; value: string; note?: string } | null>(null);
  const [toolMeasurements, setToolMeasurements] = useState<MapToolMeasurement[]>([]);
  const [localToolDrawings, setLocalToolDrawings] = useState<MapToolDrawing[]>([]);
  const [cameraModal, setCameraModal] = useState<CameraProperties | null>(null);
  const toolDrawings = controlledToolDrawings ?? localToolDrawings;
  const toolDrawingsRef = useRef<MapToolDrawing[]>(toolDrawings);
  const toolDraftRef = useRef<LngLat[]>([]);
  const crossSectionStartRef = useRef<LngLat | null>(null);
  const onCrossSectionCompleteRef = useRef(onCrossSectionComplete);
  const onCrossSectionPreviewRef = useRef(onCrossSectionPreview);
  const onCrossSectionDragRef = useRef(onCrossSectionDrag);
  const onPaneActivateRef = useRef(onPaneActivate);
  const crossSectionCursorRef = useRef<LngLat | null>(null);
  const crossSectionDragRef = useRef<'a' | 'b' | null>(null);
  const crossSectionLineRef = useRef<{ a: [number, number]; b: [number, number] } | null>(null);
  const toolModeRef = useRef<MapToolMode>(toolMode);
  const toolRevRef = useRef<number>(toolRevision);
  const onToolMeasurementsChangeRef = useRef(onToolMeasurementsChange);
  const onToolDrawingsChangeRef = useRef(onToolDrawingsChange);
  const onToolModeChangeRef = useRef(onToolModeChange);
  const onSoundingPointRef = useRef(onSoundingPoint);
  const onOpen3DRef = useRef(onOpen3D);
  const onWeatherInspectRef = useRef(onWeatherInspect);
  const onSelectMcdRef = useRef(onSelectMcd);

  // Phase 42M-A — boundary preferences ref, kept in sync with props so the
  // map can re-apply styling on style reloads (basemap switches) without
  // requiring a React re-render of the whole component.
  const defaultBoundaryPrefs = {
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
  };
  const boundaryPrefsRef = useRef(boundaryPrefs ?? defaultBoundaryPrefs);
  useEffect(() => {
    boundaryPrefsRef.current = boundaryPrefs ?? defaultBoundaryPrefs;
  }, [boundaryPrefs]);
  const setToolDrawings = useCallback((updater: MapToolDrawing[] | ((prev: MapToolDrawing[]) => MapToolDrawing[])) => {
    const next = typeof updater === 'function' ? updater(toolDrawingsRef.current) : updater;
    toolDrawingsRef.current = next;
    if (controlledToolDrawings === undefined) setLocalToolDrawings(next);
    onToolDrawingsChangeRef.current?.(next);
  }, [controlledToolDrawings]);
  const lastFrameRef = useRef<{ time: string; product: string; site: string; tilt: string }>({ time: '', product: '', site: '', tilt: '' });
  const isRadarMode = mode === 'Radar' || mode === '3D Radar';
  const radarVisualsEnabled = isRadarMode; // beam/sweep/towers/pills/range rings/scan-ingest visuals
  const normalizedProduct = String(product || '').trim().toLowerCase();
  const rotationIsBaseProduct = normalizedProduct === 'rotation_tracks' || normalizedProduct === 'trk';
  // The overlay is live MRMS raster imagery, not SCIT track objects. When the
  // rotation raster is already the base product, do not draw it twice.
  const rotationOverlayEnabled = radarVisualsEnabled && showStormTracks && !rotationIsBaseProduct;
  const fastScanEnabled = radarVisualsEnabled && (fastScanProp ?? showFastScan);
  // The beam is not decoration: it only exists during a verified scan reveal.
  const sweepEnabled = radarVisualsEnabled && scanIngesting;
  const flashEnabled = radarVisualsEnabled && (flashReflectivityProp ?? showFlashReflectivity);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const sweepCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const sweepAngleRef = useRef<number>(0);
  const paintInBoostRef = useRef<number>(0);
  const prevTileUrlRef = useRef<string>('');
  const lastRadarFetchRef = useRef<{ key: string; at: number } | null>(null);
  const lastScanKeyRef = useRef<string>('');
  const lastScanContextRef = useRef<string>('');
  const pendingScanKeyRef = useRef<string>('');
  const satelliteSourceConfigRef = useRef<string>('');
  const revealFrameRef = useRef<number | null>(null);
  const revealLastFadeRef = useRef<number | null>(null);
  const [mapReady, setMapReady] = useState(false);
  const [tileError, setTileError] = useState<string | null>(null);
  const [outlookStatus, setOutlookStatus] = useState<{ state: 'idle' | 'loading' | 'available' | 'unavailable'; message: string | null }>({ state: 'idle', message: null });
  const [liveOnly, setLiveOnly] = useState(false);
  const [hurricaneStatus, setHurricaneStatus] = useState<{ state: 'idle' | 'loading' | 'ready' | 'unavailable'; count: number; message?: string }>({ state: 'idle', count: 0 });
  const hurricaneHandlersBoundRef = useRef(false);
  const [glmStatus, setGlmStatus] = useState<{ state: 'idle'|'loading'|'ready'|'unavailable'; count: number; message?: string; densityCells?: number }>({ state: 'idle', count: 0 });
  const [modelStatus, setModelStatus] = useState<{ state: 'idle'|'ready'|'unavailable'; message?: string; source?: string; runTime?: string; forecastHour?: number | string; updateFrequency?: string; availability?: string }>({ state: 'idle' });
  const [tileErrorDismissed, setTileErrorDismissed] = useState(false);
  // Phase 26B: the unavailable-lightning chip is dismissible so a known
  // environment limitation does not sit over the map all session.
  const [glmStatusDismissed, setGlmStatusDismissed] = useState(false);
  useEffect(() => { if (glmStatus.state === 'ready') setGlmStatusDismissed(false); }, [glmStatus.state]);
  const [liveOnlyDismissed, setLiveOnlyDismissed] = useState(false);
  const [flashDismissed, setFlashDismissed] = useState(false);
  // Phase 37E P0 — IEM → Level II fallback.
  const [level2FallbackActive, setLevel2FallbackActive] = useState(false);
  const level2TileUrlRef = useRef<string>('');
  const iemTileUrlRef = useRef<string>('');
  const level2FallbackAttemptedRef = useRef(false);
  function buildLevel2TileUrl(product: string, tilt: string): string | null {
    const moment = level2MomentForProduct(product);
    if (!moment) return null;
    return `/api/radar/level2-tile?product=${encodeURIComponent(moment)}&tilt=${encodeURIComponent(tilt)}&z={z}&x={x}&y={y}`;
  }
  // Phase 30B/31: Level II feed health visible on the main map (not buried in
  // the workspace drawer) so operators can see at a glance whether radar is
  // healthy, degraded, or failing.
  const [feedHealth, setFeedHealth] = useState<{
    successRate: number | null;
    successes: number;
    failures: number;
    retries: number;
    timeouts: number;
    avgLatencyMs: number | null;
    negativeCacheHits: number;
    sites: Array<{ id: string; lastError: string | null; lastFailureAt: string | null; avgLatencyMs: number | null }>;
  } | null>(null);
  const feedHealthRef = useRef<ReturnType<typeof setInterval> | null>(null);
  useEffect(() => {
    const load = async () => {
      try {
        const res = await fetch('/api/radar/level2/metrics', { cache: 'no-store', signal: AbortSignal.timeout(10_000) });
        if (!res.ok) return;
        const data = await res.json();
        setFeedHealth(data as any);
      } catch { /* silent — chart stays, no false alarm */ }
    };
    load();
    feedHealthRef.current = setInterval(load, 20_000);
    return () => { if (feedHealthRef.current) clearInterval(feedHealthRef.current); };
  }, []);
  /**
   * Phase 31A XSEC overlay with drag-to-place support.
   *
   * Renders either the two-click drawing line (startRef/cursorRef) or the
   * controlled line (crossSectionLineRef). While an endpoint is being dragged,
   * the overlay updates live and onCrossSectionDrag fires for real-time re-fetch.
   * Nothing is synthesized: every point comes from operator input or the live
   * Level II volume.
   */
  const updateCrossSectionOverlay = useCallback((map: MapLibreMap) => {
    const controlled = crossSectionLineRef.current;
    const dragging = crossSectionDragRef.current;
    const a = controlled?.a ?? crossSectionStartRef.current;
    const b = controlled?.b ?? crossSectionCursorRef.current;
    const points: Array<{ id: string; label: string; position: [number, number]; dragged?: boolean }> = [];
    if (a) points.push({ id: 'a', label: 'A', position: [a[0], a[1]], dragged: dragging === 'a' });
    if (a && b) points.push({ id: 'b', label: 'B', position: [b[0], b[1]], dragged: dragging === 'b' });
    const line = a && b
      ? { type: 'FeatureCollection' as const, features: [{ type: 'Feature' as const, properties: {}, geometry: { type: 'LineString' as const, coordinates: [[a[0], a[1]], [b[0], b[1]]] } }] }
      : { type: 'FeatureCollection' as const, features: [] };

    const existingLine = map.getSource(XSEC_LINE_SOURCE_ID) as any;
    if (existingLine?.setData) existingLine.setData(line);
    else if (!existingLine) map.addSource(XSEC_LINE_SOURCE_ID, { type: 'geojson', data: line });

    const markers = { type: 'FeatureCollection' as const, features: points.map((p) => ({ type: 'Feature' as const, properties: { label: p.label, dragged: p.dragged }, geometry: { type: 'Point' as const, coordinates: p.position } })) };
    const existingMarkers = map.getSource(XSEC_MARKER_SOURCE_ID) as any;
    if (existingMarkers?.setData) existingMarkers.setData(markers);
    else if (!existingMarkers) map.addSource(XSEC_MARKER_SOURCE_ID, { type: 'geojson', data: markers });

    if (!map.getLayer(XSEC_LINE_LAYER_ID)) {
      map.addLayer({
        id: XSEC_LINE_LAYER_ID,
        type: 'line',
        source: XSEC_LINE_SOURCE_ID,
        paint: { 'line-color': '#38bdf8', 'line-width': 2.4, 'line-dasharray': [5, 3] },
      });
    }
    if (!map.getLayer(XSEC_MARKER_LAYER_ID)) {
      map.addLayer({
        id: XSEC_MARKER_LAYER_ID,
        type: 'circle',
        source: XSEC_MARKER_SOURCE_ID,
        paint: {
          'circle-radius': ['case', ['boolean', ['get', 'dragged'], false], 10, 7],
          'circle-color': ['case', ['boolean', ['get', 'dragged'], false], '#f59e0b', '#0ea5e9'],
          'circle-stroke-color': '#f8fafc',
          'circle-stroke-width': 2,
        },
      });
    }
    if (!map.getLayer(XSEC_LABEL_LAYER_ID)) {
      map.addLayer({
        id: XSEC_LABEL_LAYER_ID,
        type: 'symbol',
        source: XSEC_MARKER_SOURCE_ID,
        layout: {
          'text-field': ['get', 'label'],
          'text-font': ['Noto Sans Bold'],
          'text-size': 13,
          'text-offset': [0, -1.5],
          'text-anchor': 'bottom',
          'text-allow-overlap': true,
        },
        paint: { 'text-color': '#f8fafc', 'text-halo-color': '#020617', 'text-halo-width': 1.8 },
      });
    }
  }, []);

  const removeCrossSectionOverlay = useCallback((map: MapLibreMap) => {
    [XSEC_LABEL_LAYER_ID, XSEC_MARKER_LAYER_ID, XSEC_LINE_LAYER_ID].forEach((id) => { if (map.getLayer(id)) map.removeLayer(id); });
    [XSEC_MARKER_SOURCE_ID, XSEC_LINE_SOURCE_ID].forEach((id) => { if (map.getSource(id)) map.removeSource(id); });
  }, []);

  useEffect(() => { if (liveOnly) setLiveOnlyDismissed(false); }, [liveOnly]);
  useEffect(() => { if (flashEnabled) setFlashDismissed(false); }, [flashEnabled]);
  useEffect(() => { toolModeRef.current = toolMode; }, [toolMode]);
  useEffect(() => { onToolMeasurementsChangeRef.current = onToolMeasurementsChange; }, [onToolMeasurementsChange]);
  useEffect(() => { onToolDrawingsChangeRef.current = onToolDrawingsChange; }, [onToolDrawingsChange]);
  useEffect(() => { onToolModeChangeRef.current = onToolModeChange; }, [onToolModeChange]);
  useEffect(() => { onSoundingPointRef.current = onSoundingPoint; }, [onSoundingPoint]);
  useEffect(() => { onOpen3DRef.current = onOpen3D; }, [onOpen3D]);
  useEffect(() => { onWeatherInspectRef.current = onWeatherInspect; }, [onWeatherInspect]);
  useEffect(() => { onSelectMcdRef.current = onSelectMcd; }, [onSelectMcd]);
  useEffect(() => { toolDrawingsRef.current = toolDrawings; }, [toolDrawings]);
  useEffect(() => {
    // External revision bump signals clear/undo from UI.
    if (toolRevRef.current === toolRevision) return;
    toolRevRef.current = toolRevision;
    toolDraftRef.current = [];
    setToolMeasurements([]);
    setToolDrawings([]);
  }, [toolRevision]);
  useEffect(() => { onToolMeasurementsChangeRef.current?.(toolMeasurements); }, [toolMeasurements]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    try {
      const current = map.getProjection?.();
      if (current?.type !== projectionMode) {
        (map as any).setProjection({ type: projectionMode });
      }
    } catch {
      // Initial style already declares the projection; this is only a runtime fallback.
    }
  }, [mapReady, projectionMode]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    try { map.setPitch(Math.max(0, Math.min(75, Number(mapPitch) || 0))); } catch {}
  }, [mapReady, mapPitch]);

  const removeSweepOverlay = useCallback((map: MapLibreMap) => {
    if (map.getLayer(SWEEP_FILL_ID)) map.removeLayer(SWEEP_FILL_ID);
    if (map.getLayer(SWEEP_LINE_ID)) map.removeLayer(SWEEP_LINE_ID);
    if (map.getSource(SWEEP_SOURCE_ID)) map.removeSource(SWEEP_SOURCE_ID);
  }, []);

  const stopReveal = useCallback((map?: MapLibreMap | null) => {
    if (revealFrameRef.current !== null) cancelAnimationFrame(revealFrameRef.current);
    revealFrameRef.current = null;
    setScanIngesting(false);
    sweepAngleRef.current = 0;
    const target = map || mapRef.current;
    if (!target) return;
    if (target.getLayer(RADAR_PREVIOUS_LAYER_ID)) target.removeLayer(RADAR_PREVIOUS_LAYER_ID);
    if (target.getSource(RADAR_PREVIOUS_SOURCE_ID)) target.removeSource(RADAR_PREVIOUS_SOURCE_ID);
    const fade = revealLastFadeRef.current;
    if (fade !== null && target.getLayer(RADAR_LAYER_ID)) {
      try {
        // Phase 21B: the reveal may complete early on tile arrival, so the new
        // scan must be restored to full opacity rather than left at the sweep's
        // partial value.
        target.setPaintProperty(RADAR_LAYER_ID, 'raster-opacity', revealFloorOpacityRef.current ?? radarOpacity);
        target.setPaintProperty(RADAR_LAYER_ID, 'raster-fade-duration', fade);
      } catch {}
    }
    revealLastFadeRef.current = null;
  }, []);

  useEffect(() => {
    if (!fastScanEnabled && mapRef.current) stopReveal(mapRef.current);
  }, [fastScanEnabled, stopReveal]);

  useEffect(() => () => {
    if (mapRef.current) stopReveal(mapRef.current);
  }, [product, tilt, radarSite, mode, stopReveal]);

  // Tile errors are tracked per raster source. A healthy basemap or a previously
  // loaded product must never suppress a real failure of the active source.
  const activeRasterSourceIdRef = useRef<string>(RADAR_SOURCE_ID);
  /** Phase 22: the template the active source is actually drawing. */
  const activeTileTemplateRef = useRef<string>('');
  /** Phase 22: context used to explain a failed radar tile honestly. */
  const radarErrorContextRef = useRef<{ site: string; product: string; tilt: string }>({ site: '', product: '', tilt: '' });
  const satOverlayConfigRef = useRef('');
  const rasterTileErrorsRef = useRef<Set<string>>(new Set());
  const tileErrorTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const spotterHandlersBoundRef = useRef(false);
  const reportHandlersBoundRef = useRef(false);
  const showSpottersRef = useRef(showSpotters);
  const showSpotterReportsRef = useRef(showSpotterReports);
  const spotterHistoryRef = useRef<Map<string, SpotterObservation[]>>(new Map());
  const [spotterStatus, setSpotterStatus] = useState<{
    state: 'idle' | 'loading' | 'ready' | 'unavailable';
    positions: number;
    reports: number;
    message?: string;
  }>({ state: 'idle', positions: 0, reports: 0 });
  const warningHandlersBoundRef = useRef(false);
  const mcdHandlersBoundRef = useRef(false);
  const rotationMarkerHandlersBoundRef = useRef(false);
  const outlookHandlersBoundRef = useRef(false);
  const showMCDRef = useRef(showMCD);
  const stationCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const stationPlotsRef = useRef<StationPlot[]>([]);
  const stationPositionedRef = useRef<PositionedStationPlot[]>([]);
  const stationVisibleRef = useRef(false);
  const stationFrameRef = useRef<number | null>(null);
  // Declustering depends only on the station array identity and zoom. Panning
  // fires move events continuously at a fixed zoom, so cache the clustered set
  // instead of recomputing it for every frame in every pane.
  // Phase 18D: last camera state used for the station pixel-shift path.
  const stationCameraCacheRef = useRef<{ plotsSignature: string; zoom: number; bearing: number; pitch: number; originX: number; originY: number } | null>(null);
  const declusterCacheRef = useRef<{ plots: StationPlot[]; zoom: number; result: ReturnType<typeof declusterStationPlots> } | null>(null);
  const onCameraChangeRef = useRef(onCameraChange);
  const showHurricanesRef = useRef(showHurricanes);
  const showWarningsRef = useRef(showWarnings);
  const showWatchesRef = useRef(showWatches);
  const alertFeaturesRef = useRef<any>(alertFeatures);
  const rotationAnalysisRef = useRef<any>(rotationAnalysis);
  const onSelectWarningRef = useRef(onSelectWarningFromMap);
  const onMapContextClickRef = useRef(onMapContextClick);
  const onCursorMoveRef = useRef(onCursorMove);
  const onAutoRadarSelectionRef = useRef(onAutoRadarSelection);
  const smoothingRef = useRef(smoothing);
  const radarFadeRef = useRef(radarFade);
  const clutterFloorRef = useRef(clutterFloorDbz);
  const radarOpacityRef = useRef(radarOpacity);
  // The coordinate readout lives in the page component. Throttle it so a mouse
  // sweep does not re-render the entire workstation on every pointer event.
  const cursorThrottleRef = useRef(0);
  const alertOutlineThicknessRef = useRef(alertOutlineThickness);
  const towerPillMarkersRef = useRef<maplibregl.Marker[]>([]);
  const showRadarPillsRef = useRef(showRadarPills);
  const selectedRadarSiteRef = useRef(radarSite);
  const onSelectSiteRef = useRef(onSelectSite);
  const onWarmSiteRef = useRef(onWarmSite);
  const [mcdStatus, setMcdStatus] = useState<{
    state: 'idle' | 'loading' | 'ready' | 'unavailable';
    count: number;
    message?: string;
  }>({ state: 'idle', count: 0 });

  const site =
    RADAR_SITES.find((s) => s.id === radarSite || s.radarId === radarSite) ||
    RADAR_SITES[0];

  // Imperative GeoJSON updates keep the reveal animation off React's render
  // path. Previously every requestAnimationFrame tick set React state, which
  // re-rendered the entire workstation six times per second.
  const renderSweep = useCallback((map: MapLibreMap, angle: number) => {
    const geojson = makeSweepGeoJSON(site.lat, site.lon, angle);
    const existing = map.getSource(SWEEP_SOURCE_ID) as maplibregl.GeoJSONSource | undefined;
    if (existing) {
      existing.setData(geojson as any);
      return;
    }
    map.addSource(SWEEP_SOURCE_ID, { type: 'geojson', data: geojson as any });
    map.addLayer({
      id: SWEEP_FILL_ID,
      type: 'fill',
      source: SWEEP_SOURCE_ID,
      filter: ['==', '$type', 'Polygon'],
      paint: { 'fill-color': '#22c55e', 'fill-opacity': 0.22 },
    });
    map.addLayer({
      id: SWEEP_LINE_ID,
      type: 'line',
      source: SWEEP_SOURCE_ID,
      filter: ['==', '$type', 'LineString'],
      paint: { 'line-color': '#4ade80', 'line-width': 2.5, 'line-opacity': 1 },
    });
  }, [site.lat, site.lon]);

  const startReveal = useCallback((map: MapLibreMap, previousTileUrl: string) => {
    stopReveal(map);
    revealArrivedRef.current = false;
    revealMapRef.current = map;
    if (!previousTileUrl || !map.getLayer(RADAR_LAYER_ID)) return false;
    const renderConfig = getRadarRasterRenderConfig({ mode, product, smoothing: smoothingRef.current, radarFade: radarFadeRef.current });
    if (map.getLayer(RADAR_PREVIOUS_LAYER_ID)) map.removeLayer(RADAR_PREVIOUS_LAYER_ID);
    if (map.getSource(RADAR_PREVIOUS_SOURCE_ID)) map.removeSource(RADAR_PREVIOUS_SOURCE_ID);
    map.addSource(RADAR_PREVIOUS_SOURCE_ID, {
      type: 'raster',
      tiles: [previousTileUrl],
      tileSize: renderConfig.tileSize,
      scheme: 'xyz',
      ...(typeof renderConfig.maxzoom === 'number' ? { maxzoom: renderConfig.maxzoom } : {}),
    } as any);
    map.addLayer({
      id: RADAR_PREVIOUS_LAYER_ID,
      type: 'raster',
      source: RADAR_PREVIOUS_SOURCE_ID,
      paint: {
        'raster-opacity': radarOpacity,
        'raster-fade-duration': 0,
        'raster-resampling': renderConfig.rasterResampling,
      },
    }, map.getLayer(WARNINGS_FILL_ID) ? WARNINGS_FILL_ID : undefined);

    revealLastFadeRef.current = renderConfig.rasterFadeDuration;
    revealFloorOpacityRef.current = radarOpacity;
    map.setPaintProperty(RADAR_LAYER_ID, 'raster-fade-duration', 0);
    // Phase 18D: the reveal must never take the radar fully off the screen.
    // It starts at REVEAL_FLOOR_OPACITY so the previous scan stays visible at
    // all times; the outgoing scan fades out underneath it.
    map.setPaintProperty(RADAR_LAYER_ID, 'raster-opacity', radarOpacity * REVEAL_FLOOR_OPACITY);
    setScanIngestDismissed(false);
    setScanIngesting(true);

    const startedAt = performance.now();
    const tick = (now: number) => {
      const progress = Math.min(1, (now - startedAt) / FASTSCAN_REVEAL_MS);
      sweepAngleRef.current = progress * 360;
      renderSweep(map, sweepAngleRef.current);
      if (map.getLayer(RADAR_LAYER_ID)) {
        const floor = radarOpacity * REVEAL_FLOOR_OPACITY;
        map.setPaintProperty(RADAR_LAYER_ID, 'raster-opacity', Math.min(radarOpacity, floor + (radarOpacity - floor) * progress));
        if (map.getLayer(RADAR_PREVIOUS_LAYER_ID)) {
          map.setPaintProperty(RADAR_PREVIOUS_LAYER_ID, 'raster-opacity', radarOpacity * (1 - progress));
        }
      }
      if (progress < 1 && !revealArrivedRef.current) {
        revealFrameRef.current = requestAnimationFrame(tick);
      } else {
        revealFrameRef.current = null;
        stopReveal(map);
      }
    };
    revealFrameRef.current = requestAnimationFrame(tick);
    return true;
  }, [mode, product, radarOpacity, stopReveal, renderSweep]);

  useEffect(() => {
    if (!containerRef.current) return;

    if (mapRef.current) {
      mapRef.current.remove();
      mapRef.current = null;
    }
    if (process.env.NODE_ENV === 'development') {
      (window as any).__mesoMap = null;
    }

    const map = new maplibregl.Map({
      container: containerRef.current,
      style: buildBasemapStyle(basemap, projectionMode),
      center: [-98.5795, 39.8283],
      zoom: 4.4,
      attributionControl: { compact: true },
    });

    mapRef.current = map;
    // Development-only map handle for Playwright interaction tests.
    if (process.env.NODE_ENV === 'development') (window as any).__mesoMap = map;
    spotterHandlersBoundRef.current = false;
    reportHandlersBoundRef.current = false;
    warningHandlersBoundRef.current = false;
    setMapReady(false);

    const scheduleRasterTileError = (sourceId: string, status: number | string) => {
      rasterTileErrorsRef.current.add(sourceId);
      if (sourceId !== activeRasterSourceIdRef.current) return;
      if (tileErrorTimerRef.current) clearTimeout(tileErrorTimerRef.current);
      tileErrorTimerRef.current = setTimeout(async () => {
        tileErrorTimerRef.current = null;
        if (!rasterTileErrorsRef.current.has(activeRasterSourceIdRef.current)) return;
        const context = radarErrorContextRef.current;
        // Show an honest status-based sentence immediately…
        setTileError(describeRadarFailure(status, context));
        if (sourceId !== RADAR_SOURCE_ID || !context.site) return;
        // Phase 37E: when IEM tiles fail and Level II fallback is available,
        // switch automatically so the operator still sees radar imagery.
        if (!level2FallbackAttemptedRef.current && level2TileUrlRef.current && iemTileUrlRef.current.includes('mesonet.agron.iastate.edu')) {
          level2FallbackAttemptedRef.current = true;
          setLevel2FallbackActive(true);
          // After switching, the sourcedata handler will clear the error
          // once a Level II tile loads. Do not show a permanent error.
          setTileError(null);
          return;
        }
        // …then refine it with the route's measured reason and action. The
        // volume/negative caches make this probe cheap even during an outage.
        try {
          const query = new URLSearchParams({ site: context.site, product: context.product, tilt: context.tilt });
          const response = await fetch(`/api/radar/availability?${query.toString()}`, { cache: 'no-store' });
          const info = await response.json();
          if (info && info.available === false && info.reason) {
            if (!rasterTileErrorsRef.current.has(activeRasterSourceIdRef.current)) return;
            setTileError(`${info.reason}${info.action ? ` ${info.action}` : ''}`);
          }
        } catch {
          // Keep the status-based sentence when the probe cannot answer.
        }
      }, 1200);
    };

    map.on('error', (e: any) => {
      const sourceId = e?.sourceId;
      if (!sourceId || !RASTER_SOURCE_IDS.includes(sourceId)) return;
      const rawStatus = e?.error?.status ?? e?.status;
      const status = Number(rawStatus);
      if (Number.isFinite(status) && status >= 400) {
        scheduleRasterTileError(sourceId, status);
        return;
      }
      // Network-level tile failures carry no status; still report them.
      if (rawStatus == null) scheduleRasterTileError(sourceId, 'network');
    });

    map.on('sourcedata', (e: any) => {
      const sourceId = e?.sourceId;
      if (!sourceId || !RASTER_SOURCE_IDS.includes(sourceId)) return;
      if (e?.tile?.state === 'errored') {
        scheduleRasterTileError(sourceId, e?.error?.status || e?.status || 'load error');
        return;
      }
      // Only a successfully loaded tile from the active source clears the banner.
      if (e?.tile?.state !== 'loaded') return;
      // Phase 22: ignore a late `loaded` from the source we just replaced. The
      // active source must be drawing the current template before its tiles are
      // allowed to clear the ingest chip or complete a reveal.
      const activeSource = map.getSource(sourceId) as any;
      const drawingTemplate = activeSource?.tiles?.[0];
      if (activeTileTemplateRef.current && drawingTemplate && drawingTemplate !== activeTileTemplateRef.current) return;
      if (sourceId !== activeRasterSourceIdRef.current) return;
      setRadarIngestLoading(false);
      drawnSitesRef.current.add(selectedRadarSiteRef.current);
      // Phase 21B: a tile of the new scan is on screen, so the reveal has
      // something to reveal. Complete it now instead of on a timer.
      if (revealFrameRef.current !== null) revealArrivedRef.current = true;
      rasterTileErrorsRef.current.delete(sourceId);
      if (sourceId !== activeRasterSourceIdRef.current) return;
      if (tileErrorTimerRef.current) {
        clearTimeout(tileErrorTimerRef.current);
        tileErrorTimerRef.current = null;
      }
      setTileError(null);
    });

    setTimeout(() => map.resize(), 100);
    setTimeout(() => map.resize(), 300);

    map.on('moveend', () => {
      const center = map.getCenter();
      onCameraChangeRef.current?.({ lat: center.lat, lon: center.lng, zoom: map.getZoom() });
      // Phase 18A: optional auto radar selection follows the viewport center.
      onAutoRadarSelectionRef.current?.(center.lat, center.lng);
      // Phase 31 national presence: tower sites always visible at every zoom,
      // sampled by grid below zoom 5. Never remove entire categories.
      const z = map.getZoom();
      if (showRadarPillsRef.current) renderTowerPills(map);
      // Fade pills in from zoom 3.5 to full at zoom 7.
      const op = String(Math.min(1, Math.max(0.4, z - 3.5)));
      document.querySelectorAll('.ww-radar-pill').forEach((el) => { (el as HTMLElement).style.opacity = op; });
    });

    // Phase 25A performance: start the first radar fetch as soon as the
    // style is ready instead of waiting for full map 'load', which also
    // waits for basemap tiles/glyphs (measured ~11 s to first SR tile).
    // Guarded so the initial frames fetch happens exactly once per map;
    // 'load' below remains the fallback if style.load is missed.
    let radarStarted = false;
    const startRadarOnce = () => {
      if (radarStarted) return;
      radarStarted = true;
      updateRadar(map);
    };
    map.on('style.load', startRadarOnce);

    map.on('load', () => {
      setMapReady(true);
      map.resize();
      updateWarnings(map);
      if (showMCDRef.current) updateMCD(map);
      startRadarOnce();
      if (radarVisualsEnabled && showRangeRings) updateRangeRings(map, site.lat, site.lon);
      if (showRadarPillsRef.current && radarVisualsEnabled) renderTowerPills(map);
      if (showSpottersRef.current || showSpotterReportsRef.current) updateSpotters(map);
      // Phase 42M-A — apply boundary preferences after style load so
      // operator customizations are visible immediately.
      if (boundaryPrefsRef.current) {
        applyBoundaryPreferences(map, boundaryPrefsRef.current as NonNullable<RadarMapProps['boundaryPrefs']>);
      }    });

    return () => {
      if (tileErrorTimerRef.current) {
        clearTimeout(tileErrorTimerRef.current);
        tileErrorTimerRef.current = null;
      }
      rasterTileErrorsRef.current.clear();
      activeRasterSourceIdRef.current = RADAR_SOURCE_ID;
      setMapReady(false);
      clearTowerPills();
      map.remove();
      mapRef.current = null;
      if (process.env.NODE_ENV === 'development') {
        (window as any).__mesoMap = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [basemap]);

  // Phase 42M-A — re-apply boundary preferences when they change (without
  // requiring a basemap/style reload). Guarded so we only apply when the
  // map is actually loaded.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady || !boundaryPrefsRef.current) return;
    applyBoundaryPreferences(map, boundaryPrefsRef.current as NonNullable<RadarMapProps['boundaryPrefs']>);
  }, [mapReady, boundaryPrefsRef.current]);

  const updateWarnings = useCallback((map: MapLibreMap, geojson?: any) => {
    const sourceData = geojson ?? alertFeaturesRef.current ?? { type: 'FeatureCollection', features: [] };
    const allFeatures = Array.isArray(sourceData?.features) ? sourceData.features : [];
    // Warning and watch toggles are independent. Other alert categories stay
    // visible regardless of either toggle.
    const features = allFeatures.filter((feature: any) => {
      const category = String(feature?.properties?.category || '').toLowerCase();
      if (category === 'warning') return showWarningsRef.current;
      if (category === 'watch') return showWatchesRef.current;
      return true;
    });
    const validGeoJSON = { type: 'FeatureCollection', features };

    const source = map.getSource(WARNINGS_SOURCE_ID) as maplibregl.GeoJSONSource | undefined;
    if (source) {
      source.setData(validGeoJSON as any);
      return;
    }

    map.addSource(WARNINGS_SOURCE_ID, { type: 'geojson', data: validGeoJSON as any });

    const beforeId =
      map.getLayer(MCD_FILL_ID) ? MCD_FILL_ID :
      map.getLayer(SPOTTER_HALO_LAYER_ID) ? SPOTTER_HALO_LAYER_ID :
      undefined;

    // Category-aware styling: colors come from normalized alert properties.
    // Watches/advisories/statements render with dashed outlines so they are
    // visually distinct from solid warning polygons at a glance.
    map.addLayer(
      {
        id: WARNINGS_FILL_ID,
        type: 'fill',
        source: WARNINGS_SOURCE_ID,
        paint: {
          'fill-color': ['coalesce', ['get', 'color'], '#3b82f6'],
          'fill-opacity': [
            'match',
            ['get', 'category'],
            'warning', 0.18,
            'watch', 0.1,
            'advisory', 0.08,
            'statement', 0.06,
            0.08,
          ],
        },
      },
      beforeId
    );

    map.addLayer(
      {
        id: WARNINGS_LINE_OUTER_ID,
        type: 'line',
        source: WARNINGS_SOURCE_ID,
        paint: {
          'line-color': ['coalesce', ['get', 'color'], '#1d4ed8'],
          'line-width': [
            '*',
            alertOutlineThicknessRef.current,
            [
              'match',
              ['get', 'category'],
              'warning', 1.75,
              'watch', 1.4,
              'advisory', 1.1,
              1,
            ],
          ],
          'line-dasharray': [
            'match',
            ['get', 'category'],
            'warning', ['literal', [1, 0]],
            'watch', ['literal', [2, 1.5]],
            'advisory', ['literal', [4, 2]],
            'statement', ['literal', [1.5, 1.5]],
            ['literal', [3, 2]],
          ],
        },
      },
      beforeId
    );

    map.addLayer(
      {
        id: WARNINGS_LINE_INNER_ID,
        type: 'line',
        source: WARNINGS_SOURCE_ID,
        paint: {
          'line-color': ['coalesce', ['get', 'lineColor'], '#60a5fa'],
          'line-width': [
            '*',
            Math.max(0.5, alertOutlineThicknessRef.current * 0.5),
            [
              'match',
              ['get', 'category'],
              'warning', 1.8,
              'watch', 1.2,
              'advisory', 1,
              0.8,
            ],
          ],
          'line-opacity': 0.9,
        },
      },
      beforeId
    );

    if (!warningHandlersBoundRef.current) {
      warningHandlersBoundRef.current = true;
      map.on('click', [WARNINGS_FILL_ID, WARNINGS_LINE_OUTER_ID, WARNINGS_LINE_INNER_ID], (e) => {
        const props = e.features?.[0]?.properties;
        if (!props) return;
        // One compact AlertDetailsPanel owns the workflow; do not open a second
        // raw MapLibre popup for the same warning click. The polygon outline is
        // clickable too, so an operator does not have to hit the exact fill.
        if (onSelectWarningRef.current) onSelectWarningRef.current(props, e.lngLat?.lat, e.lngLat?.lng);
      });
      map.on('mouseenter', WARNINGS_FILL_ID, () => {
        map.getCanvas().style.cursor = 'pointer';
      });
      map.on('mouseleave', WARNINGS_FILL_ID, () => {
        map.getCanvas().style.cursor = '';
      });
    }
  }, []);

  const removeMCDLayers = useCallback((map: MapLibreMap) => {
    [MCD_LABEL_ID, MCD_LINE_ID, MCD_FILL_ID].forEach((layerId) => {
      if (map.getLayer(layerId)) map.removeLayer(layerId);
    });
    if (map.getSource(MCD_SOURCE_ID)) map.removeSource(MCD_SOURCE_ID);
    mcdHandlersBoundRef.current = false;
  }, []);

  const removeOutlookLayers = useCallback((map: MapLibreMap) => {
    [OUTLOOK_LABEL_ID, OUTLOOK_LINE_ID, OUTLOOK_FILL_ID].forEach((layerId) => {
      if (map.getLayer(layerId)) map.removeLayer(layerId);
    });
    if (map.getSource(OUTLOOK_SOURCE_ID)) map.removeSource(OUTLOOK_SOURCE_ID);
    outlookHandlersBoundRef.current = false;
  }, []);

  const updateOutlook = useCallback(async (map: MapLibreMap) => {
    if (mode !== 'Outlooks') {
      removeOutlookLayers(map);
      setOutlookStatus({ state: 'idle', message: null });
      return;
    }

    const product = getOutlookProduct(outlookProduct);
    const day = product.days.length ? normalizeOutlookDay(product.id, spcDay) : 1;
    setOutlookStatus({ state: 'loading', message: null });

    try {
      const endpoint = product.id === 'spc_convective' ? `${product.endpoint(day)}&hazard=${encodeURIComponent(spcHazard)}` : product.endpoint(day);
      const res = await fetch(endpoint, { cache: 'no-store' });
      const data = await res.json();
      const meta = data?._meta ?? {};

      if (meta.ok === false) {
        removeOutlookLayers(map);
        setOutlookStatus({ state: 'unavailable', message: meta.error || `DATA UNAVAILABLE - ${product.label} could not be loaded.` });
        return;
      }

      const rawFeatures = Array.isArray(data?.features) ? data.features : [];
      const features = rawFeatures
        .filter((feature: any) => feature?.geometry)
        .map((feature: any) => {
          const props = feature.properties || {};
          const colors = outlookFeatureColors(product.id, props);
          return {
            ...feature,
            properties: {
              ...props,
              label: outlookFeatureLabel(product.id, props),
              color: colors.fill,
              lineColor: colors.line,
              product: product.id,
              productLabel: product.label,
              agency: product.agency,
              day: product.days.length ? `Day ${day}` : 'Current',
            },
          };
        });

      const geojson = { type: 'FeatureCollection' as const, features };
      const existing = map.getSource(OUTLOOK_SOURCE_ID) as maplibregl.GeoJSONSource | undefined;
      if (existing) {
        existing.setData(geojson as any);
        if (map.getLayer(OUTLOOK_FILL_ID)) map.setPaintProperty(OUTLOOK_FILL_ID, 'fill-opacity', outlookOpacity);
      } else {
        map.addSource(OUTLOOK_SOURCE_ID, { type: 'geojson', data: geojson as any });

        const beforeId =
          map.getLayer(MCD_FILL_ID) ? MCD_FILL_ID :
          map.getLayer(SPOTTER_HALO_LAYER_ID) ? SPOTTER_HALO_LAYER_ID :
          undefined;

        map.addLayer({
          id: OUTLOOK_FILL_ID,
          type: 'fill',
          source: OUTLOOK_SOURCE_ID,
          paint: {
            'fill-color': ['coalesce', ['get', 'color'], '#f59e0b'],
            'fill-opacity': outlookOpacity,
          },
        }, beforeId);

        map.addLayer({
          id: OUTLOOK_LINE_ID,
          type: 'line',
          source: OUTLOOK_SOURCE_ID,
          paint: {
            'line-color': ['coalesce', ['get', 'lineColor'], '#b45309'],
            'line-width': 1.6,
            'line-opacity': 0.95,
          },
        }, beforeId);

        map.addLayer({
          id: OUTLOOK_LABEL_ID,
          type: 'symbol',
          source: OUTLOOK_SOURCE_ID,
          layout: {
            'text-field': ['coalesce', ['get', 'label'], ''],
            'text-size': 10,
            'text-font': ['Noto Sans Bold'],
            'text-allow-overlap': false,
          },
          paint: {
            'text-color': '#0f172a',
            'text-halo-color': '#ffffff',
            'text-halo-width': 1.4,
          },
        }, beforeId);
      }

      if (!outlookHandlersBoundRef.current) {
        outlookHandlersBoundRef.current = true;

        const openOutlookPopup = (e: any) => {
          const props = e.features?.[0]?.properties;
          if (!props) return;
          const source = String(props.agency || 'NOAA/NWS');
          const day = String(props.day || 'Current');

          new maplibregl.Popup({ closeButton: true, offset: 12, maxWidth: '300px', className: 'mv-outlook-popup' })
            .setLngLat(e.lngLat)
            .setHTML(
              `<div style="font-family:system-ui;padding:10px;background:#0f172a;color:#e2e8f0;border-radius:10px;max-width:280px;border:1px solid #475569;">
                <div style="font-size:13px;font-weight:800;line-height:1.3;">${escapeHtml(props.label || props.productLabel || 'Outlook')}</div>
                <div style="font-size:10px;color:#94a3b8;margin-top:4px;line-height:1.5;">
                  <div><strong>Product:</strong> ${escapeHtml(props.productLabel || product.label)}</div>
                  <div><strong>Period:</strong> ${escapeHtml(day)}</div>
                  <div><strong>Source:</strong> ${escapeHtml(source)}</div>
                </div>
                <div style="font-size:9px;color:#94a3b8;margin-top:6px;">Verified outlook product only. Not a warning.</div>
              </div>`
            )
            .addTo(map);
        };

        [OUTLOOK_FILL_ID, OUTLOOK_LINE_ID, OUTLOOK_LABEL_ID].forEach((layerId) => {
          map.on('click', layerId, openOutlookPopup);
          map.on('mouseenter', layerId, () => {
            map.getCanvas().style.cursor = 'pointer';
          });
          map.on('mouseleave', layerId, () => {
            map.getCanvas().style.cursor = '';
          });
        });
      }

      setOutlookStatus({
        state: 'available',
        message: features.length ? `${product.label}: ${features.length} area${features.length === 1 ? '' : 's'}` : `${product.label}: no active areas`,
      });
    } catch (err) {
      removeOutlookLayers(map);
      setOutlookStatus({ state: 'unavailable', message: `DATA UNAVAILABLE - ${String((err as Error)?.message || err)}` });
    }
  }, [mode, outlookProduct, spcDay, spcHazard, outlookOpacity, removeOutlookLayers]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    void updateOutlook(map);
  }, [mapReady, updateOutlook]);

  // Phase 42M-B: context-aware right-click context menu.
  // Hit-tests rendered features to determine what was right-clicked:
  // warning, camera, spotter, storm-report, or empty map.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    const handler = (e: any) => {
      e?.originalEvent?.preventDefault?.();
      const point = e.point;
      const lat = e.lngLat.lat;
      const lon = e.lngLat.lng;
      const screenX = e.point.x;
      const screenY = e.point.y;

      // Preserve the established hit priority, but retain every distinct hit
      // so the context menu can let an operator choose when layers overlap.
      const featureOptions: Array<{ featureType: 'warning' | 'camera' | 'spotter' | 'storm-report'; featureId: string | null; featureMeta: any }> = [];
      const seenFeatures = new Set<string>();
      const collectHits = (featureType: 'warning' | 'camera' | 'spotter' | 'storm-report', layerIds: string[]) => {
        const layers = layerIds.filter((id) => map.getLayer(id));
        if (!layers.length) return;
        for (const hit of map.queryRenderedFeatures(point, { layers })) {
          const props = hit.properties || {};
          const featureId = hit.id != null ? String(hit.id) : (props.id != null ? String(props.id) : null);
          const fallback = featureId ?? String(props.name || props.reportType || props.event || JSON.stringify(props));
          const key = `${featureType}:${fallback}`;
          if (seenFeatures.has(key)) continue;
          seenFeatures.add(key);
          featureOptions.push({ featureType, featureId, featureMeta: props });
        }
      };

      collectHits('warning', [WARNINGS_FILL_ID, WARNINGS_LINE_OUTER_ID, WARNINGS_LINE_INNER_ID]);
      collectHits('camera', ['mv-cameras-layer']);
      collectHits('spotter', [SPOTTER_POSITION_LAYER_ID, SPOTTER_HALO_LAYER_ID]);
      collectHits('storm-report', [REPORT_POINT_LAYER_ID, REPORT_ICON_LAYER_ID]);

      const primary = featureOptions[0];
      if (primary) {
        onMapContextClickRef.current?.(lat, lon, screenX, screenY, primary.featureType, primary.featureId, primary.featureMeta, featureOptions);
        return;
      }

      // Empty map — no feature hit
      onMapContextClickRef.current?.(lat, lon, screenX, screenY, 'empty', null, null, []);
    };
    map.on('contextmenu', handler);
    return () => { map.off('contextmenu', handler); };
  }, [mapReady]);

  // Phase 31 national presence: cameras always visible at national zoom,
  // never clustered into count bubbles. Density, icon size, and label
  // visibility reduce smoothly as zoom decreases — but the map never goes
  // empty.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    const SRC = 'mv-cameras-source';
    const LYR = 'mv-cameras-layer';
    const allFeatures = Array.isArray(cameraGeoJson?.features) ? cameraGeoJson.features : [];
    if (!cameraGeoJson || !allFeatures.length) {
      if (map.getLayer(LYR)) map.removeLayer(LYR);
      if (map.getSource(SRC)) map.removeSource(SRC);
      return;
    }
    let src = map.getSource(SRC) as maplibregl.GeoJSONSource | undefined;
    if (!src) {
      console.warn('[RadarMap] setData guard: source missing, creating', SRC, LYR);
      map.addSource(SRC, { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
      map.addLayer({
        id: LYR,
        type: 'circle',
        minzoom: 0,
        source: SRC,
        paint: {
          'circle-radius': ['interpolate', ['linear'], ['zoom'], 3.5, 3, 5.5, 4, 7, 5.5],
          'circle-color': ['case', ['==', ['get', 'stillAvailable'], true], '#38bdf8', '#f59e0b'],
          'circle-opacity': ['interpolate', ['linear'], ['zoom'], 3.5, 0.6, 5.5, 0.8, 7, 0.95],
          'circle-stroke-width': ['interpolate', ['linear'], ['zoom'], 3.5, 1, 7, 1.5],
          'circle-stroke-opacity': ['interpolate', ['linear'], ['zoom'], 3.5, 0.7, 7, 0.95],
          'circle-stroke-color': '#ffffff',
        },
      });
      src = map.getSource(SRC) as maplibregl.GeoJSONSource;
    }
    if (!src) {
      console.error('[RadarMap] setData guard: failed to obtain source', SRC, LYR);
      return;
    }
    // Resample on every zoom change: national zoom shows a sparse grid of real
    // cameras (never zero), local zoom shows all. No count bubbles, no clusters.
    const refresh = () => {
      try {
        const z = map.getZoom();
        const sampled = sampleCameras(allFeatures, z);
        src.setData({ type: 'FeatureCollection', features: sampled } as any);
      } catch (err) {
        console.error('[RadarMap] setData failed for source', SRC, LYR, err);
      }
    };
    refresh();
    map.on('zoom', refresh);
    // Camera click -> open camera modal with image/video + attribution
    const onClick = (e: any) => {
      const f = e?.features?.[0];
      if (!f) return;
      const p = f.properties || {};
      setCameraModal({
        station: null,
        name: p.name || 'Camera',
        state: p.state || '',
        route: p.route || null,
        direction: p.direction || null,
        status: p.status || null,
        imageUrl: p.imageUrl || null,
        videoUrl: p.videoUrl || null,
        videoType: p.videoType || null,
        cameraType: p.cameraType || null,
        externalUrl: p.externalUrl || null,
        attribution: p.attribution || 'State DOT camera',
        stillAvailable: p.stillAvailable === true,
        lastUpdated: p.lastUpdated || null,
        mediaClass: p.mediaClass || null,
        faaCameraId: p.faaCameraId != null && Number.isFinite(Number(p.faaCameraId)) ? Number(p.faaCameraId) : null,
        panoramaUrl: p.panoramaUrl || null,
        msSiteId: p.msSiteId != null && Number.isFinite(Number(p.msSiteId)) ? Number(p.msSiteId) : null,
        latitude: Array.isArray(f.geometry?.coordinates) ? Number(f.geometry.coordinates[1]) : null,
        longitude: Array.isArray(f.geometry?.coordinates) ? Number(f.geometry.coordinates[0]) : null,
      });
    };
    map.on('click', LYR, onClick);
    return () => { map.off('zoom', refresh); map.off('click', onClick); };
  }, [mapReady, cameraGeoJson]);

  const updateMCD = useCallback(async (map: MapLibreMap) => {
    try {
      setMcdStatus((prev) => ({ ...prev, state: 'loading' }));

      const res = await fetch('/api/spc/mcd', { cache: 'no-store' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);

      const data = await res.json();
      const meta = data?.meta ?? {};

      if (meta.available === false) {
        removeMCDLayers(map);
        setMcdStatus({
          state: 'unavailable',
          count: 0,
          message: meta?.notes?.[0] || 'SPC mesoscale discussion service unavailable',
        });
        return;
      }

      const geojson = {
        type: 'FeatureCollection' as const,
        features: Array.isArray(data?.features) ? data.features : [],
      };

      const existing = map.getSource(MCD_SOURCE_ID) as maplibregl.GeoJSONSource | undefined;
      if (existing) {
        existing.setData(geojson as any);
      } else {
        map.addSource(MCD_SOURCE_ID, { type: 'geojson', data: geojson as any });

        const beforeId =
          map.getLayer(SPOTTER_HALO_LAYER_ID) ? SPOTTER_HALO_LAYER_ID :
          map.getLayer(SPOTTER_POSITION_LAYER_ID) ? SPOTTER_POSITION_LAYER_ID :
          undefined;

        map.addLayer({
          id: MCD_FILL_ID,
          type: 'fill',
          source: MCD_SOURCE_ID,
          paint: {
            'fill-color': '#a855f7',
            'fill-opacity': 0.10,
          },
        }, beforeId);

        map.addLayer({
          id: MCD_LINE_ID,
          type: 'line',
          source: MCD_SOURCE_ID,
          paint: {
            'line-color': '#9333ea',
            'line-width': 2.5,
            'line-opacity': 0.95,
          },
        }, beforeId);

        map.addLayer({
          id: MCD_LABEL_ID,
          type: 'symbol',
          source: MCD_SOURCE_ID,
          layout: {
            'text-field': ['coalesce', ['get', 'discussionNumber'], 'MD'],
            'text-size': 11,
            'text-font': ['Noto Sans Bold'],
            'text-allow-overlap': false,
          },
          paint: {
            'text-color': '#581c87',
            'text-halo-color': '#ffffff',
            'text-halo-width': 1.6,
          },
        }, beforeId);
      }

      if (!mcdHandlersBoundRef.current) {
        mcdHandlersBoundRef.current = true;

        const openMcdPopup = (e: any) => {
          const props = e.features?.[0]?.properties;
          if (!props) return;
          const discussionNumber = String(props.discussionNumber || '').replace(/\D/g, '');
          if (onSelectMcdRef.current && discussionNumber) {
            onSelectMcdRef.current({
              number: discussionNumber,
              name: String(props.name || `Mesoscale Discussion ${discussionNumber}`),
              issueTime: props.issueTime || null,
              url: typeof props.url === 'string' ? props.url : null,
            });
            return;
          }
          const issueTime = props.issueTime
            ? `${new Date(props.issueTime).toISOString().replace('T', ' ').slice(0, 16)}Z`
            : null;
          const ingestTime = props.ingestTime
            ? `${new Date(props.ingestTime).toISOString().replace('T', ' ').slice(0, 16)}Z`
            : null;
          const safeUrl =
            typeof props.url === 'string' && /^https?:\/\/([a-z0-9-]+\.)*noaa\.gov\//i.test(props.url)
              ? props.url
              : null;
          const info = props.info ? escapeHtml(props.info).slice(0, 280) : '';

          new maplibregl.Popup({ closeButton: true, offset: 12, maxWidth: '280px', className: 'mv-spotter-popup' })
            .setLngLat(e.lngLat)
            .setHTML(
              `<div style="font-family:system-ui;padding:8px;background:#faf5ff;color:#1e1b4b;border-radius:10px;max-width:270px;border:1px solid #d8b4fe;">
                <div style="display:inline-block;background:#9333ea;color:#fff;padding:2px 8px;border-radius:999px;font-size:10px;font-weight:900;letter-spacing:0.04em;">SPC MCD</div>
                <div style="font-size:13px;font-weight:800;margin-top:6px;line-height:1.3;">${escapeHtml(props.name || `Mesoscale Discussion ${props.discussionNumber || ''}`)}</div>
                <div style="font-size:10px;color:#6b21a8;margin-top:5px;line-height:1.5;">
                  ${issueTime ? `<div><strong>Issued:</strong> ${escapeHtml(issueTime)}</div>` : ''}
                  ${ingestTime ? `<div><strong>Updated:</strong> ${escapeHtml(ingestTime)}</div>` : ''}
                </div>
                ${info ? `<div style="font-size:11px;color:#3b0764;margin-top:6px;line-height:1.45;">${info}</div>` : ''}
                ${safeUrl ? `<a href="${escapeHtml(safeUrl)}" target="_blank" rel="noopener noreferrer" style="display:inline-block;margin-top:8px;font-size:11px;font-weight:700;color:#7e22ce;">Open SPC discussion ↗</a>` : ''}
                <div style="font-size:9px;color:#7c3aed;margin-top:6px;">Source: NOAA/NWS Storm Prediction Center</div>
              </div>`
            )
            .addTo(map);
        };

        [MCD_FILL_ID, MCD_LINE_ID, MCD_LABEL_ID].forEach((layerId) => {
          map.on('click', layerId, openMcdPopup);
          map.on('mouseenter', layerId, () => {
            map.getCanvas().style.cursor = 'pointer';
          });
          map.on('mouseleave', layerId, () => {
            map.getCanvas().style.cursor = '';
          });
        });
      }

      setMcdStatus({
        state: 'ready',
        count: Number(meta?.count ?? geojson.features.length),
        message: meta?.notes?.[0],
      });
    } catch (err: any) {
      removeMCDLayers(map);
      setMcdStatus({
        state: 'unavailable',
        count: 0,
        message: String(err?.message || err),
      });
    }
  }, [removeMCDLayers]);

  const paintStationPlots = useCallback(() => {
    const map = mapRef.current;
    const canvas = stationCanvasRef.current;
    if (!map || !canvas || !stationVisibleRef.current) {
      if (canvas) canvas.getContext('2d')?.clearRect(0, 0, canvas.width, canvas.height);
      return;
    }
    const width = map.getCanvas().clientWidth || containerRef.current?.clientWidth || 0;
    const height = map.getCanvas().clientHeight || containerRef.current?.clientHeight || 0;
    if (!width || !height) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const pixelWidth = Math.round(width * dpr);
    const pixelHeight = Math.round(height * dpr);
    if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
      canvas.width = pixelWidth;
      canvas.height = pixelHeight;
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
    }
    const zoom = map.getZoom();
    // Phase 31 national presence: surface observations never disappear entirely.
    // Below zoom 5.5 they are declustered to one representative per grid cell
    // (handled by declusterStationPlots), so the map always shows at least one
    // observation per region instead of going blank. Icon size and label
    // visibility reduce with zoom but never hit zero.
    const positioned: PositionedStationPlot[] = [];
    const plots = stationPlotsRef.current;
    const cached = declusterCacheRef.current;
    let clustered: ReturnType<typeof declusterStationPlots>;
    if (cached && cached.plots === plots && cached.zoom === zoom) {
      clustered = cached.result;
    } else {
      clustered = declusterStationPlots(plots, zoom);
      declusterCacheRef.current = { plots, zoom, result: clustered };
    }
    // Phase 18D station rendering performance.
    //
    // During a pure pan every plot moves by the same pixel offset, so instead
    // of re-projecting every station on every camera frame the cached
    // positions are shifted by the measured offset of the map origin. That
    // turns an O(stations) projection pass into an O(1) one while panning; a
    // full re-projection still runs whenever the plot set, zoom, bearing, or
    // pitch changes, and on moveend, so the result is identical.
    const cameraState = stationCameraCacheRef.current;
    const origin = map.project(map.getCenter());
    // The cached-position count is deliberately not compared against the
    // The cached-position count is deliberately not compared against the
    // current cluster count: during a pan stations scroll off-screen, so that
    // check would invalidate the cache on nearly every frame. The plot set is
    // compared by signature, not identity, because the page rebuilds
    // surfaceGeoJson on every camera change.
    const plotsSignature = `${plots.length}:${plots.length ? plots[0].lon.toFixed(4) : '0'},${plots.length ? plots[plots.length - 1].lon.toFixed(4) : '0'}`;
    const sameCamera = cameraState
      && cameraState.plotsSignature === plotsSignature
      && cameraState.zoom === zoom
      && cameraState.bearing === map.getBearing()
      && cameraState.pitch === map.getPitch()
      && stationPositionedRef.current.length > 0;
    if (sameCamera && (Math.abs(origin.x - cameraState.originX) < 4000 && Math.abs(origin.y - cameraState.originY) < 4000)) {
      const dx = origin.x - cameraState.originX;
      const dy = origin.y - cameraState.originY;
      for (const plot of stationPositionedRef.current) {
        positioned.push({ ...plot, x: plot.x + dx, y: plot.y + dy });
      }
      stationCameraCacheRef.current = { plotsSignature, zoom, bearing: map.getBearing(), pitch: map.getPitch(), originX: origin.x, originY: origin.y };
    } else {
      for (const plot of clustered) {
        try {
          const point = map.project([plot.lon, plot.lat]);
          if (Number.isFinite(point.x) && Number.isFinite(point.y)) positioned.push({ ...plot, x: point.x, y: point.y });
        } catch {
          // Obsolescent projections can reject a point; skip only that station.
        }
      }
      stationCameraCacheRef.current = { plotsSignature, zoom, bearing: map.getBearing(), pitch: map.getPitch(), originX: origin.x, originY: origin.y };
    }
    stationPositionedRef.current = positioned;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      // Phase 31 national presence: station models always visible at national
      // zoom, fading in from zoom 3.5 (0.4 opacity) to full at 4.5.
      // declusterStationPlots already reduces density; we never clear the
      // canvas entirely.
      ctx.globalAlpha = Math.min(1, Math.max(0.4, zoom - 3.5));
      drawStationModels(ctx, positioned, { width, height, devicePixelRatio: dpr });
      ctx.globalAlpha = 1;
    }
  }, []);

  const scheduleStationPaint = useCallback(() => {
    if (stationFrameRef.current !== null) return;
    stationFrameRef.current = requestAnimationFrame(() => {
      stationFrameRef.current = null;
      paintStationPlots();
    });
  }, [paintStationPlots]);

  useEffect(() => {
    onCameraChangeRef.current = onCameraChange;
  }, [onCameraChange]);

  // Canvas station models follow the map camera without adding generic point layers.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    // Camera-only repaint. Repainting on every map 'render' event caused a
    // station re-project/decluster/repaint storm on tile loads and in quad view.
    map.on('resize', scheduleStationPaint);
    map.on('move', scheduleStationPaint);
    map.on('zoom', scheduleStationPaint);
    window.addEventListener('resize', scheduleStationPaint);
    scheduleStationPaint();
    return () => {
      map.off('resize', scheduleStationPaint);
      map.off('move', scheduleStationPaint);
      map.off('zoom', scheduleStationPaint);
      window.removeEventListener('resize', scheduleStationPaint);
      if (stationFrameRef.current !== null) cancelAnimationFrame(stationFrameRef.current);
      stationFrameRef.current = null;
    };
  }, [mapReady, scheduleStationPaint]);

  useEffect(() => {
    const observationsMaster = surfaceLayers?.observations === true;
    const layers: Record<SurfaceLayerId, boolean> = {
      observations: observationsMaster,
      metar: observationsMaster || showMetars || surfaceLayers?.metar === true,
      aviation: observationsMaster || surfaceLayers?.aviation === true,
      mesonet: observationsMaster || surfaceLayers?.mesonet === true,
      pws: observationsMaster || surfaceLayers?.pws === true,
      buoy: observationsMaster || surfaceLayers?.buoy === true,
      marine: observationsMaster || surfaceLayers?.marine === true,
    };
    const active = Object.values(layers).some(Boolean);
    stationVisibleRef.current = active;
    if (!active) {
      stationPlotsRef.current = [];
      stationPositionedRef.current = [];
      scheduleStationPaint();
      return;
    }
    const features = Array.isArray(surfaceGeoJson?.features) ? surfaceGeoJson.features : [];
    const visible = features.filter((feature: any) => {
      const layer = (feature?.properties?.surfaceLayer || 'metar') as SurfaceLayerId;
      if (layer === 'observations') return observationsMaster;
      return layers[layer] !== false;
    });
    stationPlotsRef.current = normalizeStationPlots(visible, {
      layer: 'metar',
      network: 'metar',
      sourceLabel: 'Real surface observation',
    });
    scheduleStationPaint();
  }, [showMetars, surfaceLayers, surfaceGeoJson, scheduleStationPaint]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady || crossSectionMode || inspectionMode || toolMode !== 'none') return;
    const locate = (point: { x: number; y: number }) => hitTestStationModels(stationPositionedRef.current, point.x, point.y);
    const onClick = (event: any) => {
      if (!stationVisibleRef.current) return;
      const station = locate(event.point);
      if (!station) return;
      // A density marker expands into individual station plots on click.
      if ((station.clusterCount ?? 1) > 1) {
        map.easeTo({ center: [station.lon, station.lat], zoom: Math.min(15, map.getZoom() + 2.2), duration: 700 });
        return;
      }
      const fields = stationDetailFields(station);
      // Group fields into WeatherWise-style sections.
      const section = (title: string, rows: string) =>
        rows
          ? `<div style="margin-top:6px;border-top:1px solid #334155;padding-top:4px"><div style="color:#94a3b8;font-weight:800;margin-bottom:2px">${escapeHtml(title)}</div>${rows}</div>`
          : '';
      const rowHtml = (label: string, value: string, tone: string) =>
        `<div style="display:flex;gap:8px;justify-content:space-between"><span style="color:#94a3b8">${escapeHtml(label)}</span><span style="color:${tone};font-weight:600">${escapeHtml(value)}</span></div>`;
      const byLabel = new Map(fields.map((f) => [f.label, f]));
      const toneFor = (f: { source: string }) =>
        f.source === 'unavailable' ? '#64748b' : f.source === 'derived' ? '#38bdf8' : '#e2e8f0';
      const pick = (labels: string[]) =>
        labels
          .map((l) => byLabel.get(l))
          .filter(Boolean)
          .map((f) => rowHtml(f!.label, f!.value, toneFor(f!)))
          .join('');
      const flight = station.flightCategory
        ? `<span style="padding:1px 4px;border-radius:3px;font-weight:800;background:${station.flightCategory === 'VFR' ? '#166534' : station.flightCategory === 'MVFR' ? '#1e40af' : station.flightCategory === 'IFR' ? '#991b1b' : '#7f1d1d'};color:#f8fafc">${station.flightCategory}</span>`
        : `<span style="color:#64748b">${escapeHtml(DATA_UNAVAILABLE)}</span>`;
      const stale = station.quality === 'stale' ? '<span style="color:#fbbf24"> · STALE</span>' : '';
      const raw = station.rawOb
        ? `<div style="margin-top:4px;padding:4px;background:#020617;border-radius:3px;color:#cbd5e1;word-break:break-all">${escapeHtml(station.rawOb)}</div>`
        : `<div style="margin-top:4px;color:#64748b">${escapeHtml(DATA_UNAVAILABLE)}</div>`;
      const decoded = station.decodedMetar
        ? `<div style="margin-top:4px;color:#94a3b8">${escapeHtml(station.decodedMetar)}</div>`
        : '';
      new maplibregl.Popup({ closeButton: true, offset: 14, maxWidth: '340px', className: 'mv-station-popup' })
        .setLngLat([station.lon, station.lat])
        .setHTML(
          `<div style="font-family:ui-monospace,monospace;font-size:10px;padding:8px;background:#0b1220;color:#e2e8f0;border-radius:6px;border:1px solid #334155;line-height:1.4;">` +
          `<div style="display:flex;justify-content:space-between;align-items:center"><div style="font-size:12px;font-weight:800;color:#38bdf8">${escapeHtml(station.stationId)}${stale}</div>${flight}</div>` +
          (station.name ? `<div style="color:#94a3b8">${escapeHtml(station.name)}</div>` : '') +
          section('Flight category', `<div style="color:#e2e8f0;font-weight:600">${flight}</div>`) +
          section('Observation', pick(['Observation age', 'Report type', 'Station type', 'Network', 'Elevation', 'Wind', 'Temperature', 'Dew point', 'Humidity', 'Pressure', 'Pressure tendency', 'Visibility'])) +
          section('Sky', pick(['Ceiling', 'Sky cover', 'Cloud layers', 'Weather conditions'])) +
          section('METAR', (decoded || '') + raw) +
          section('Station', pick(['Source'])) +
          `</div>`
        )
        .addTo(map);
    };
    const onMove = (event: any) => {
      // Phase 31A: while an endpoint is being dragged, update its position live.
      if (crossSectionMode && crossSectionDragRef.current) {
        const point: LngLat = [event.lngLat.lng, event.lngLat.lat];
        if (crossSectionDragRef.current === 'a') crossSectionStartRef.current = point;
        if (crossSectionDragRef.current === 'b') crossSectionCursorRef.current = point;
        onCrossSectionDragRef.current?.(
          crossSectionDragRef.current,
          point[0],
          point[1],
        );
        updateCrossSectionOverlay(map);
        return;
      }
      if (crossSectionMode) {
        // Phase 18E: while drawing a cross-section line, the live cursor draws
        // the A→B preview and the page reports the transect length.
        crossSectionCursorRef.current = [event.lngLat.lng, event.lngLat.lat];
        if (crossSectionStartRef.current) {
          onCrossSectionPreviewRef.current?.([event.lngLat.lng, event.lngLat.lat], [crossSectionStartRef.current[0], crossSectionStartRef.current[1]]);
        }
        updateCrossSectionOverlay(map);
        return;
      }
      if (!stationVisibleRef.current || !hitTestStationModels(stationPositionedRef.current, event.point.x, event.point.y)) {
        map.getCanvas().style.cursor = '';
      } else {
        map.getCanvas().style.cursor = 'pointer';
      }
    };
    map.on('click', onClick);
    map.on('mousemove', onMove);
    return () => {
      map.off('click', onClick);
      map.off('mousemove', onMove);
    };
  }, [mapReady, crossSectionMode, inspectionMode, toolMode, updateCrossSectionOverlay]);

  const removeHurricaneLayers = useCallback((map: MapLibreMap) => {
    [
      HURRICANE_CURRENT_LABEL_ID, HURRICANE_CURRENT_CIRCLE_ID, HURRICANE_CURRENT_HALO_ID,
      HURRICANE_POINTS_LABEL_ID, HURRICANE_POINTS_CIRCLE_ID,
      HURRICANE_RADII_LINE_ID, HURRICANE_RADII_FILL_ID,
      HURRICANE_TRACK_LINE_ID,
      HURRICANE_CONE_LINE_ID, HURRICANE_CONE_FILL_ID,
    ].forEach((id) => { if (map.getLayer(id)) map.removeLayer(id); });
    [
      HURRICANE_CURRENT_SOURCE_ID, HURRICANE_POINTS_SOURCE_ID, HURRICANE_RADII_SOURCE_ID,
      HURRICANE_TRACK_SOURCE_ID, HURRICANE_CONE_SOURCE_ID,
    ].forEach((id) => { if (map.getSource(id)) map.removeSource(id); });
    hurricaneHandlersBoundRef.current = false;
  }, []);

  const updateHurricanes = useCallback(async (map: MapLibreMap) => {
    try {
      setHurricaneStatus({ state: 'loading', count: 0 });
      const data = await fetchSharedJson('/api/tropical/cyclones', 60_000);
      if (!data?.available) {
        removeHurricaneLayers(map);
        setHurricaneStatus({ state: 'unavailable', count: 0, message: data?.error || 'Tropical cyclone data unavailable' });
        return;
      }
      const storms = Array.isArray(data.storms) ? data.storms : [];
      if (storms.length === 0) {
        removeHurricaneLayers(map);
        setHurricaneStatus({ state: 'ready', count: 0 });
        return;
      }

      const coneFeatures: any[] = [];
      const trackFeatures: any[] = [];
      const radiiFeatures: any[] = [];
      const pointFeatures: any[] = [];
      const currentFeatures: any[] = [];
      for (const storm of storms) {
        const propsBase = {
          stormId: storm.id,
          stormName: storm.name,
          basin: storm.basin,
          intensity: storm.intensity,
          maxWindKt: storm.maxWindKt ?? '',
          pressureMb: storm.pressureMb ?? '',
          movement: storm.movement,
          advisoryNumber: storm.advisory?.number ?? 'Unavailable',
          advisoryDate: storm.advisory?.date ?? 'Unavailable',
          advisoryHeadline: storm.advisory?.headline ?? '',
          advisoryUrl: storm.advisory?.url ?? 'https://www.nhc.noaa.gov/',
          advisorySource: storm.advisory?.source ?? 'NHC',
          lat: storm.position?.lat ?? '',
          lon: storm.position?.lon ?? '',
        };
        for (const f of (storm.forecastCone?.features || [])) coneFeatures.push({ ...f, properties: { ...(f.properties||{}), ...propsBase } });
        for (const f of (storm.forecastTrack?.features || [])) trackFeatures.push({ ...f, properties: { ...(f.properties||{}), ...propsBase } });
        for (const f of (storm.windRadii?.features || [])) radiiFeatures.push({ ...f, properties: { ...(f.properties||{}), ...propsBase } });
        for (const f of (storm.forecastPoints?.features || [])) pointFeatures.push({ ...f, properties: { ...(f.properties||{}), ...propsBase } });
        if (storm.position && Number.isFinite(storm.position.lat) && Number.isFinite(storm.position.lon)) {
          currentFeatures.push({
            type: 'Feature',
            geometry: { type: 'Point', coordinates: [storm.position.lon, storm.position.lat] },
            properties: propsBase,
          });
        }
      }

      const coneData = { type: 'FeatureCollection', features: coneFeatures };
      const trackData = { type: 'FeatureCollection', features: trackFeatures };
      const radiiData = { type: 'FeatureCollection', features: radiiFeatures };
      const pointsData = { type: 'FeatureCollection', features: pointFeatures };
      const currentData = { type: 'FeatureCollection', features: currentFeatures };

      const beforeId = map.getLayer(MCD_FILL_ID) ? MCD_FILL_ID : map.getLayer(WARNINGS_FILL_ID) ? WARNINGS_FILL_ID : undefined;
      const setOrAdd = (sourceId: string, layerId: string, layer: any) => {
        const src = map.getSource(sourceId) as maplibregl.GeoJSONSource | undefined;
        if (src) src.setData((layer as any).__data || ({} as any));
      };
      // Simpler: set or add for each source
      const upsert = (sourceId: string, data: any) => {
        const src = map.getSource(sourceId) as maplibregl.GeoJSONSource | undefined;
        if (src) src.setData(data as any);
        else map.addSource(sourceId, { type: 'geojson', data: data as any });
      };
      upsert(HURRICANE_CONE_SOURCE_ID, coneData);
      upsert(HURRICANE_TRACK_SOURCE_ID, trackData);
      upsert(HURRICANE_RADII_SOURCE_ID, radiiData);
      upsert(HURRICANE_POINTS_SOURCE_ID, pointsData);
      upsert(HURRICANE_CURRENT_SOURCE_ID, currentData);

      if (!map.getLayer(HURRICANE_CONE_FILL_ID)) map.addLayer({ id: HURRICANE_CONE_FILL_ID, type: 'fill', source: HURRICANE_CONE_SOURCE_ID, paint: { 'fill-color': '#f97316', 'fill-opacity': 0.12 } }, beforeId);
      if (!map.getLayer(HURRICANE_CONE_LINE_ID)) map.addLayer({ id: HURRICANE_CONE_LINE_ID, type: 'line', source: HURRICANE_CONE_SOURCE_ID, paint: { 'line-color': '#fb923c', 'line-width': 1.5, 'line-dasharray': [2, 2], 'line-opacity': 0.8 } }, beforeId);
      if (!map.getLayer(HURRICANE_TRACK_LINE_ID)) map.addLayer({ id: HURRICANE_TRACK_LINE_ID, type: 'line', source: HURRICANE_TRACK_SOURCE_ID, paint: { 'line-color': '#f8fafc', 'line-width': 2.5, 'line-opacity': 0.95 } }, beforeId);
      if (!map.getLayer(HURRICANE_RADII_FILL_ID)) map.addLayer({ id: HURRICANE_RADII_FILL_ID, type: 'fill', source: HURRICANE_RADII_SOURCE_ID, paint: { 'fill-color': ['match', ['to-string', ['get', 'radval']], '34', '#f59e0b', '50', '#f97316', '64', '#ef4444', '#fb7185'], 'fill-opacity': 0.10 } }, beforeId);
      if (!map.getLayer(HURRICANE_RADII_LINE_ID)) map.addLayer({ id: HURRICANE_RADII_LINE_ID, type: 'line', source: HURRICANE_RADII_SOURCE_ID, paint: { 'line-color': ['match', ['to-string', ['get', 'radval']], '34', '#f59e0b', '50', '#f97316', '64', '#ef4444', '#fb7185'], 'line-width': 1.2, 'line-opacity': 0.7 } }, beforeId);
      if (!map.getLayer(HURRICANE_POINTS_CIRCLE_ID)) map.addLayer({ id: HURRICANE_POINTS_CIRCLE_ID, type: 'circle', source: HURRICANE_POINTS_SOURCE_ID, paint: { 'circle-radius': 4, 'circle-color': '#f8fafc', 'circle-stroke-color': '#0f172a', 'circle-stroke-width': 1 } }, beforeId);
      if (!map.getLayer(HURRICANE_POINTS_LABEL_ID)) map.addLayer({ id: HURRICANE_POINTS_LABEL_ID, type: 'symbol', source: HURRICANE_POINTS_SOURCE_ID, layout: { 'text-field': ['coalesce', ['get', 'dvlabel'], ['get', 'fltlbl'], ''], 'text-size': 9, 'text-offset': [0, 1.2], 'text-anchor': 'top', 'text-allow-overlap': false }, paint: { 'text-color': '#e2e8f0', 'text-halo-color': '#020617', 'text-halo-width': 1 } }, beforeId);
      if (!map.getLayer(HURRICANE_CURRENT_HALO_ID)) map.addLayer({ id: HURRICANE_CURRENT_HALO_ID, type: 'circle', source: HURRICANE_CURRENT_SOURCE_ID, paint: { 'circle-radius': 12, 'circle-color': '#ef4444', 'circle-opacity': 0.18, 'circle-blur': 0.4 } }, beforeId);
      if (!map.getLayer(HURRICANE_CURRENT_CIRCLE_ID)) map.addLayer({ id: HURRICANE_CURRENT_CIRCLE_ID, type: 'circle', source: HURRICANE_CURRENT_SOURCE_ID, paint: { 'circle-radius': 7, 'circle-color': '#ef4444', 'circle-stroke-color': '#ffffff', 'circle-stroke-width': 2 } }, beforeId);
      if (!map.getLayer(HURRICANE_CURRENT_LABEL_ID)) map.addLayer({ id: HURRICANE_CURRENT_LABEL_ID, type: 'symbol', source: HURRICANE_CURRENT_SOURCE_ID, layout: { 'text-field': ['coalesce', ['get', 'stormName'], 'Storm'], 'text-size': 11, 'text-font': ['Noto Sans Bold'], 'text-offset': [0, 1.4], 'text-anchor': 'top' }, paint: { 'text-color': '#ffffff', 'text-halo-color': '#020617', 'text-halo-width': 1.4 } }, beforeId);

      if (!hurricaneHandlersBoundRef.current) {
        hurricaneHandlersBoundRef.current = true;
        const openStormPopup = (e: any) => {
          const props = e.features?.[0]?.properties || {};
          const name = escapeHtml(props.stormName || 'Tropical Cyclone');
          const intensity = escapeHtml(props.intensity || 'Unknown');
          const lat = props.lat;
          const lon = props.lon;
          const pos = (lat !== '' && lon !== '' && lat != null && lon != null) ? `${Number(lat).toFixed(2)}°, ${Number(lon).toFixed(2)}°` : 'Unavailable';
          const movement = escapeHtml(props.movement || 'Unavailable');
          const advNum = escapeHtml(props.advisoryNumber || 'Unavailable');
          const advDate = escapeHtml(props.advisoryDate || 'Unavailable');
          const headline = escapeHtml(props.advisoryHeadline || '');
          const advUrl = typeof props.advisoryUrl === 'string' && /^https?:\/\/(www\.)?nhc\.noaa\.gov\//i.test(props.advisoryUrl) ? props.advisoryUrl : 'https://www.nhc.noaa.gov/';
          const source = escapeHtml(props.advisorySource || 'NHC');
          const wind = props.maxWindKt !== '' && props.maxWindKt != null ? `${escapeHtml(String(props.maxWindKt))} kt` : 'Unavailable';
          const pres = props.pressureMb !== '' && props.pressureMb != null ? `${escapeHtml(String(props.pressureMb))} mb` : 'Unavailable';
          new maplibregl.Popup({ closeButton: true, offset: 12, maxWidth: '280px', className: 'mv-spotter-popup' })
            .setLngLat(e.lngLat)
            .setHTML(`<div style="font-family:system-ui;padding:10px;color:#0f172a;max-width:270px;">
              <div style="display:inline-block;background:#dc2626;color:#fff;padding:2px 8px;border-radius:999px;font-size:10px;font-weight:900;letter-spacing:0.04em;">ACTIVE TROPICAL CYCLONE</div>
              <div style="font-size:15px;font-weight:900;margin-top:6px;color:#111827;">${name}</div>
              <div style="font-size:11px;color:#334155;margin-top:6px;line-height:1.55;">
                <div><strong>Intensity:</strong> ${intensity}</div>
                <div><strong>Max Wind:</strong> ${wind} &nbsp; <strong>Pressure:</strong> ${pres}</div>
                <div><strong>Position:</strong> ${escapeHtml(pos)}</div>
                <div><strong>Movement:</strong> ${movement}</div>
                <div><strong>Advisory:</strong> ${advNum} (${advDate})</div>
                <div><strong>Source:</strong> ${source}</div>
              </div>
              ${headline ? `<div style="font-size:11px;color:#475569;margin-top:6px;line-height:1.4;">${headline}</div>` : ''}
              <a href="${escapeHtml(advUrl)}" target="_blank" rel="noopener noreferrer" style="display:inline-block;margin-top:8px;font-size:11px;font-weight:700;color:#2563eb;">Official advisory ↗</a>
            </div>`)
            .addTo(map);
        };
        [HURRICANE_CURRENT_CIRCLE_ID, HURRICANE_CURRENT_HALO_ID, HURRICANE_POINTS_CIRCLE_ID, HURRICANE_CONE_FILL_ID, HURRICANE_TRACK_LINE_ID].forEach((layerId) => {
          map.on('click', layerId, openStormPopup);
          map.on('mouseenter', layerId, () => { map.getCanvas().style.cursor = 'pointer'; });
          map.on('mouseleave', layerId, () => { map.getCanvas().style.cursor = ''; });
        });
      }

      setHurricaneStatus({ state: 'ready', count: storms.length });
    } catch (err: any) {
      removeHurricaneLayers(map);
      setHurricaneStatus({ state: 'unavailable', count: 0, message: String(err?.message || err) });
    }
  }, [removeHurricaneLayers]);

  useEffect(() => {
    showHurricanesRef.current = showHurricanes;
    const map = mapRef.current;
    if (!map || !mapReady) return;
    if (!showHurricanes) {
      removeHurricaneLayers(map);
      setHurricaneStatus({ state: 'idle', count: 0 });
      return;
    }
    updateHurricanes(map);
    const timer = setInterval(() => {
      if (isPageVisible() && showHurricanesRef.current) updateHurricanes(map);
    }, 300000);
    return () => clearInterval(timer);
  }, [mapReady, showHurricanes, updateHurricanes, removeHurricaneLayers]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    const removeGlm = () => {
      [GLM_GLOW_ID, GLM_LAYER_ID, GLM_DENSITY_LAYER_ID].forEach(id => { if (map.getLayer(id)) map.removeLayer(id); });
      [GLM_SOURCE_ID, GLM_DENSITY_SOURCE_ID].forEach(id => { if (map.getSource(id)) map.removeSource(id); });
    };
    // Phase 21: a Lightning pane always shows GLM; other panes follow the
    // operator's global lightning preference. Per-instance, so panes stay
    // independent.
    if (!showLightning && mode !== 'Lightning') {
      removeGlm();
      setGlmStatus({ state: 'idle', count: 0 });
      return;
    }
    let cancelled = false;
    const load = async () => {
      if (!isPageVisible()) return;
      setGlmStatus(s => ({ ...s, state: 'loading' }));
      try {
        const data = await fetchSharedJson('/api/lightning/glm?minutes=5', 30_000);
        if (cancelled) return;
        if (!data?.available) {
          removeGlm();
          setGlmStatus({ state: 'unavailable', count: 0, message: data?.reason || 'DATA UNAVAILABLE' });
          return;
        }
        const fc = data.features?.type === 'FeatureCollection' ? data.features : { type: 'FeatureCollection', features: [] };
        const src = map.getSource(GLM_SOURCE_ID) as maplibregl.GeoJSONSource | undefined;
        if (src) src.setData(fc as any);
        else map.addSource(GLM_SOURCE_ID, { type: 'geojson', data: fc as any });

        // Phase 18E flash density. The points themselves say where flashes were;
        // binning them into 0.1-degree cells is the same density descriptor the
        // server derives, so the map now shows where lightning was concentrated
        // instead of only showing uniform dots. No new data is fetched and no
        // cell is filled where no flash fell.
        const cellCounts = new Map<string, { lon: number; lat: number; count: number }>();
        for (const feature of fc.features || []) {
          const coords = feature?.geometry?.coordinates;
          if (!Array.isArray(coords) || coords.length < 2) continue;
          const lon = Number(coords[0]);
          const lat = Number(coords[1]);
          if (!Number.isFinite(lon) || !Number.isFinite(lat)) continue;
          const key = `${Math.floor(lat / 0.1)}:${Math.floor(lon / 0.1)}`;
          const entry = cellCounts.get(key);
          if (entry) entry.count += 1;
          else cellCounts.set(key, { lon: (Math.floor(lon / 0.1) + 0.5) * 0.1, lat: (Math.floor(lat / 0.1) + 0.5) * 0.1, count: 1 });
        }
        const densityFeatures: Array<{
          type: 'Feature';
          properties: { count: number };
          geometry: { type: 'Point'; coordinates: [number, number] };
        }> = [];
        cellCounts.forEach((cell) => densityFeatures.push({
          type: 'Feature' as const,
          properties: { count: cell.count },
          geometry: { type: 'Point' as const, coordinates: [cell.lon, cell.lat] },
        }));
        const density = { type: 'FeatureCollection' as const, features: densityFeatures };
        const densitySrc = map.getSource(GLM_DENSITY_SOURCE_ID) as maplibregl.GeoJSONSource | undefined;
        if (densitySrc) densitySrc.setData(density as any);
        else map.addSource(GLM_DENSITY_SOURCE_ID, { type: 'geojson', data: density as any });

        const beforeId = map.getLayer(MCD_FILL_ID) ? MCD_FILL_ID : map.getLayer(WARNINGS_FILL_ID) ? WARNINGS_FILL_ID : undefined;
        if (!map.getLayer(GLM_DENSITY_LAYER_ID)) {
          map.addLayer({
            id: GLM_DENSITY_LAYER_ID,
            type: 'circle',
            source: GLM_DENSITY_SOURCE_ID,
            paint: {
              'circle-radius': ['interpolate', ['linear'], ['get', 'count'], 1, 4, 5, 9, 12, 15, 30, 26, 80, 40],
              'circle-color': ['interpolate', ['linear'], ['get', 'count'], 1, '#fde68a', 5, '#fb923c', 12, '#ef4444', 30, '#b91c1c'],
              'circle-opacity': 0.3,
              'circle-blur': 0.75,
            },
          }, beforeId);
        }
        if (!map.getLayer(GLM_GLOW_ID)) map.addLayer({ id: GLM_GLOW_ID, type: 'circle', source: GLM_SOURCE_ID, paint: { 'circle-radius': 5, 'circle-color': '#fde047', 'circle-opacity': 0.18, 'circle-blur': 0.6 } }, beforeId);
        if (!map.getLayer(GLM_LAYER_ID)) map.addLayer({ id: GLM_LAYER_ID, type: 'circle', source: GLM_SOURCE_ID, paint: { 'circle-radius': 2.2, 'circle-color': '#facc15', 'circle-stroke-color': '#713f12', 'circle-stroke-width': 0.4, 'circle-opacity': 0.9 } }, beforeId);
        setGlmStatus({ state: 'ready', count: Number(data.count || fc.features?.length || 0), densityCells: density.features.length });
      } catch (e: any) {
        if (!cancelled) { removeGlm(); setGlmStatus({ state: 'unavailable', count: 0, message: String(e?.message || e) }); }
      }
    };
    load();
    const timer = setInterval(load, 120000);
    return () => { cancelled = true; clearInterval(timer); };
  }, [mapReady, showLightning, mode]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    const removeModel = () => {
      if (map.getLayer(MODEL_LAYER_ID)) map.removeLayer(MODEL_LAYER_ID);
      if (map.getSource(MODEL_SOURCE_ID)) map.removeSource(MODEL_SOURCE_ID);
    };
    if (mode !== 'Models' && !modelOverlay) {
      removeModel();
      setModelStatus({ state: 'idle' });
      return;
    }

    const model = getModelById(modelId);
    const field = model?.fields.find(f => f.id === modelField) || model?.fields[0];
    // Phase 27B live fix: forecast hour was displayed (F6) while no verified
    // layer consumed it (WMS URLs carry no TIME; the one template is fixed
    // F0000). Only claim the selected hour when the template varies by it.
    const hourAware = /\{(hour|fhour|forecastHour)\}/i.test(field?.tileUrlTemplate || '');
    const provenance = {
      source: model?.source || 'Unknown',
      runTime: modelRun === 'latest' ? 'Latest available' : modelRun,
      forecastHour: hourAware ? modelForecastHour : 'Latest run (F0)',
      updateFrequency: model?.updateFrequency || 'Unknown',
    };

    if (!model || !field || model.status !== 'READY_NOW' || field.status !== 'READY_NOW' || (!field.wmsLayer && !field.tileUrlTemplate)) {
      removeModel();
      setModelStatus({
        state: 'unavailable',
        message: field?.note || model?.notes || 'DATA UNAVAILABLE - no verified real source integrated for this model/field.',
        ...provenance,
        availability: 'DATA UNAVAILABLE',
      });
      return;
    }

    const tileUrl = field.tileUrlTemplate
      ? field.tileUrlTemplate
      : `${field.wmsBaseUrl || 'https://geo.weather.gc.ca/geomet'}?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&FORMAT=image/png&TRANSPARENT=true&LAYERS=${encodeURIComponent(field.wmsLayer || '')}&STYLES=&CRS=EPSG:3857&WIDTH=256&HEIGHT=256&BBOX={bbox-epsg-3857}`;
    const availability = field.tileUrlTemplate ? 'Available (verified map tiles)' : 'Available (verified WMS)';
    const weatherLayerId = map.getLayer(RADAR_LAYER_ID)
      ? RADAR_LAYER_ID
      : map.getLayer(SATELLITE_LAYER_ID)
        ? SATELLITE_LAYER_ID
        : undefined;
    // Layering (Phase 29E): in overlay mode the model raster sits ABOVE radar
    // (below warnings/labels) at the operator opacity; in Models mode it
    // keeps the legacy under-weather placement at 0.75.
    const overlayActive = mode !== 'Models' && modelOverlay;
    const firstLabelId2 = (map.getStyle()?.layers || []).find((l: any) => l.type === 'symbol')?.id;
    const beforeId = overlayActive
      ? (firstLabelId2 ?? (map.getLayer(WARNINGS_FILL_ID) ? WARNINGS_FILL_ID : undefined))
      : weatherLayerId ?? (map.getLayer(MCD_FILL_ID) ? MCD_FILL_ID : map.getLayer(WARNINGS_FILL_ID) ? WARNINGS_FILL_ID : undefined);
    const layerOpacity = overlayActive ? Math.min(1, Math.max(0.05, modelOverlayOpacity)) : 0.75;
    try {
      const src = map.getSource(MODEL_SOURCE_ID) as maplibregl.RasterTileSource | undefined;
      if (src) {
        // @ts-ignore - setTiles exists on raster tile sources
        src.setTiles([tileUrl]);
      } else {
        map.addSource(MODEL_SOURCE_ID, { type: 'raster', tiles: [tileUrl], tileSize: 256 });
      }
      if (!map.getLayer(MODEL_LAYER_ID)) {
        map.addLayer({ id: MODEL_LAYER_ID, type: 'raster', source: MODEL_SOURCE_ID, paint: { 'raster-opacity': layerOpacity } }, beforeId);
      } else {
        map.setPaintProperty(MODEL_LAYER_ID, 'raster-opacity', layerOpacity);
      }
      setModelStatus({ state: 'ready', ...provenance, availability });
    } catch (e: any) {
      removeModel();
      setModelStatus({ state: 'unavailable', message: String(e?.message || e), ...provenance, availability: 'DATA UNAVAILABLE' });
    }
  }, [mapReady, mode, modelId, modelField, modelRun, modelForecastHour, modelOverlay, modelOverlayOpacity]);

  const updateRadar = useCallback(
    async (map: MapLibreMap) => {
      // Phase 27B live session: startup fired updateRadar 2–3× for the identical
      // context (style.load + load + mapReady effect measured live = duplicate
      // frames fetches). Single-flight identical contexts within 2s.
      const fetchKey = JSON.stringify([mode, site.radarId, product, tilt, colorTable, paletteStops?.length ?? 0, paletteFamily, clutterFloorDbz, playbackActive ? playbackIndex : 'live', compositeSource, satelliteSelection?.bird, satelliteSelection?.sector, satelliteSelection?.productId, maxRefWindow]);
      const lastFetch = lastRadarFetchRef.current;
      const nowMs = Date.now();
      if (lastFetch && lastFetch.key === fetchKey && nowMs - lastFetch.at < 2000) return;
      lastRadarFetchRef.current = { key: fetchKey, at: nowMs };
      setTileError(null);
      setTileErrorDismissed(false);
      if (tileErrorTimerRef.current) {
        clearTimeout(tileErrorTimerRef.current);
        tileErrorTimerRef.current = null;
      }
      // Phase 37E: when the site/product/tilt changes, try IEM first again.
      // Only fall back to Level II if IEM tiles fail on the new context.
      if (level2FallbackActive || level2FallbackAttemptedRef.current) {
        setLevel2FallbackActive(false);
        level2FallbackAttemptedRef.current = false;
      }
      radarErrorContextRef.current = {
        site: site.radarId,
        // Probe availability with the Level II moment the tile URL actually
        // renders, not the operator-facing product key.
        product: mode === 'Satellite' ? '' : (level2MomentForProduct(product) ?? product),
        tilt,
      };
      let tileUrl = '';
      let archiveAvailable = false;
      let verifiedScanTime = '';
      let satelliteBounds: [number, number, number, number] | undefined;
      let satelliteMaxzoom: number | undefined;
      let satelliteSourceConfig = '';

      const isSatelliteMode = mode === 'Satellite';
      const rasterSourceId = isSatelliteMode ? SATELLITE_SOURCE_ID : RADAR_SOURCE_ID;
      const rasterLayerId = isSatelliteMode ? SATELLITE_LAYER_ID : RADAR_LAYER_ID;
      const staleSourceId = isSatelliteMode ? RADAR_SOURCE_ID : SATELLITE_SOURCE_ID;
      const staleLayerId = isSatelliteMode ? RADAR_LAYER_ID : SATELLITE_LAYER_ID;
      if (map.getLayer(staleLayerId)) map.removeLayer(staleLayerId);
      if (map.getSource(staleSourceId)) {
        map.removeSource(staleSourceId);
        rasterTileErrorsRef.current.delete(staleSourceId);
      }
      if (!isSatelliteMode) satelliteSourceConfigRef.current = '';
      activeRasterSourceIdRef.current = rasterSourceId;

      if (mode === 'Composite') {
        const src = getCompositeSource(compositeSource);
        if (src && src.status === 'VERIFIED' && src.url) {
          tileUrl = src.url;
        } else {
          tileUrl = '';
          if (map.getLayer(rasterLayerId)) map.removeLayer(rasterLayerId);
          if (map.getSource(rasterSourceId)) map.removeSource(rasterSourceId);
          setTileError('DATA UNAVAILABLE');
          setLiveOnly(false);
          return;
        }
        archiveAvailable = false;
      } else if (mode === 'Satellite') {
        const satSel = normalizeSatelliteSelection(satelliteSelection);
        const sat = getSatelliteTileUrl(satSel);
        tileUrl = sat.url || '';
        archiveAvailable = false;
        satelliteBounds = getSatelliteTileBounds(satSel.sector);
        satelliteMaxzoom = getSatelliteTileMaxzoom(satSel.sector, satSel.productId);
        satelliteSourceConfig = JSON.stringify({ tileUrl, bounds: satelliteBounds, maxzoom: satelliteMaxzoom });
        if (!tileUrl) {
          if (map.getLayer(rasterLayerId)) map.removeLayer(rasterLayerId);
          if (map.getSource(rasterSourceId)) map.removeSource(rasterSourceId);
          setTileError(sat.unavailableReason || 'DATA UNAVAILABLE');
          setLiveOnly(false);
          return;
        }
        const probeTile = getSatelliteProbeTile(satSel);
        // Moving mesoscale sectors have no stable probe tile. Do not probe a
        // placeholder world tile and falsely mark a live feed unavailable.
        if (probeTile) {
          try {
            const probe = await fetch(applySatelliteProbeTile(tileUrl, probeTile), { cache: 'no-store' });
            if (!probe.ok) {
              if (map.getLayer(rasterLayerId)) map.removeLayer(rasterLayerId);
              if (map.getSource(rasterSourceId)) map.removeSource(rasterSourceId);
              setTileError('DATA UNAVAILABLE');
              setLiveOnly(false);
              return;
            }
          } catch {
            if (map.getLayer(rasterLayerId)) map.removeLayer(rasterLayerId);
            if (map.getSource(rasterSourceId)) map.removeSource(rasterSourceId);
            setTileError('DATA UNAVAILABLE');
            setLiveOnly(false);
            return;
          }
        }
      } else if (mode === 'Models' || mode === 'Outlooks' || mode === 'Lightning') {
        // Phase 21: a Lightning pane is a data pane. No radar raster is loaded,
        // so a Lightning pane never requests radar frames and can never inherit
        // a sibling pane's radar product.
        if (map.getLayer(rasterLayerId)) map.removeLayer(rasterLayerId);
        if (map.getSource(rasterSourceId)) map.removeSource(rasterSourceId);
        setLiveOnly(false);
        setTileError(null);
        return;
      } else if (product === 'storm_analysis') {
        // ANLZ is a panel product: the StormAnalysisPanel owns the display and
        // the deterministic rotation-detection overlay draws on this map. There
        // is no raster tile route for it, so it must not be flagged unavailable.
        // Ignore tile errors from a previous product still in flight.
        activeRasterSourceIdRef.current = '';
        rasterTileErrorsRef.current.clear();
        if (tileErrorTimerRef.current) {
          clearTimeout(tileErrorTimerRef.current);
          tileErrorTimerRef.current = null;
        }
        if (map.getLayer(rasterLayerId)) map.removeLayer(rasterLayerId);
        if (map.getSource(rasterSourceId)) map.removeSource(rasterSourceId);
        setLiveOnly(false);
        setTileError(null);
        return;
      } else if (product === 'max_ref') {
        try {
          const res = await fetch(
            `/api/nexrad/frames?site=${encodeURIComponent(site.radarId)}&product=ref&tilt=${encodeURIComponent(tilt)}`,
            { cache: 'no-store' }
          );
          const data = await res.json();
          const frames = (data.frames || []).map((f: any) => f.tileUrl);
          archiveAvailable = Boolean(data.loopAvailable);
          const end = playbackActive && archiveAvailable ? Math.max(0, Math.min(playbackIndex, frames.length - 1)) + 1 : frames.length;
          const windowFrames = frames.slice(0, end);
          const sliceCount = Math.min(windowFrames.length, maxRefWindow);
          tileUrl = await computeMaxReflectivityCanvas(windowFrames.slice(-sliceCount));
        } catch {
          setTileError('Unable to generate Max Reflectivity swath.');
          return;
        }
      } else if (product === 'ref_x') {
        try {
          const res = await fetch(
            `/api/nexrad/frames?site=${encodeURIComponent(site.radarId)}&product=ref&tilt=${encodeURIComponent(tilt)}`,
            { cache: 'no-store' }
          );
          const data = await res.json();
          const frames = (data.frames || []).map((f: any) => f.tileUrl);
          archiveAvailable = Boolean(data.loopAvailable);
          if (frames.length >= 2) {
            const idx = playbackActive && archiveAvailable ? Math.max(1, Math.min(playbackIndex, frames.length - 1)) : frames.length - 1;
            tileUrl = await interpolateReflectivityFrames(frames[idx - 1], frames[idx]);
          } else {
            tileUrl = data.latestTileUrl;
          }
        } catch {
          setTileError('Unable to interpolate Reflectivity X frames.');
          return;
        }
      } else {
        try {
          const res = await fetch(
            `/api/nexrad/frames?site=${encodeURIComponent(site.radarId)}&product=${encodeURIComponent(product)}&tilt=${encodeURIComponent(tilt)}${colorTable ? `&palette=${encodeURIComponent(colorTable)}` : ''}${paletteStops && paletteStops.length ? `&paletteStops=${encodeURIComponent(encodePaletteStops(paletteFamily, paletteStops))}` : ''}${clutterFloorDbz && clutterFloorDbz > 0 ? `&clutter=${clutterFloorDbz}` : ''}`,
            { cache: 'no-store' }
          );
          if (!res.ok) {
            if (map.getLayer(rasterLayerId)) map.removeLayer(rasterLayerId);
            if (map.getSource(rasterSourceId)) map.removeSource(rasterSourceId);

            // Parse the error response to get the actual reason so we can
            // distinguish between radar-doesn't-support-product, temporary
            // unavailability, upstream failure, decoder failure, and network
            // failure instead of always claiming the product isn't produced.
            let errorDetail = '';
            try {
              const errorClone = res.clone();
              const errorData = await errorClone.json();
              errorDetail = errorData.error || errorData.reason || '';
            } catch {
              /* ignore parse errors */
            }

            let errorMsg: string;
            const upperProduct = product.toUpperCase();
            if (errorDetail) {
              errorMsg = `PRODUCT UNAVAILABLE — ${errorDetail}`;
            } else if (res.status === 404) {
              errorMsg = `PRODUCT UNAVAILABLE — ${upperProduct} is not available for ${site.radarId}`;
            } else if (res.status === 502 || res.status === 503) {
              errorMsg = `PRODUCT TEMPORARILY UNAVAILABLE — upstream data feed for ${site.radarId} is not responding`;
            } else if (res.status === 0 || res.status === 504) {
              errorMsg = `NETWORK FAILURE — could not reach the data feed for ${site.radarId}`;
            } else {
              errorMsg = `PRODUCT UNAVAILABLE — ${upperProduct} failed to load for ${site.radarId} (HTTP ${res.status})`;
            }

            setTileError(`${errorMsg}. Choose a product this radar measures, or a different site.`);
            setLiveOnly(false);
            return;
          }
          const data = await res.json();
          archiveAvailable = Boolean(data.loopAvailable);
          const frames = Array.isArray(data.frames) ? data.frames : [];
          // A reveal is only legitimate when the API resolved a verified IEM
          // volume-scan timestamp. "LIVE ONLY" URLs are static latest pointers.
          const scanKey = data.scanTimeAvailable
            ? `${product}|${site.radarId}|${tilt}|${String(data.scanTime || '')}|${String(data.latestTileStamp || '')}`
            : '';
          if (playbackActive && archiveAvailable && frames.length > 0) {
            const idx = Math.max(0, Math.min(playbackIndex, frames.length - 1));
            tileUrl = String(frames[idx]?.tileUrl || data.latestTileUrl);
            lastFrameRef.current = { time: String(frames[idx]?.time || frames[idx]?.label || ''), product, site: site.radarId, tilt };
          } else {
            tileUrl = data.latestTileUrl;
            const last = frames[frames.length - 1];
            lastFrameRef.current = { time: String(last?.time || last?.label || ''), product, site: site.radarId, tilt };
          }
          verifiedScanTime = data.scanTime ? String(data.scanTime) : '';
          setFastScanStatus({
            available: Boolean(scanKey),
            scanTime: data.scanTime ? String(data.scanTime) : null,
            source: data.scanTimeSource ? String(data.scanTimeSource) : null,
          });
          pendingScanKeyRef.current = scanKey;
          iemTileUrlRef.current = tileUrl;
        } catch {
          if (map.getLayer(rasterLayerId)) map.removeLayer(rasterLayerId);
          if (map.getSource(rasterSourceId)) map.removeSource(rasterSourceId);
          setTileError(`RADAR SOURCE UNAVAILABLE — the frames service could not be reached for ${site.radarId} ${product.toUpperCase()}. Check the connection, then retry or choose another site.`);
          setLiveOnly(false);
          return;
        }
      }

      setLiveOnly(Boolean(playbackActive && !archiveAvailable));

      // Pre-compute the Level II fallback URL (NOAA AWS S3, reachable when
      // IEM is not). Stored in a ref so the tile error handler can switch
      // to it without re-running this effect.
      const l2Url = buildLevel2TileUrl(product, tilt);
      if (l2Url) level2TileUrlRef.current = l2Url;

      // Phase 37E: fall back to Level II tiles when IEM is unreachable.
      // IEM tile URLs contain mesonet.agron.iastate.edu; if that host is
      // down the radar appears broken even though the API returns 200.
      if (level2FallbackActive && level2TileUrlRef.current) {
        tileUrl = level2TileUrlRef.current;
      }

      if (!tileUrl) return;

      // Phase 21A: only arm the ingest notice when the tiles actually change,
      // so a cached re-render never flashes a spinner.
      if (!isSatelliteMode && tileUrl !== prevTileUrlRef.current) {
        setRadarIngestFirst(!drawnSitesRef.current.has(site.radarId));
        setRadarIngestLoading(true);
      }

      const scanKey = pendingScanKeyRef.current;
      const scanContext = `${product}|${site.radarId}|${tilt}`;
      const sameContext = scanContext === lastScanContextRef.current;
      const hasNewVerifiedScan = Boolean(scanKey && sameContext && scanKey !== lastScanKeyRef.current);
      if (tileUrl !== prevTileUrlRef.current && hasNewVerifiedScan && prevTileUrlRef.current && fastScanEnabled) {
        if (startReveal(map, prevTileUrlRef.current)) {
          onNewScan?.({
            latencySec: 0,
            timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
            site: site.radarId,
          });
          // Quiet weather must stay quiet: only notify when a warning,
          // emergency, or a detected circulation is present.
          if (hasActiveWeather(alertFeaturesRef.current, rotationAnalysisRef.current)) {
            setScanNotice({
              scanTime: verifiedScanTime || new Date().toISOString(),
              site: site.radarId,
              token: Date.now(),
            });
          }
        }
      }
      if (scanKey) {
        lastScanKeyRef.current = scanKey;
        lastScanContextRef.current = scanContext;
      }
      prevTileUrlRef.current = tileUrl;
      pendingScanKeyRef.current = '';

      // New/changed source: clear prior banner state and that source's error
      // so a genuinely unavailable product still reports its own failure.
      rasterTileErrorsRef.current.delete(rasterSourceId);
      if (tileErrorTimerRef.current) {
        clearTimeout(tileErrorTimerRef.current);
        tileErrorTimerRef.current = null;
      }
      setTileError(null);

      const existingSource = map.getSource(rasterSourceId) as any;
      // Phase 27 readability: insert the radar raster BELOW the first basemap
      // label (symbol) layer so roads/city labels stay readable over radar
      // returns. Warnings were added after the style, so they remain above
      // the radar automatically. (Previously radar sat above labels.)
      const firstLabelId = (map.getStyle()?.layers || []).find((layer: any) => layer.type === 'symbol')?.id;
      const beforeId = firstLabelId ?? (map.getLayer(WARNINGS_FILL_ID) ? WARNINGS_FILL_ID : undefined);

      const renderConfig = getRadarRasterRenderConfig({ mode, product, smoothing: smoothingRef.current, radarFade: radarFadeRef.current });
      const usesWmsBbox = tileUrl.includes('{bbox-epsg-3857}');
      const rasterPaint: any = {
        'raster-opacity': radarOpacity,
        'raster-fade-duration': renderConfig.rasterFadeDuration,
        // Product-aware resampling inspired by Supercell-Wx view/render separation:
        // nearest for radar gates, linear for satellite imagery.
        'raster-resampling': renderConfig.rasterResampling,
        'raster-saturation': isSatelliteMode ? 0.18 : 0,
        'raster-contrast': isSatelliteMode ? 0.18 : 0,
        'raster-brightness-min': isSatelliteMode ? 0.02 : 0,
        'raster-brightness-max': isSatelliteMode ? 1 : 1,
      };

      const currentScheme = (existingSource as any)?.scheme || (existingSource as any)?.tileScheme;
      // setTiles only swaps tile URLs. GOES bounds/maxzoom are source options,
      // so a sector change needs a new raster source to take effect.
      const satelliteConfigChanged = isSatelliteMode && satelliteSourceConfigRef.current !== satelliteSourceConfig;
      // Phase 21D: a changed tile template must rebuild the source. Measured
      // defect: calling setTiles() with a different URL updated the template but
      // MapLibre kept serving the already-loaded tiles, so after a site switch
      // the radar silently kept drawing the previous site's radar (0 tile
      // requests for the new site, pinned by the DOM check in
      // scripts/test-phase21d-performance.mjs).
      const existingTiles = (existingSource as any)?.tiles?.[0] ?? null;
      const templateChanged = existingTiles !== null && existingTiles !== tileUrl;
      const needsRebuild = !existingSource || typeof existingSource.setTiles !== 'function' || (usesWmsBbox && currentScheme !== 'tms') || satelliteConfigChanged || templateChanged;

      if (!needsRebuild && existingSource && typeof existingSource.setTiles === 'function') {
        // Switch raster tiles without rebuilding the map or tearing down layers.
        existingSource.setTiles([tileUrl]);
        activeTileTemplateRef.current = tileUrl;
        if (!map.getLayer(rasterLayerId)) {
          map.addLayer(
            {
              id: rasterLayerId,
              type: 'raster',
              source: rasterSourceId,
              paint: rasterPaint,
            },
            beforeId
          );
        } else {
          map.setPaintProperty(rasterLayerId, 'raster-opacity', rasterPaint['raster-opacity']);
          map.setPaintProperty(rasterLayerId, 'raster-resampling', rasterPaint['raster-resampling']);
          map.setPaintProperty(rasterLayerId, 'raster-fade-duration', rasterPaint['raster-fade-duration']);
          map.setPaintProperty(rasterLayerId, 'raster-saturation', rasterPaint['raster-saturation']);
          map.setPaintProperty(rasterLayerId, 'raster-contrast', rasterPaint['raster-contrast']);
          map.setPaintProperty(rasterLayerId, 'raster-brightness-min', rasterPaint['raster-brightness-min']);
          map.setPaintProperty(rasterLayerId, 'raster-brightness-max', rasterPaint['raster-brightness-max']);
        }
      } else {
        if (map.getLayer(rasterLayerId)) map.removeLayer(rasterLayerId);
        if (map.getSource(rasterSourceId)) map.removeSource(rasterSourceId);

        const source: any = {
          type: 'raster',
          tiles: [tileUrl],
          tileSize: renderConfig.tileSize,
        };
        // NCEP opengeo proxy uses WMS 1.1.1 EPSG:3857 {bbox-epsg-3857}.
        if (!usesWmsBbox) source.scheme = 'xyz';
        if (typeof renderConfig.maxzoom === 'number') source.maxzoom = renderConfig.maxzoom;
        if (isSatelliteMode && typeof satelliteMaxzoom === 'number') source.maxzoom = satelliteMaxzoom;
        if (isSatelliteMode && satelliteBounds) source.bounds = satelliteBounds;

        map.addSource(rasterSourceId, source);
        satelliteSourceConfigRef.current = isSatelliteMode ? satelliteSourceConfig : '';
        activeTileTemplateRef.current = tileUrl;

        map.addLayer(
          {
            id: rasterLayerId,
            type: 'raster',
            source: rasterSourceId,
            paint: rasterPaint,
          },
          beforeId
        );
      }
    },
    [mode, product, compositeSource, tilt, maxRefWindow, site.radarId, radarOpacity, fastScanEnabled, onNewScan, playbackIndex, playbackActive, startReveal, satelliteSelection?.bird, satelliteSelection?.sector, satelliteSelection?.productId]
  );

  // Optional satellite overlay on the radar/composite workflows. It never
  // replaces the base product and never renders an unverified tile URL.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    // Optional satellite overlay on the radar/composite workflows. It never
    // replaces the base product and never renders an unverified tile URL.
    const enabled = showSatelliteOverlay && mode !== 'Satellite' && !crossSectionMode;
    if (!enabled) {
      if (map.getLayer(SATELLITE_OVERLAY_LAYER_ID)) map.removeLayer(SATELLITE_OVERLAY_LAYER_ID);
      if (map.getSource(SATELLITE_OVERLAY_SOURCE_ID)) map.removeSource(SATELLITE_OVERLAY_SOURCE_ID);
      satOverlayConfigRef.current = '';
      return;
    }
    const sel = normalizeSatelliteSelection(satelliteSelection);
    const sat = getSatelliteTileUrl(sel);
    if (!sat.url) return;
    const bounds = getSatelliteTileBounds(sel.sector);
    const maxzoom = getSatelliteTileMaxzoom(sel.sector, sel.productId);
    const config = JSON.stringify({ url: sat.url, bounds, maxzoom });
    if (satOverlayConfigRef.current !== config) {
      if (map.getLayer(SATELLITE_OVERLAY_LAYER_ID)) map.removeLayer(SATELLITE_OVERLAY_LAYER_ID);
      if (map.getSource(SATELLITE_OVERLAY_SOURCE_ID)) map.removeSource(SATELLITE_OVERLAY_SOURCE_ID);
      const source: any = { type: 'raster', tiles: [sat.url], tileSize: 256 };
      if (bounds) source.bounds = bounds;
      if (typeof maxzoom === 'number') source.maxzoom = maxzoom;
      map.addSource(SATELLITE_OVERLAY_SOURCE_ID, source);
      const before = map.getLayer(WARNINGS_FILL_ID) ? WARNINGS_FILL_ID : undefined;
      map.addLayer(
        { id: SATELLITE_OVERLAY_LAYER_ID, type: 'raster', source: SATELLITE_OVERLAY_SOURCE_ID, paint: { 'raster-opacity': 0, 'raster-resampling': 'linear', 'raster-fade-duration': 0 } },
        before
      );
      satOverlayConfigRef.current = config;
    }
    if (map.getLayer(SATELLITE_OVERLAY_LAYER_ID)) {
      map.setPaintProperty(SATELLITE_OVERLAY_LAYER_ID, 'raster-opacity', Math.max(0, Math.min(1, satelliteOverlayOpacity / 100)));
    }
  }, [mapReady, mode, showSatelliteOverlay, satelliteOverlayOpacity, satelliteSelection?.bird, satelliteSelection?.sector, satelliteSelection?.productId, crossSectionMode]);

  /**
   * Live MRMS rotation-track overlay. This uses the existing verified
   * RotationTrack30min raster route only. It is a rolling 30-minute grid
   * maximum: no track objects, mesocyclone IDs, or temporal history are
   * synthesized. When the rotation grid is the base product, no duplicate
   * overlay is added.
   */
  const updateRotationTracks = useCallback(async (map: MapLibreMap) => {
    if (!rotationOverlayEnabled) {
      if (map.getLayer(ROTATION_LAYER_ID)) map.removeLayer(ROTATION_LAYER_ID);
      if (map.getSource(ROTATION_SOURCE_ID)) map.removeSource(ROTATION_SOURCE_ID);
      return;
    }

    const tileUrl = '/api/radar/mrms-tile?product=rotation_tracks&z={z}&x={x}&y={y}';
    const beforeId = map.getLayer(WARNINGS_FILL_ID) ? WARNINGS_FILL_ID : undefined;
    const existing = map.getSource(ROTATION_SOURCE_ID) as any;
    if (existing && typeof existing.setTiles === 'function') {
      existing.setTiles([tileUrl]);
    } else {
      if (map.getLayer(ROTATION_LAYER_ID)) map.removeLayer(ROTATION_LAYER_ID);
      if (existing) map.removeSource(ROTATION_SOURCE_ID);
      map.addSource(ROTATION_SOURCE_ID, {
        type: 'raster',
        tiles: [tileUrl],
        tileSize: 256,
        scheme: 'xyz',
      });
    }
    if (!map.getLayer(ROTATION_LAYER_ID)) {
      map.addLayer(
        {
          id: ROTATION_LAYER_ID,
          type: 'raster',
          source: ROTATION_SOURCE_ID,
          paint: {
            'raster-opacity': 0.62,
            'raster-resampling': 'nearest',
            'raster-fade-duration': 0,
          },
        },
        beforeId
      );
    }

    try {
      // Probe the same endpoint once to verify the live grid is reachable.
      // MapLibre fetches visible tiles directly; no duplicate status card is
      // rendered for this probe.
      const probe = await fetch('/api/radar/mrms-tile?product=rotation_tracks&z=0&x=0&y=0', { cache: 'no-store', signal: AbortSignal.timeout(20_000) });
      if (!probe.ok) throw new Error(`HTTP ${probe.status}`);
    } catch {
      if (map.getLayer(ROTATION_LAYER_ID)) map.removeLayer(ROTATION_LAYER_ID);
      if (map.getSource(ROTATION_SOURCE_ID)) map.removeSource(ROTATION_SOURCE_ID);
    }
  }, [rotationOverlayEnabled]);

  /**
   * Deterministic rotation detection overlay. This is separate from the MRMS
   * rolling rotation-track raster: it renders measured Level II couplet and
   * NROT-style diagnostics passed down from storm analysis, with explanation.
   */
  const removeRotationMarkers = useCallback((map: MapLibreMap) => {
    [
      ROTATION_MARKER_LABEL_ID,
      ROTATION_MARKER_TRACK_LAYER_ID,
      ROTATION_MARKER_RING_LINE_ID,
      ROTATION_MARKER_RING_FILL_ID,
      ROTATION_MARKER_CIRCLE_ID,
      ROTATION_MARKER_HALO_ID,
    ].forEach((id) => { if (map.getLayer(id)) map.removeLayer(id); });
    [ROTATION_MARKER_SOURCE_ID, ROTATION_MARKER_RING_SOURCE_ID, ROTATION_MARKER_TRACK_SOURCE_ID].forEach((id) => {
      if (map.getSource(id)) map.removeSource(id);
    });
    rotationMarkerHandlersBoundRef.current = false;
  }, []);

  const updateRotationMarkers = useCallback((map: MapLibreMap) => {
    const detection = asRotationDetection(rotationAnalysis);
    if (!detection || !detection.available) {
      removeRotationMarkers(map);
      return;
    }

    const geojson = rotationMarkersGeoJson(detection);
    const pointSource = map.getSource(ROTATION_MARKER_SOURCE_ID) as maplibregl.GeoJSONSource | undefined;
    const ringSource = map.getSource(ROTATION_MARKER_RING_SOURCE_ID) as maplibregl.GeoJSONSource | undefined;
    const trackSource = map.getSource(ROTATION_MARKER_TRACK_SOURCE_ID) as maplibregl.GeoJSONSource | undefined;

    if (pointSource && ringSource && trackSource) {
      pointSource.setData(geojson.points as any);
      ringSource.setData(geojson.rings as any);
      trackSource.setData(geojson.tracks as any);
    } else {
      map.addSource(ROTATION_MARKER_SOURCE_ID, { type: 'geojson', data: geojson.points as any });
      map.addSource(ROTATION_MARKER_RING_SOURCE_ID, { type: 'geojson', data: geojson.rings as any });
      map.addSource(ROTATION_MARKER_TRACK_SOURCE_ID, { type: 'geojson', data: geojson.tracks as any });

      const beforeId =
        map.getLayer(MCD_FILL_ID) ? MCD_FILL_ID :
        map.getLayer(WARNINGS_FILL_ID) ? WARNINGS_FILL_ID :
        undefined;

      map.addLayer({
        id: ROTATION_MARKER_RING_FILL_ID,
        type: 'fill',
        source: ROTATION_MARKER_RING_SOURCE_ID,
        paint: {
          'fill-color': [
            'match',
            ['get', 'classification'],
            'INTENSE', '#7f1d1d',
            'STRONG', '#dc2626',
            'DEVELOPING', '#f59e0b',
            '#eab308',
          ],
          'fill-opacity': 0.16,
        },
      }, beforeId);

      map.addLayer({
        id: ROTATION_MARKER_RING_LINE_ID,
        type: 'line',
        source: ROTATION_MARKER_RING_SOURCE_ID,
        paint: {
          'line-color': [
            'match',
            ['get', 'classification'],
            'INTENSE', '#fca5a5',
            'STRONG', '#f87171',
            'DEVELOPING', '#fbbf24',
            '#facc15',
          ],
          'line-width': 2,
          'line-opacity': 0.95,
        },
      }, beforeId);

      map.addLayer({
        id: ROTATION_MARKER_TRACK_LAYER_ID,
        type: 'line',
        source: ROTATION_MARKER_TRACK_SOURCE_ID,
        paint: {
          'line-color': '#fca5a5',
          'line-width': 2,
          'line-opacity': 0.7,
          'line-dasharray': [2, 2],
        },
      }, beforeId);

      map.addLayer({
        id: ROTATION_MARKER_HALO_ID,
        type: 'circle',
        source: ROTATION_MARKER_SOURCE_ID,
        paint: {
          'circle-radius': 16,
          'circle-color': '#fca5a5',
          'circle-opacity': 0.16,
          'circle-blur': 0.85,
        },
      }, beforeId);

      map.addLayer({
        id: ROTATION_MARKER_CIRCLE_ID,
        type: 'circle',
        source: ROTATION_MARKER_SOURCE_ID,
        paint: {
          'circle-radius': 6,
          'circle-color': [
            'match',
            ['get', 'classification'],
            'INTENSE', '#7f1d1d',
            'STRONG', '#dc2626',
            'DEVELOPING', '#f59e0b',
            '#eab308',
          ],
          'circle-opacity': 0.95,
          'circle-stroke-width': 1.6,
          'circle-stroke-color': '#fff7ed',
        },
      }, beforeId);

      map.addLayer({
        id: ROTATION_MARKER_LABEL_ID,
        type: 'symbol',
        source: ROTATION_MARKER_SOURCE_ID,
        layout: {
          'text-field': ['get', 'label'],
          'text-font': ['Noto Sans Bold'],
          'text-size': 10,
          'text-offset': [0, 1.3],
          'text-anchor': 'top',
          'text-allow-overlap': true,
          'text-ignore-placement': true,
        },
        paint: {
          'text-color': [
            'match',
            ['get', 'classification'],
            'INTENSE', '#fecaca',
            'STRONG', '#fca5a5',
            'DEVELOPING', '#fcd34d',
            '#fde047',
          ],
          'text-halo-color': '#020617',
          'text-halo-width': 1.4,
        },
      }, beforeId);
    }
  }, [rotationAnalysis, removeRotationMarkers]);

  const openRotationPopup = useCallback((map: MapLibreMap, event: any, props: any) => {
    const marker = (rotationAnalysis?.markers || []).find((item: any) => item.id === props?.id)
      || (rotationAnalysis?.markers || []).find((item: any) => item.classification === props?.classification);
    if (!marker) return;
    const metric = (value: number | null, unit: string) => value === null || value === undefined ? 'DATA UNAVAILABLE' : `${value.toFixed(unit === 's⁻¹' ? 5 : 1)} ${unit}`;
    new maplibregl.Popup({ closeButton: true, offset: 12, maxWidth: '320px', className: 'mv-rotation-popup' })
      .setLngLat(event.lngLat)
      .setHTML(
        `<div style="font-family:system-ui;padding:10px;background:#0f172a;color:#e2e8f0;border-radius:10px;max-width:300px;border:1px solid #475569;line-height:1.45;">
          <div style="display:inline-block;background:#dc2626;color:#fff;padding:2px 8px;border-radius:999px;font-size:10px;font-weight:900;letter-spacing:0.04em;">LEVEL ${marker.level} · ${escapeHtml(marker.classification)} ROTATION</div>
          <div style="font-size:13px;font-weight:800;margin-top:6px;">${escapeHtml(marker.analyte === 'circulation' ? 'Detected circulation' : marker.analyte)}</div>
          <div style="font-size:11px;margin-top:6px;">
            <div><strong>Strength:</strong> ${marker.strength}/100</div>
            <div><strong>Confidence:</strong> ${escapeHtml(marker.confidence)} (${marker.confidenceScore})</div>
            <div><strong>Trend:</strong> ${escapeHtml(marker.trend)}${marker.trendDelta === null ? '' : ` (${marker.trendDelta > 0 ? '+' : ''}${marker.trendDelta})`}</div>
          </div>
          <div style="font-size:10px;color:#cbd5e1;margin-top:6px;">
            <div>Velocity delta: ${metric(marker.metrics.velocityDeltaKt, 'kt')}</div>
            <div>Max rotation (NROT-style): ${metric(marker.metrics.normalizedRotation, 'unitless')}</div>
            <div>Azimuthal shear: ${metric(marker.metrics.azimuthalShearS1, 's⁻¹')}</div>
            <div>Gate-to-gate shear: ${metric(marker.metrics.gateToGateShearS1, 's⁻¹')}</div>
            <div>Storm-relative: ${metric(marker.metrics.stormRelativeVelocityKt, 'kt')}</div>
          </div>
          <div style="font-size:10px;color:#fca5a5;margin-top:6px;">${escapeHtml(marker.whyFlagged.join(' '))}</div>
          <div style="font-size:9px;color:#94a3b8;margin-top:6px;">${escapeHtml(marker.disclaimer)}</div>
        </div>`
      )
      .addTo(map);
  }, [rotationAnalysis]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    updateRotationMarkers(map);

    if (map.getLayer(ROTATION_MARKER_CIRCLE_ID) && !rotationMarkerHandlersBoundRef.current) {
      rotationMarkerHandlersBoundRef.current = true;
      const open = (event: any) => {
        const props = event.features?.[0]?.properties;
        if (!props) return;
        openRotationPopup(map, event, props);
      };
      [ROTATION_MARKER_HALO_ID, ROTATION_MARKER_CIRCLE_ID, ROTATION_MARKER_RING_FILL_ID, ROTATION_MARKER_RING_LINE_ID].forEach((layerId) => {
        if (!map.getLayer(layerId)) return;
        map.on('click', layerId, open);
        map.on('mouseenter', layerId, () => { map.getCanvas().style.cursor = 'pointer'; });
        map.on('mouseleave', layerId, () => { map.getCanvas().style.cursor = ''; });
      });
    }

    return () => {
      removeRotationMarkers(map);
    };
  }, [mapReady, rotationAnalysis, updateRotationMarkers, openRotationPopup, removeRotationMarkers]);

  // Optional subtle pulse animation. It only changes opacity/blur; it never
  // changes detection values and never implies increasing tornado threat.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady || !rotationAnalysis) return;
    if (!map.getLayer(ROTATION_MARKER_HALO_ID)) return;
    let phase = 0;
    const timer = setInterval(() => {
      if (!map.getLayer(ROTATION_MARKER_HALO_ID)) return;
      if (!isPageVisible()) return;
      phase = phase === 0 ? 1 : 0;
      const opacity = phase === 0 ? 0.14 : 0.24;
      const radius = phase === 0 ? 14 : 20;
      map.setPaintProperty(ROTATION_MARKER_HALO_ID, 'circle-opacity', opacity);
      map.setPaintProperty(ROTATION_MARKER_HALO_ID, 'circle-radius', radius);
      map.setPaintProperty(ROTATION_MARKER_HALO_ID, 'circle-blur', phase === 0 ? 0.9 : 0.6);
    }, 1100);
    return () => clearInterval(timer);
  }, [mapReady, rotationAnalysis]);

  const updateRangeRings = useCallback((map: MapLibreMap, lat: number, lon: number) => {
    const geojson = makeRangeRings(lat, lon);
    const source = map.getSource(RINGS_SOURCE_ID) as maplibregl.GeoJSONSource | undefined;

    if (source) {
      source.setData(geojson as any);
    } else {
      map.addSource(RINGS_SOURCE_ID, { type: 'geojson', data: geojson as any });

      map.addLayer({
        id: RINGS_LAYER_ID,
        type: 'line',
        source: RINGS_SOURCE_ID,
        filter: ['==', '$type', 'LineString'],
        paint: {
          'line-color': '#38bdf8',
          'line-width': 1.2,
          'line-dasharray': [4, 4],
          'line-opacity': 0.65,
        },
      });

      map.addLayer({
        id: RINGS_LABEL_ID,
        type: 'symbol',
        source: RINGS_SOURCE_ID,
        filter: ['==', '$type', 'Point'],
        layout: {
          'text-field': ['get', 'label'],
          'text-size': 10,
          'text-offset': [0, -1],
          'text-anchor': 'bottom',
        },
        paint: {
          'text-color': '#38bdf8',
          'text-halo-color': '#020617',
          'text-halo-width': 1.5,
        },
      });
    }
  }, []);

  const clearTowerPills = useCallback(() => {
    towerPillMarkersRef.current.forEach((marker) => marker.remove());
    towerPillMarkersRef.current = [];
  }, []);

  const removeRangeRings = useCallback((map: MapLibreMap) => {
    if (map.getLayer(RINGS_LABEL_ID)) map.removeLayer(RINGS_LABEL_ID);
    if (map.getLayer(RINGS_LAYER_ID)) map.removeLayer(RINGS_LAYER_ID);
    if (map.getSource(RINGS_SOURCE_ID)) map.removeSource(RINGS_SOURCE_ID);
  }, []);

  const renderTowerPills = useCallback(
    (map: MapLibreMap) => {
      clearTowerPills();
      // Phase 31 national presence: radar tower sites always visible at every
      // zoom. Below zoom 5, show a representative sample (one per 4-degree
      // cell) instead of only the active site. From zoom 5, show all sites.
      // Never removes entire categories — density reduces, never hits zero.
      const pillZoom = map.getZoom();
      const pillOpacity = String(Math.min(1, Math.max(0.4, pillZoom - 3.5)));
      const activeSite = selectedRadarSiteRef.current;

      const sites = pillZoom < 5
        ? sampleSitesByGrid(RADAR_SITES, 4)
        : RADAR_SITES;

      sites.forEach((s) => {
        const isActive = s.id === activeSite || s.radarId === activeSite;
        const pill = document.createElement('div');
        pill.className = 'ww-radar-pill' + (isActive ? ' active' : '');
        pill.style.opacity = pillOpacity;
        // Compact pills at low zoom so markers don't bury labels; full size from zoom 7.
        if (pillZoom < 7) { pill.style.fontSize = '8px'; pill.style.padding = '2px 6px'; }
        pill.title = `${s.name} (${s.id})`;
        pill.innerHTML = `<span class="ww-dot"></span><span>${s.radarId}</span>`;
        pill.onclick = (e) => {
          e.stopPropagation();
          onSelectSiteRef.current?.(s.id);
        };
        // Hovering a tower pill is visible intent — warm that site's volume.
        pill.onmouseenter = () => onWarmSiteRef.current?.(s.id);

        const marker = new maplibregl.Marker({ element: pill })
          .setLngLat([s.lon, s.lat])
          .addTo(map);

        towerPillMarkersRef.current.push(marker);
      });
    },
    [clearTowerPills]
  );

  const removeSpotterLayers = useCallback((map: MapLibreMap) => {
    [SPOTTER_REPORT_LAYER_ID, SPOTTER_POSITION_LAYER_ID, SPOTTER_PULSE_LAYER_ID, SPOTTER_HALO_LAYER_ID, SPOTTER_TRAIL_LAYER_ID].forEach((id) => { if (map.getLayer(id)) map.removeLayer(id); });
    if (map.getSource(SPOTTER_TRAIL_SOURCE_ID)) map.removeSource(SPOTTER_TRAIL_SOURCE_ID);
    if (map.getSource(SPOTTER_SOURCE_ID)) map.removeSource(SPOTTER_SOURCE_ID);
  }, []);

  const removeReportLayers = useCallback((map: MapLibreMap) => {
    [REPORT_ICON_LAYER_ID, REPORT_POINT_LAYER_ID, REPORT_HALO_LAYER_ID].forEach((id) => { if (map.getLayer(id)) map.removeLayer(id); });
    if (map.getSource(REPORT_SOURCE_ID)) map.removeSource(REPORT_SOURCE_ID);
  }, []);

  const updateSpotters = useCallback(async (map: MapLibreMap) => {
    try {
      setSpotterStatus((prev) => ({ ...prev, state: 'loading' }));
      const data = await fetchSharedJson('/api/spotter?mode=all', 20_000);
      const meta = data?.meta ?? {};
      if (meta.available === false) {
        setSpotterStatus({ state: 'unavailable', positions: 0, reports: 0, message: (meta.notes && meta.notes[0]) || 'Spotter Network feeds unreachable' });
        return;
      }

      const all = Array.isArray(data?.features) ? data.features : [];
      const rawPositions = all.filter((f: any) => f?.properties?.kind === 'position');
      const reports = all.filter((f: any) => {
        const p = f?.properties || {};
        if (p.kind !== 'report') return false;
        const hazard = String(p.hazard || '').toLowerCase();
        if (hazard.includes('tornado')) return spotterFilters.tornado !== false;
        if (hazard.includes('funnel')) return spotterFilters.funnel !== false;
        if (hazard.includes('wall')) return spotterFilters.wallCloud !== false;
        if (hazard.includes('hail')) return spotterFilters.hail !== false;
        if (hazard.includes('wind')) return spotterFilters.wind !== false;
        if (hazard.includes('flood')) return spotterFilters.flooding !== false;
        return true;
      });

      // The public Spotter Network position feed does not publish a speed or
      // movement field. Derive the state from consecutive real position fixes
      // held in memory. Movement history also feeds the optional trail layer.
      const nowMs = Date.now();
      const history = spotterHistoryRef.current;

      const enrichedPositions = rawPositions.map((feature: any) => {
        const props = feature?.properties || {};
        const coords = feature?.geometry?.coordinates;
        if (!Array.isArray(coords) || coords.length < 2) return feature;

        const lon = Number(coords[0]);
        const lat = Number(coords[1]);
        if (!Number.isFinite(lon) || !Number.isFinite(lat)) return feature;

        const id = String(props.id || `${lat.toFixed(5)},${lon.toFixed(5)}`);
        const feedTime = typeof props.timeIso === 'string' ? Date.parse(props.timeIso) : NaN;
        const timeMs = Number.isFinite(feedTime) ? feedTime : nowMs;

        let track = history.get(id) || [];
        const previousObservation = track[track.length - 1];
        if (previousObservation && previousObservation.timeMs === timeMs) {
          previousObservation.lon = lon;
          previousObservation.lat = lat;
        } else {
          track.push({ lon, lat, timeMs });
        }
        track = track.filter((obs) => nowMs - obs.timeMs <= SPOTTER_HISTORY_WINDOW_MS);
        if (!track.length) track = [{ lon, lat, timeMs }];
        history.set(id, track);

        let speedMph: number | null = null;
        let movementKnown = false;
        if (track.length >= 2) {
          const previous = track[track.length - 2];
          const latest = track[track.length - 1];
          const minutes = (latest.timeMs - previous.timeMs) / 60000;
          if (minutes >= 0.25) {
            speedMph =
              Math.round(
                (distanceMiles(previous.lat, previous.lon, latest.lat, latest.lon) / (minutes / 60)) * 10
              ) / 10;
            movementKnown = true;
          }
        }

        // Small threshold filters GPS jitter while still catching real movement.
        const mobile = movementKnown && speedMph !== null && speedMph > 0.5;
        let movement = 'MOVEMENT UNKNOWN';
        if (movementKnown && speedMph !== null) {
          movement = mobile ? `MOBILE · ${speedMph.toFixed(1)} mph` : 'STATIONARY';
        }

        return {
          ...feature,
          properties: { ...props, id, mobile, movementKnown, speedMph, movement },
        };
      });

      history.forEach((track, id) => {
        const fresh = track.filter((obs) => nowMs - obs.timeMs <= SPOTTER_HISTORY_WINDOW_MS);
        if (fresh.length) history.set(id, fresh);
        else history.delete(id);
      });

      const mobileIds = new Set(
        enrichedPositions
          .filter((f: any) => f?.properties?.mobile === true)
          .map((f: any) => String(f.properties.id))
      );
      const trailFeatures: any[] = [];
      history.forEach((track, id) => {
        if (!mobileIds.has(id) || track.length < 2) return;
        trailFeatures.push({
          type: 'Feature',
          geometry: { type: 'LineString', coordinates: track.map((obs) => [obs.lon, obs.lat]) },
          properties: { id },
        });
      });

      const posGeo = { type: 'FeatureCollection' as const, features: enrichedPositions };
      const trailGeo = { type: 'FeatureCollection' as const, features: trailFeatures };
      const repGeo = { type: 'FeatureCollection' as const, features: reports };

      const warningsBefore = map.getLayer(WARNINGS_FILL_ID) ? WARNINGS_FILL_ID : undefined;

      // Reports layer (events) - above radar, below warnings
      if (showSpotterReportsRef.current) {
        let repSrc = map.getSource(REPORT_SOURCE_ID) as maplibregl.GeoJSONSource | undefined;
        if (!repSrc) {
          console.warn('[RadarMap] setData guard: source missing, creating', REPORT_SOURCE_ID, REPORT_POINT_LAYER_ID);
          map.addSource(REPORT_SOURCE_ID, { type: 'geojson', data: { type: 'FeatureCollection', features: sampleReports(reports, map.getZoom()) } });
          // Halo — faint red glow behind each report, visible from national zoom
          map.addLayer({ id: REPORT_HALO_LAYER_ID, type: 'circle', minzoom: 0, source: REPORT_SOURCE_ID, paint: { 'circle-radius': 12, 'circle-color': '#ef4444', 'circle-opacity': ['interpolate', ['linear'], ['zoom'], 3.5, 0.15, 5.5, 0.14], 'circle-blur': 0.5 } }, warningsBefore);
          // Point circles — individual reports, never clustered
          map.addLayer({ id: REPORT_POINT_LAYER_ID, type: 'circle', minzoom: 0, source: REPORT_SOURCE_ID, paint: { 'circle-radius': ['interpolate', ['linear'], ['zoom'], 3.5, 3, 5.5, 5, 7, 8], 'circle-opacity': ['interpolate', ['linear'], ['zoom'], 3.5, 0.4, 5.5, 0.7, 7, 1], 'circle-color': ['match', ['get', 'hazard'], 'Tornado', '#dc2626', 'Funnel Cloud', '#f97316', 'Wall Cloud', '#f59e0b', 'Hail', '#22c55e', 'Wind', '#eab308', 'Flooding', '#3b82f6', '#a855f7'], 'circle-stroke-width': 1.5, 'circle-stroke-color': '#ffffff' } }, warningsBefore);
          // Hazard icons — fade in from zoom 3.5, full at 6.5+
          map.addLayer({ id: REPORT_ICON_LAYER_ID, type: 'symbol', minzoom: 0, source: REPORT_SOURCE_ID, layout: { 'text-field': ['match', ['get', 'hazard'], 'Tornado', '🌪', 'Funnel Cloud', '🌪', 'Wall Cloud', '🧱', 'Hail', '🧊', 'Wind', '💨', 'Flooding', '🌊', '⚠'], 'text-size': ['interpolate', ['linear'], ['zoom'], 3.5, 8, 7, 10], 'text-allow-overlap': true, 'text-ignore-placement': true }, paint: { 'text-color': '#ffffff', 'text-opacity': ['interpolate', ['linear'], ['zoom'], 3.5, 0.3, 5.5, 1], 'text-halo-color': 'rgba(0,0,0,0.5)', 'text-halo-width': 0.5 } }, warningsBefore);
          repSrc = map.getSource(REPORT_SOURCE_ID) as maplibregl.GeoJSONSource;
        }
        if (!repSrc) {
          console.error('[RadarMap] setData guard: failed to obtain source', REPORT_SOURCE_ID, REPORT_POINT_LAYER_ID);
        } else {
          // Resample on zoom: always show real reports, never count bubbles.
          const sampled = sampleReports(reports, map.getZoom());
          repSrc.setData({ type: 'FeatureCollection', features: sampled } as any);
          if (!map.getLayer(REPORT_ICON_LAYER_ID) && map.getLayer(REPORT_POINT_LAYER_ID)) {
            map.addLayer({ id: REPORT_ICON_LAYER_ID, type: 'symbol', minzoom: 5.5, source: REPORT_SOURCE_ID, layout: { 'text-field': ['match', ['get', 'hazard'], 'Tornado', '🌪', 'Funnel Cloud', '🌪', 'Wall Cloud', '🧱', 'Hail', '🧊', 'Wind', '💨', 'Flooding', '🌊', '⚠'], 'text-size': 10, 'text-allow-overlap': true, 'text-ignore-placement': true }, paint: { 'text-color': '#ffffff', 'text-opacity': ['interpolate', ['linear'], ['zoom'], 5.5, 0, 6.5, 1], 'text-halo-color': 'rgba(0,0,0,0.5)', 'text-halo-width': 0.5 } }, warningsBefore);
          }
          // Re-sample when zoom changes so density adjusts smoothly
          map.on('zoom', () => {
            try {
              const sampled = sampleReports(reports, map.getZoom());
              repSrc.setData({ type: 'FeatureCollection', features: sampled } as any);
            } catch (err) {
              console.error('[RadarMap] setData failed for source', REPORT_SOURCE_ID, REPORT_POINT_LAYER_ID, err);
            }
          });
        }
      } else {
        removeReportLayers(map);
      }

      // Spotters layer (people) - below reports, above radar. No clustering:
      // every spotter stays an individual marker at every zoom level.
      if (showSpottersRef.current) {
        const reportLayerBefore = map.getLayer(REPORT_HALO_LAYER_ID) ? REPORT_HALO_LAYER_ID : warningsBefore;
        const posSrc = map.getSource(SPOTTER_SOURCE_ID) as maplibregl.GeoJSONSource | undefined;
        if (posSrc) {
          posSrc.setData(posGeo as any);
          const trailSrc = map.getSource(SPOTTER_TRAIL_SOURCE_ID) as maplibregl.GeoJSONSource | undefined;
          if (trailSrc) trailSrc.setData(trailGeo as any);
        } else {
          // Faint 30-minute movement trail for mobile spotters only. The
          // public feed has no track endpoint, so this is accumulated from
          // successive real position fixes while the app is open.
          map.addSource(SPOTTER_TRAIL_SOURCE_ID, { type: 'geojson', data: trailGeo as any });
          map.addLayer(
            {
              id: SPOTTER_TRAIL_LAYER_ID,
              type: 'line',
              minzoom: 0,
              source: SPOTTER_TRAIL_SOURCE_ID,
              layout: { 'line-cap': 'round', 'line-join': 'round' },
              paint: {
                'line-color': '#ef4444',
                'line-width': 1.4,
                'line-opacity': 0.22,
                'line-dasharray': [2, 2],
              },
            },
            reportLayerBefore
          );

          map.addSource(SPOTTER_SOURCE_ID, { type: 'geojson', data: posGeo as any });
          map.addLayer(
            {
              id: SPOTTER_HALO_LAYER_ID,
              type: 'circle',
              minzoom: 0,
              source: SPOTTER_SOURCE_ID,
              paint: {
                'circle-radius': ['case', ['==', ['get', 'mobile'], true], 11, 7],
                'circle-color': '#ef4444',
                'circle-opacity': ['*', ['interpolate', ['linear'], ['zoom'], 3.5, 0.4, 5.5, 1], ['case', ['==', ['get', 'mobile'], true], 0.6, 0.3]],
                'circle-blur': 0.8,
              },
            },
            reportLayerBefore
          );
          map.addLayer(
            {
              id: SPOTTER_PULSE_LAYER_ID,
              type: 'circle',
              minzoom: 0,
              source: SPOTTER_SOURCE_ID,
              filter: ['==', ['get', 'mobile'], true],
              paint: {
                'circle-radius': 10,
                'circle-color': 'rgba(255, 45, 45, 0.3)',
                'circle-stroke-width': 2,
                'circle-stroke-color': '#ff3b3b',
                'circle-stroke-opacity': ['interpolate', ['linear'], ['zoom'], 3.5, 0.3, 5.5, 0.5],
              },
            },
            reportLayerBefore
          );
          map.addLayer(
            {
              id: SPOTTER_POSITION_LAYER_ID,
              type: 'circle',
              minzoom: 0,
              source: SPOTTER_SOURCE_ID,
              paint: {
                'circle-radius': ['case', ['==', ['get', 'mobile'], true], 5, 3.5],
                'circle-color': ['case', ['==', ['get', 'mobile'], true], '#ff1f1f', '#dc2626'],
                'circle-opacity': ['interpolate', ['linear'], ['zoom'], 3.5, 0.5, 5.5, 0.96],
                'circle-stroke-width': 1.25,
                'circle-stroke-color': '#ffffff',
              },
            },
            reportLayerBefore
          );
        }
      } else {
        removeSpotterLayers(map);
      }

      if (!reportHandlersBoundRef.current) {
        reportHandlersBoundRef.current = true;
        const openReportPopup = (e: any) => {
          const props = e.features?.[0]?.properties;
          if (!props) return;
          const when = props.timeIso ? new Date(props.timeIso).toISOString().replace('T', ' ').slice(0, 16) + 'Z' : 'Unavailable';
          const age = typeof props.ageMinutes === 'number' && props.ageMinutes >= 0 ? `${props.ageMinutes}m` : 'N/A';
          const coords = e.features?.[0]?.geometry?.coordinates;
          const lon = Array.isArray(coords) ? Number(coords[0]) : NaN;
          const lat = Array.isArray(coords) ? Number(coords[1]) : NaN;
          const hasCoords = Number.isFinite(lat) && Number.isFinite(lon);
          let distanceText = 'Unavailable';
          if (hasCoords && Number.isFinite(site?.lat) && Number.isFinite(site?.lon)) {
            const toRad = (d: number) => (d * Math.PI) / 180;
            const dLat = toRad(lat - site.lat);
            const dLon = toRad(lon - site.lon);
            const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(site.lat)) * Math.cos(toRad(lat)) * Math.sin(dLon / 2) ** 2;
            const km = 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
            distanceText = `${(km * 0.621371).toFixed(1)} mi`;
          }
          const name = escapeHtml(props.name || 'Spotter');
          const reportType = escapeHtml(props.reportType || props.hazard || 'Report');
          const remarks = props.notes ? escapeHtml(props.notes) : 'No remarks provided.';
          const rawUrl = typeof props.url === 'string' ? props.url : '';
          const safeUrl = /^https:\/\/(www\.)?spotternetwork\.org\//i.test(rawUrl) || /^https:\/\/mesonet\.agron\.iastate\.edu\//i.test(rawUrl) ? rawUrl : null;
          const sourceLabel = escapeHtml(props.source || props.network || 'Unknown');
          const linkLabel = /^https:\/\/(www\.)?spotternetwork\.org\//i.test(rawUrl) ? 'Spotter Network ↗' : /^https:\/\/mesonet\.agron\.iastate\.edu\//i.test(rawUrl) ? 'NWS/LSR ↗' : 'Source ↗';
          const link = safeUrl ? `<a href="${escapeHtml(safeUrl)}" target="_blank" rel="noopener noreferrer" style="font-size:10px;font-weight:700;color:#38bdf8;text-decoration:none;">${linkLabel}</a>` : '';
          const row = (label: string, value: string) => `<div style="display:flex;justify-content:space-between;gap:8px;padding:3px 0;border-top:1px solid #243244;font-size:10px;"><span style="color:#94a3b8;">${label}</span><span style="color:#e2e8f0;font-weight:600;text-align:right;">${value}</span></div>`;
          new maplibregl.Popup({ closeButton: true, offset: 10, maxWidth: '280px', className: 'mv-spotter-popup' })
            .setLngLat(e.lngLat)
            .setHTML(`<div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;background:#111827;color:#f8fafc;border-radius:10px;min-width:240px;max-width:280px;border:1px solid #334155;overflow:hidden;">
              <div style="background:#7f1d1d;padding:8px 10px;border-bottom:1px solid #334155;">
                <div style="font-size:9px;font-weight:900;letter-spacing:0.08em;color:#fecaca;text-transform:uppercase;">Report</div>
                <div style="font-size:13px;font-weight:800;color:#fff;line-height:1.2;margin-top:1px;">${reportType}</div>
                <div style="font-size:10px;color:#fee2e2;">${name}</div>
              </div>
              <div style="padding:8px 10px;">
                ${row('Time', escapeHtml(when))}
                ${row('Age', escapeHtml(age))}
                ${row('Source', sourceLabel)}
                ${row('Nearest Radar', escapeHtml(site?.radarId || 'Unavailable'))}
                ${row('Distance', escapeHtml(distanceText))}
                <div style="margin-top:6px;padding-top:6px;border-top:1px solid #243244;font-size:10px;color:#cbd5e1;line-height:1.35;max-height:72px;overflow:auto;">${remarks}</div>
                ${link ? `<div style="margin-top:6px;">${link}</div>` : ''}
              </div>
            </div>`)
            .addTo(map);
        };
        map.on('click', REPORT_POINT_LAYER_ID, openReportPopup);
        map.on('click', REPORT_ICON_LAYER_ID, openReportPopup);
        [REPORT_POINT_LAYER_ID, REPORT_ICON_LAYER_ID].forEach((id) => {
          map.on('mouseenter', id, () => { map.getCanvas().style.cursor = 'pointer'; });
          map.on('mouseleave', id, () => { map.getCanvas().style.cursor = ''; });
        });
      }

      if (!spotterHandlersBoundRef.current) {
        spotterHandlersBoundRef.current = true;
        const openSpotterPopup = (e: any) => {
          const props = e.features?.[0]?.properties;
          if (!props) return;
          const when = props.timeIso ? new Date(props.timeIso).toISOString().replace('T', ' ').slice(0, 16) + 'Z' : 'Unavailable';
          const age = typeof props.ageMinutes === 'number' && props.ageMinutes >= 0 ? `${props.ageMinutes}m` : 'N/A';
          const coords = e.features?.[0]?.geometry?.coordinates;
          const lon = Array.isArray(coords) ? Number(coords[0]) : NaN;
          const lat = Array.isArray(coords) ? Number(coords[1]) : NaN;
          const hasCoords = Number.isFinite(lat) && Number.isFinite(lon);
          let distanceText = 'Unavailable';
          if (hasCoords && Number.isFinite(site?.lat) && Number.isFinite(site?.lon)) {
            const toRad = (d: number) => (d * Math.PI) / 180;
            const dLat = toRad(lat - site.lat);
            const dLon = toRad(lon - site.lon);
            const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(site.lat)) * Math.cos(toRad(lat)) * Math.sin(dLon / 2) ** 2;
            const km = 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
            distanceText = `${(km * 0.621371).toFixed(1)} mi`;
          }
          const name = escapeHtml(props.name || 'Spotter');
          const spotterId = escapeHtml(props.id || 'Unavailable');
          const movementKnown = props.movementKnown === true;
          const isMobile = props.mobile === true;
          const rawSpeed = typeof props.speedMph === 'number' ? props.speedMph : Number(props.speedMph);
          const speedText = movementKnown && Number.isFinite(rawSpeed) ? `${rawSpeed.toFixed(1)} mph` : 'Unavailable';
          const movementStatus = movementKnown ? (isMobile ? 'MOBILE' : 'STATIONARY') : 'MOVEMENT UNKNOWN';
          const movementColor = !movementKnown ? '#94a3b8' : isMobile ? '#fca5a5' : '#cbd5e1';
          const row = (label: string, value: string) => `<div style="display:flex;justify-content:space-between;gap:8px;padding:3px 0;border-top:1px solid #243244;font-size:10px;"><span style="color:#94a3b8;">${label}</span><span style="color:#e2e8f0;font-weight:600;text-align:right;">${value}</span></div>`;
          new maplibregl.Popup({ closeButton: true, offset: 10, maxWidth: '260px', className: 'mv-spotter-popup' })
            .setLngLat(e.lngLat)
            .setHTML(`<div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;background:#111827;color:#f8fafc;border-radius:10px;min-width:220px;max-width:260px;border:1px solid #334155;overflow:hidden;">
              <div style="background:#1f2937;padding:8px 10px;border-bottom:1px solid #334155;">
                <div style="font-size:9px;font-weight:900;letter-spacing:0.08em;color:#93c5fd;text-transform:uppercase;">Spotter</div>
                <div style="font-size:13px;font-weight:800;color:#fff;line-height:1.2;margin-top:1px;">${name}</div>
                <div style="font-size:10px;font-weight:700;color:${movementColor};">${movementStatus}</div>
              </div>
              <div style="padding:8px 10px;">
                ${row('ID', spotterId)}
                ${row('Updated', escapeHtml(when))}
                ${row('Age', escapeHtml(age))}
                ${row('Speed', escapeHtml(speedText))}
                ${row('Nearest Radar', escapeHtml(site?.radarId || 'Unavailable'))}
                ${row('Distance', escapeHtml(distanceText))}
              </div>
            </div>`)
            .addTo(map);
        };
        map.on('click', SPOTTER_POSITION_LAYER_ID, openSpotterPopup);
        // Phase 30A reliability: the 3.5-5px position dot alone is a poor click
        // target — the larger halo layer now opens the same popup.
        map.on('click', SPOTTER_HALO_LAYER_ID, openSpotterPopup);
        map.on('mouseenter', SPOTTER_POSITION_LAYER_ID, () => { map.getCanvas().style.cursor = 'pointer'; });
        map.on('mouseenter', SPOTTER_HALO_LAYER_ID, () => { map.getCanvas().style.cursor = 'pointer'; });
        map.on('mouseleave', SPOTTER_POSITION_LAYER_ID, () => { map.getCanvas().style.cursor = ''; });
        map.on('mouseleave', SPOTTER_HALO_LAYER_ID, () => { map.getCanvas().style.cursor = ''; });
      }

      setSpotterStatus({ state: 'ready', positions: enrichedPositions.length, reports: reports.length, message: meta?.notes?.[0] });
    } catch (err: any) {
      setSpotterStatus({ state: 'unavailable', positions: 0, reports: 0, message: String(err?.message || err) });
    }
  }, [site.lat, site.lon, site.radarId, spotterFilters, removeReportLayers, removeSpotterLayers]);

  useEffect(() => {
    showSpottersRef.current = showSpotters;
    if (!showSpotters) document.querySelectorAll('.maplibregl-popup').forEach((p) => p.remove());
  }, [showSpotters]);
  useEffect(() => {
    showSpotterReportsRef.current = showSpotterReports;
    if (!showSpotterReports) document.querySelectorAll('.maplibregl-popup').forEach((p) => p.remove());
  }, [showSpotterReports]);

  // Single warning update path. Calling updateWarnings from two effects caused
  // duplicate source.setData re-tiling on every alerts/filter change.
  useEffect(() => {
    showWarningsRef.current = showWarnings;
    showWatchesRef.current = showWatches;
    const map = mapRef.current;
    if (!map || !mapReady) return;
    updateWarnings(map, alertFeatures);
  }, [alertFeatures, showWarnings, showWatches, mapReady, updateWarnings]);

  // Subtle, user-disableable emergency boundary treatment: a slow moving dash
  // on the warning outline. No flashing perimeter, pulsing edge, or gimmick.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    const features = Array.isArray(alertFeatures?.features) ? alertFeatures.features : [];
    const hasEmergency = features.some((f: any) => isEmergencyEvent(f?.properties?.event));
    if (!emergencyEffects || !hasEmergency) return;
    let flip = false;
    const apply = () => {
      try {
        map.setPaintProperty(WARNINGS_LINE_INNER_ID, 'line-dasharray', flip ? ['literal', [2, 1.5]] : ['literal', [4, 2]]);
      } catch {}
    };
    apply();
    const timer = setInterval(() => {
      if (!isPageVisible()) return;
      flip = !flip;
      apply();
    }, 1400);
    return () => {
      clearInterval(timer);
      try {
        map.setPaintProperty(WARNINGS_LINE_INNER_ID, 'line-dasharray', [
          'match', ['get', 'category'],
          'warning', ['literal', [1, 0]], 'watch', ['literal', [2, 1.5]],
          'advisory', ['literal', [4, 2]], 'statement', ['literal', [1.5, 1.5]], ['literal', [3, 2]],
        ]);
      } catch {}
    };
  }, [mapReady, emergencyEffects, alertFeatures]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady || !syncGroup) return;
    return registerSyncedMap(syncGroup, map);
  }, [syncGroup, mapReady]);

  // Static spotter presence ring. No per-frame animation: continuous rAF paint
  // updates on the pulse layer are a measurable CPU cost in multi-pane views.

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    if (showSpotters || showSpotterReports) {
      updateSpotters(map);
      const timer = setInterval(() => {
        if (isPageVisible()) updateSpotters(map);
      }, 60_000);
      return () => clearInterval(timer);
    }
    removeSpotterLayers(map);
    removeReportLayers(map);
    document.querySelectorAll('.maplibregl-popup').forEach((p) => p.remove());
    setSpotterStatus({ state: 'idle', positions: 0, reports: 0 });
  }, [showSpotters, showSpotterReports, mapReady, updateSpotters, removeSpotterLayers, removeReportLayers]);

  useEffect(() => {
    if (mapRef.current && mapReady) {
      updateRadar(mapRef.current);
    }
  }, [product, tilt, maxRefWindow, radarOpacity, mapReady, updateRadar]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    void updateRotationTracks(map);
  }, [mapReady, rotationOverlayEnabled, updateRotationTracks]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    if (!radarVisualsEnabled || !showRangeRings) {
      removeRangeRings(map);
      return;
    }
    if (radarSite !== 'US') {
      map.flyTo({ center: [site.lon, site.lat], zoom: 7.5, duration: 1100 });
      updateRangeRings(map, site.lat, site.lon);
    } else {
      removeRangeRings(map);
    }
  }, [site.lon, site.lat, radarSite, mapReady, updateRangeRings, removeRangeRings, radarVisualsEnabled, showRangeRings]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady || !focusTarget) return;
    if (typeof focusTarget.lat !== 'number' || typeof focusTarget.lon !== 'number') return;
    map.flyTo({ center: [focusTarget.lon, focusTarget.lat], zoom: focusTarget.zoom ?? 9, duration: 1200 });
  }, [focusTarget?.ts, focusTarget?.lat, focusTarget?.lon, focusTarget?.zoom, mapReady]);

  useEffect(() => {
    onSelectSiteRef.current = onSelectSite;
  }, [onSelectSite]);
  useEffect(() => {
    onWarmSiteRef.current = onWarmSite;
  }, [onWarmSite]);

  useEffect(() => {
    alertFeaturesRef.current = alertFeatures;
  }, [alertFeatures]);

  useEffect(() => {
    rotationAnalysisRef.current = rotationAnalysis;
  }, [rotationAnalysis]);

  useEffect(() => {
    setScanNotice(null);
  }, [radarSite]);

  useEffect(() => {
    onSelectWarningRef.current = onSelectWarningFromMap;
  }, [onSelectWarningFromMap]);

  useEffect(() => { onMapContextClickRef.current = onMapContextClick; }, [onMapContextClick]);
  useEffect(() => { onCursorMoveRef.current = onCursorMove; }, [onCursorMove]);
  useEffect(() => { onAutoRadarSelectionRef.current = onAutoRadarSelection; }, [onAutoRadarSelection]);

  // Keep the render prefs in refs so a preference change updates the existing
  // raster instead of rebuilding the source.
  useEffect(() => { smoothingRef.current = smoothing; }, [smoothing]);
  useEffect(() => { radarFadeRef.current = radarFade; }, [radarFade]);
  useEffect(() => { clutterFloorRef.current = clutterFloorDbz; }, [clutterFloorDbz]);
  useEffect(() => { radarOpacityRef.current = radarOpacity; }, [radarOpacity]);

  // Phase 18C: opacity and smoothing are paint properties, not source settings.
  // Applying them here keeps the existing tiles and avoids the re-download that
  // re-running updateRadar would cause.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    const layerId = mode === 'Satellite' ? SATELLITE_LAYER_ID : RADAR_LAYER_ID;
    if (!map.getLayer(layerId)) return;
    const value = Math.max(0, Math.min(1, Number(radarOpacity) || 0));
    map.setPaintProperty(layerId, 'raster-opacity', value);
    const resampling = smoothing ? 'linear' : 'nearest';
    if (mode !== 'Satellite') map.setPaintProperty(layerId, 'raster-resampling', resampling);
  }, [radarOpacity, smoothing, mapReady, mode]);
  useEffect(() => { onCrossSectionCompleteRef.current = onCrossSectionComplete; }, [onCrossSectionComplete]);
  useEffect(() => { onCrossSectionPreviewRef.current = onCrossSectionPreview; }, [onCrossSectionPreview]);
  useEffect(() => { onCrossSectionDragRef.current = onCrossSectionDrag; }, [onCrossSectionDrag]);
  useEffect(() => { crossSectionLineRef.current = crossSectionLine ?? null; }, [crossSectionLine]);
  useEffect(() => { onPaneActivateRef.current = onPaneActivate; }, [onPaneActivate]);
  useEffect(() => {
    const map = mapRef.current;
    if (!crossSectionMode) {
      crossSectionStartRef.current = null;
      crossSectionCursorRef.current = null;
      crossSectionDragRef.current = null;
      onCrossSectionPreviewRef.current?.(null);
      if (map && mapReady) removeCrossSectionOverlay(map);
    } else if (map && mapReady) {
      updateCrossSectionOverlay(map);
    }
  }, [crossSectionMode, mapReady, crossSectionLine, updateCrossSectionOverlay, removeCrossSectionOverlay]);


  useEffect(() => {
    alertOutlineThicknessRef.current = alertOutlineThickness;
    const map = mapRef.current;
    if (!map || !mapReady) return;
    if (map.getLayer(WARNINGS_LINE_OUTER_ID)) {
      map.setPaintProperty(WARNINGS_LINE_OUTER_ID, 'line-width', ['*', alertOutlineThickness, ['match', ['get', 'category'], 'warning', 1.75, 'watch', 1.4, 'advisory', 1.1, 1]]);
    }
    if (map.getLayer(WARNINGS_LINE_INNER_ID)) {
      map.setPaintProperty(WARNINGS_LINE_INNER_ID, 'line-width', ['*', Math.max(0.5, alertOutlineThickness * 0.5), ['match', ['get', 'category'], 'warning', 1.8, 'watch', 1.2, 'advisory', 1, 0.8]]);
    }
  }, [alertOutlineThickness, mapReady]);

  useEffect(() => {
    showRadarPillsRef.current = showRadarPills && radarVisualsEnabled;
    selectedRadarSiteRef.current = radarSite;

    const map = mapRef.current;
    if (!map || !mapReady) return;

    if (showRadarPills && radarVisualsEnabled) renderTowerPills(map);
    else clearTowerPills();
  }, [showRadarPills, radarSite, mapReady, renderTowerPills, clearTowerPills, radarVisualsEnabled]);

  // One-shot pulse on the active radar pill when a verified new scan arrives
  // during active weather. No interval, no flashing loop.
  useEffect(() => {
    if (!scanNotice) return;
    const container = containerRef.current;
    const pill = container?.querySelector('.ww-radar-pill.active') as HTMLElement | null;
    if (!pill) return;
    pill.classList.remove('ww-radar-pill--scan-arrival');
    void pill.offsetWidth; // restart the one-shot animation
    pill.classList.add('ww-radar-pill--scan-arrival');
    const timer = window.setTimeout(() => {
      pill.classList.remove('ww-radar-pill--scan-arrival');
    }, 1_800);
    return () => {
      window.clearTimeout(timer);
      pill.classList.remove('ww-radar-pill--scan-arrival');
    };
  }, [scanNotice]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    if (!sweepEnabled) {
      removeSweepOverlay(map);
      return;
    }
    renderSweep(map, sweepAngleRef.current);
  }, [sweepEnabled, mapReady, renderSweep, removeSweepOverlay]);

  useEffect(() => {
    const map = mapRef.current;
    return () => {
      if (map) removeSweepOverlay(map);
    };
  }, [mapReady, removeSweepOverlay]);


  const makeToolId = () => `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const toolColor = (kind: string) => kind === 'distance' ? '#22d3ee' : kind === 'area' ? '#a78bfa' : kind === 'annotation' ? '#fbbf24' : '#34d399';

  const toolGeoJSON = useCallback(() => {
    const features: any[] = [];
    for (const m of toolMeasurements) {
      if (m.kind === 'distance' && m.points.length >= 2) {
        features.push({ type:'Feature', properties:{ kind:'distance', label:m.value, stroke:'#22d3ee', fill:'#22d3ee' }, geometry:{ type:'LineString', coordinates:m.points } });
        features.push({ type:'Feature', properties:{ kind:'label', label:m.value }, geometry:{ type:'Point', coordinates:m.points[Math.floor(m.points.length/2)] } });
      }
      if (m.kind === 'area' && m.points.length >= 3) {
        const ring = [...m.points, m.points[0]];
        features.push({ type:'Feature', properties:{ kind:'area', label:m.value, stroke:'#a78bfa', fill:'#a78bfa' }, geometry:{ type:'Polygon', coordinates:[ring] } });
        features.push({ type:'Feature', properties:{ kind:'label', label:m.value }, geometry:{ type:'Point', coordinates:m.points[0] } });
      }
    }
    for (const d of toolDrawings) {
      if (d.kind === 'point' && d.points[0]) {
        features.push({ type:'Feature', properties:{ kind:'draw-point', label:d.label||'Point', stroke:d.color, fill:d.color }, geometry:{ type:'Point', coordinates:d.points[0] } });
        if (d.label) features.push({ type:'Feature', properties:{ kind:'label', label:d.label }, geometry:{ type:'Point', coordinates:d.points[0] } });
      }
      if (d.kind === 'line' && d.points.length >= 2) {
        features.push({ type:'Feature', properties:{ kind:'draw-line', label:d.label||'', stroke:d.color, fill:d.color }, geometry:{ type:'LineString', coordinates:d.points } });
      }
      if (d.kind === 'polygon' && d.points.length >= 3) {
        features.push({ type:'Feature', properties:{ kind:'draw-polygon', label:d.label||'', stroke:d.color, fill:d.color }, geometry:{ type:'Polygon', coordinates:[[...d.points, d.points[0]]] } });
      }
      if (d.kind === 'annotation' && d.points[0]) {
        features.push({ type:'Feature', properties:{ kind:'label', label:d.label||'Note' }, geometry:{ type:'Point', coordinates:d.points[0] } });
      }
    }
    return { type:'FeatureCollection' as const, features };
  }, [toolMeasurements, toolDrawings]);

  const draftGeoJSON = useCallback(() => {
    const pts = toolDraftRef.current;
    const mode = toolModeRef.current;
    const features: any[] = [];
    if (pts.length) {
      features.push(...pts.map(p => ({ type:'Feature', properties:{}, geometry:{ type:'Point', coordinates:p } })));
      if ((mode === 'measure-distance' || mode === 'draw-line') && pts.length >= 2) {
        features.push({ type:'Feature', properties:{}, geometry:{ type:'LineString', coordinates:pts } });
      }
      if ((mode === 'measure-area' || mode === 'draw-polygon') && pts.length >= 3) {
        features.push({ type:'Feature', properties:{}, geometry:{ type:'Polygon', coordinates:[[...pts, pts[0]]] } });
      }
    }
    return { type:'FeatureCollection' as const, features };
  }, []);

  const ensureToolLayers = useCallback((map: MapLibreMap) => {
    if (!map.getSource(TOOL_SOURCE_ID)) map.addSource(TOOL_SOURCE_ID, { type:'geojson', data: toolGeoJSON() as any });
    if (!map.getSource(TOOL_DRAFT_SOURCE_ID)) map.addSource(TOOL_DRAFT_SOURCE_ID, { type:'geojson', data: draftGeoJSON() as any });
    if (!map.getLayer(TOOL_FILL_ID)) map.addLayer({ id: TOOL_FILL_ID, type:'fill', source: TOOL_SOURCE_ID, filter:['==',['geometry-type'],'Polygon'], paint:{ 'fill-color':['coalesce',['get','fill'],'#22d3ee'], 'fill-opacity':0.14 } });
    if (!map.getLayer(TOOL_LINE_ID)) map.addLayer({ id: TOOL_LINE_ID, type:'line', source: TOOL_SOURCE_ID, filter:['any',['==',['geometry-type'],'Polygon'],['==',['geometry-type'],'LineString']], paint:{ 'line-color':['coalesce',['get','stroke'],'#22d3ee'], 'line-width':2.2, 'line-dasharray':[2,1.5] } });
    if (!map.getLayer(TOOL_POINT_ID)) map.addLayer({ id: TOOL_POINT_ID, type:'circle', source: TOOL_SOURCE_ID, filter:['==',['get','kind'],'draw-point'], paint:{ 'circle-radius':5, 'circle-color':['coalesce',['get','fill'],'#34d399'], 'circle-stroke-color':'#0f172a', 'circle-stroke-width':1.5 } });
    if (!map.getLayer(TOOL_LABEL_ID)) map.addLayer({ id: TOOL_LABEL_ID, type:'symbol', source: TOOL_SOURCE_ID, filter:['==',['get','kind'],'label'], layout:{ 'text-field':['get','label'], 'text-size':11, 'text-offset':[0,1.1], 'text-anchor':'top' }, paint:{ 'text-color':'#e2e8f0', 'text-halo-color':'#020617', 'text-halo-width':1.2 } });
    if (!map.getLayer(TOOL_DRAFT_LINE_ID)) map.addLayer({ id: TOOL_DRAFT_LINE_ID, type:'line', source: TOOL_DRAFT_SOURCE_ID, filter:['any',['==',['geometry-type'],'Polygon'],['==',['geometry-type'],'LineString']], paint:{ 'line-color':'#f8fafc', 'line-width':2, 'line-dasharray':[1,1] } });
    if (!map.getLayer(TOOL_DRAFT_POINT_ID)) map.addLayer({ id: TOOL_DRAFT_POINT_ID, type:'circle', source: TOOL_DRAFT_SOURCE_ID, filter:['==',['geometry-type'],'Point'], paint:{ 'circle-radius':4, 'circle-color':'#f8fafc', 'circle-stroke-color':'#0f172a', 'circle-stroke-width':1 } });
  }, [draftGeoJSON, toolGeoJSON]);

  const refreshToolLayers = useCallback(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    ensureToolLayers(map);
    const src = map.getSource(TOOL_SOURCE_ID) as maplibregl.GeoJSONSource | undefined;
    const draft = map.getSource(TOOL_DRAFT_SOURCE_ID) as maplibregl.GeoJSONSource | undefined;
    src?.setData(toolGeoJSON() as any);
    draft?.setData(draftGeoJSON() as any);
  }, [draftGeoJSON, ensureToolLayers, mapReady, toolGeoJSON]);

  useEffect(() => { refreshToolLayers(); }, [refreshToolLayers, toolMeasurements, toolDrawings, toolMode]);
  useEffect(() => { toolDraftRef.current = []; refreshToolLayers(); }, [toolMode, refreshToolLayers]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    const finishDraft = () => {
      const mode = toolModeRef.current;
      const pts = [...toolDraftRef.current];
      if (mode === 'measure-distance' && pts.length >= 2) {
        const meters = polylineMeters(pts);
        setToolMeasurements(prev => [...prev, { id: makeToolId(), kind:'distance', label:`Distance ${prev.length+1}`, value: formatDistance(meters), points: pts }]);
        toolDraftRef.current = [];
      } else if (mode === 'measure-area' && pts.length >= 3) {
        const m2 = polygonAreaMeters2(pts);
        setToolMeasurements(prev => [...prev, { id: makeToolId(), kind:'area', label:`Area ${prev.length+1}`, value: formatArea(m2), points: pts }]);
        toolDraftRef.current = [];
      } else if (mode === 'draw-line' && pts.length >= 2) {
        setToolDrawings(prev => [...prev, { id: makeToolId(), kind:'line', points: pts, color: toolColor('line') }]);
        toolDraftRef.current = [];
      } else if (mode === 'draw-polygon' && pts.length >= 3) {
        setToolDrawings(prev => [...prev, { id: makeToolId(), kind:'polygon', points: pts, color: toolColor('polygon') }]);
        toolDraftRef.current = [];
      }
      refreshToolLayers();
    };
    const onClick = (e: any) => {
      // Phase 18E: any plain click makes this pane the control bar's target.
      onPaneActivateRef.current?.();
      if (crossSectionMode) {
        const map = mapRef.current;
        // Phase 31A: if already dragging an endpoint, this click releases it.
        if (crossSectionDragRef.current) {
          crossSectionDragRef.current = null;
          if (map) {
            map.getCanvas().style.cursor = '';
            updateCrossSectionOverlay(map);
          }
          return;
        }
        // Phase 31A: click on an existing A/B marker to grab it for dragging.
        if (map && crossSectionStartRef.current && crossSectionCursorRef.current) {
          const hit = map.queryRenderedFeatures(e.point, { layers: [XSEC_MARKER_LAYER_ID] });
          const dragged = hit.find((f: any) => f.layer?.id === XSEC_MARKER_LAYER_ID)?.properties?.label;
          if (dragged === 'A') { crossSectionDragRef.current = 'a'; map.getCanvas().style.cursor = 'grabbing'; return; }
          if (dragged === 'B') { crossSectionDragRef.current = 'b'; map.getCanvas().style.cursor = 'grabbing'; return; }
        }
        const point: LngLat = [e.lngLat.lng, e.lngLat.lat];
        if (!crossSectionStartRef.current) {
          crossSectionStartRef.current = point;
          crossSectionCursorRef.current = point;
          onCrossSectionPreviewRef.current?.([point[0], point[1]], [point[0], point[1]]);
          if (map) updateCrossSectionOverlay(map);
          return;
        }
        const start = crossSectionStartRef.current;
        crossSectionStartRef.current = null;
        crossSectionCursorRef.current = null;
        if (map) map.getCanvas().style.cursor = '';
        onCrossSectionPreviewRef.current?.(null);
        if (map) updateCrossSectionOverlay(map);
        onCrossSectionCompleteRef.current?.(start, point);
        return;
      }
      const mode = toolModeRef.current;
      if (onCursorMoveRef.current) {
        const now = performance.now();
        if (now - cursorThrottleRef.current >= 100) {
          cursorThrottleRef.current = now;
          onCursorMoveRef.current(e.lngLat.lat, e.lngLat.lng);
        }
      }
      if (mode === 'sounding') {
        onSoundingPointRef.current?.(e.lngLat.lat, e.lngLat.lng);
        return;
      }
      if (!mode || mode === 'none' || inspectionMode) {
        const warningFeatures = map.queryRenderedFeatures(e.point, { layers: [WARNINGS_FILL_ID].filter((id) => map.getLayer(id)) });
        if (warningFeatures.length > 0) return;
        if (onMapContextClickRef.current) onMapContextClickRef.current(e.lngLat.lat, e.lngLat.lng, e.point.x, e.point.y);
        return;
      }
      const pt: LngLat = [e.lngLat.lng, e.lngLat.lat];
      if (mode === 'draw-point') {
        setToolDrawings(prev => [...prev, { id: makeToolId(), kind:'point', points:[pt], color: toolColor('point') }]);
        return;
      }
      if (mode === 'annotate') {
        const label = window.prompt('Annotation text (local map note):', 'Note');
        if (label && label.trim()) setToolDrawings(prev => [...prev, { id: makeToolId(), kind:'annotation', label: label.trim().slice(0, 80), points:[pt], color: toolColor('annotation') }]);
        return;
      }
      toolDraftRef.current = [...toolDraftRef.current, pt];
      refreshToolLayers();
    };
    const onDblClick = (e: any) => { if (['measure-distance','measure-area','draw-line','draw-polygon'].includes(toolModeRef.current)) { e.preventDefault?.(); finishDraft(); } };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { toolDraftRef.current = []; refreshToolLayers(); onToolModeChangeRef.current?.('none'); }
      if (e.key === 'Enter') finishDraft();
    };
    map.on('click', onClick);
    map.on('dblclick', onDblClick);
    window.addEventListener('keydown', onKey);
    return () => { map.off('click', onClick); map.off('dblclick', onDblClick); window.removeEventListener('keydown', onKey); };
  }, [mapReady, inspectionMode, refreshToolLayers, crossSectionMode]);

  // FastScan: poll real frames endpoint more frequently. Honest: this is faster polling of IEM, not a verified ultra-low-latency feed.
  useEffect(() => {
    if (!fastScanEnabled || !mapReady || !mapRef.current) return;
    const interval = setInterval(() => {
      if (isPageVisible() && mapRef.current) updateRadar(mapRef.current);
    }, 10_000);
    return () => clearInterval(interval);
  }, [fastScanEnabled, mapReady, updateRadar]);

  // Flash reflectivity: visual pulse on raster layer (not true value-range isolation on raster tiles).
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    if (flashEnabled) container.classList.add('radar-flash-active');
    else container.classList.remove('radar-flash-active');
  }, [flashEnabled]);

  useEffect(() => {
    if (!inspectionMode) { setInspectionResult(null); return; }
    const map = mapRef.current;
    if (!map || !mapReady) return;
    const handler = (e: any) => {
      const lng = Number(e?.lngLat?.lng);
      const lat = Number(e?.lngLat?.lat);
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;
      const frame = lastFrameRef.current;
      // Honest: no verified raster-to-value sampling pipeline. Do not fake values.
      setInspectionResult({
        lat,
        lon: lng,
        product: frame.product || product,
        site: frame.site || site.radarId,
        tilt: frame.tilt || tilt,
        time: frame.time || (playbackActive ? 'Playback frame' : 'Live/Current frame'),
        value: 'DATA UNAVAILABLE',
        note: 'Raster tile value sampling not verified for this source/palette. No fake values shown.',
      });
    };
    map.on('click', handler);
    return () => { map.off('click', handler); };
  }, [inspectionMode, mapReady, product, site.radarId, tilt, playbackActive]);

  const scanNoticeLabel = (() => {
    if (!scanNotice?.scanTime) return '';
    const parsed = new Date(scanNotice.scanTime);
    if (Number.isNaN(parsed.getTime())) return scanNotice.scanTime;
    return `${parsed.toISOString().replace('T', ' ').slice(11, 19)} UTC`;
  })();

  return (
    <div style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', overflow: 'hidden', cursor: (crossSectionMode || inspectionMode || toolMode === 'sounding') ? 'crosshair' : 'default' }}>
      <div ref={containerRef} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', background: '#071426' }} />
      <canvas ref={stationCanvasRef} data-station-model-canvas="true" style={{ position: 'absolute', inset: 0, zIndex: 6, pointerEvents: 'none' }} />
      <canvas ref={sweepCanvasRef} className="radar-sweep-canvas" />

      {flashEnabled && !flashDismissed && (
        <div className="absolute top-16 left-1/2 -translate-x-1/2 z-30 flex items-center gap-2 rounded-full border border-purple-500/80 bg-[#0b1220] px-4 py-1.5 text-xs font-mono font-black text-purple-300 shadow-lg">
          <span className="h-2 w-2 rounded-full bg-purple-400" />
          <span>FLASH REFLECTIVITY (VISUAL)</span>
          <button type="button" onClick={() => setFlashDismissed(true)} className="ml-1 text-slate-400 hover:text-white" aria-label="Dismiss flash indicator">×</button>
        </div>
      )}

      {liveOnly && !tileError && !liveOnlyDismissed && (
        <div className="absolute top-16 left-1/2 -translate-x-1/2 z-40 flex items-center gap-2 rounded-xl border border-amber-500/60 bg-[#0b1220] px-4 py-2 font-mono text-xs font-bold text-amber-300 shadow-2xl">
          <span className="h-2 w-2 rounded-full bg-amber-400" />
          <span>LIVE ONLY</span>
          <span className="font-normal text-slate-400">No archive for this source</span>
          <button type="button" onClick={() => setLiveOnlyDismissed(true)} className="ml-1 text-slate-400 hover:text-white" aria-label="Dismiss LIVE ONLY">×</button>
        </div>
      )}

      {tileError && !tileErrorDismissed && (
        <div
          data-tile-error="true"
          className="absolute top-16 left-1/2 z-50 flex max-w-[min(34rem,calc(100vw-1.5rem))] -translate-x-1/2 items-start gap-2 rounded-xl border border-red-500/60 bg-[#0b1220] px-4 py-2 font-mono text-xs leading-snug text-red-300 shadow-2xl"
        >
          <span aria-hidden>⚠️</span>
          <span className="min-w-0 flex-1">{tileError}</span>
          {onRecoverProduct && (product === 'super_res_vel' || product === 'super_res_ref') && (
            <button
              type="button"
              data-tile-error-recover="true"
              onClick={() => {
                onRecoverProduct(product === 'super_res_vel' ? 'super_res_ref' : 'ref');
                setTileError(null);
                setTileErrorDismissed(false);
              }}
              className="shrink-0 rounded border border-sky-500/70 bg-sky-900/60 px-2 py-0.5 text-[11px] font-bold text-sky-100 hover:bg-sky-800/70"
            >
              Use {product === 'super_res_vel' ? 'Super-Res Reflectivity' : 'Base Reflectivity'}
            </button>
          )}
          <button type="button" onClick={() => setTileErrorDismissed(true)} className="ml-1 shrink-0 text-slate-400 hover:text-white" aria-label="Dismiss error">×</button>
        </div>
      )}

      {/* Phase 27B: bottom-left status chips stack in ONE column so they can
          never overlap (SPC + lightning chips garbled each other live). */}
      <div className="absolute bottom-24 left-3 z-30 flex max-w-[calc(100vw-1.5rem)] flex-col items-start gap-1.5">
      {mode === 'Outlooks' && outlookStatus.state !== 'idle' && (
        <div
          data-outlook-status={outlookStatus.state}
          data-outlook-message={outlookStatus.message || ''}
          className={`rounded border px-2 py-1 font-mono text-[10px] ${
            outlookStatus.state === 'unavailable'
              ? 'border-amber-500/60 bg-[#0b1220]/90 text-amber-300'
              : outlookStatus.state === 'available'
                ? 'border-sky-600/60 bg-[#0b1220]/90 text-sky-200'
                : 'border-slate-600/60 bg-[#0b1220]/90 text-slate-300'
          }`}
        >
          {outlookStatus.state === 'loading' ? 'Loading outlook…' : outlookStatus.message}
        </div>
      )}

      {mode === 'Models' && modelStatus.state !== 'idle' && (
        <div
          data-model-status={modelStatus.state}
          data-model-message={modelStatus.message || modelStatus.availability || ''}
          data-model-source={modelStatus.source || ''}
          className={`absolute top-24 left-3 z-40 max-w-[min(24rem,calc(100vw-1.5rem))] rounded border px-2 py-1 font-mono text-[10px] ${
            modelStatus.state === 'unavailable'
              ? 'border-amber-500/60 bg-[#0b1220]/90 text-amber-300'
              : 'border-emerald-500/60 bg-[#0b1220]/90 text-emerald-200'
          }`}
        >
          <div className="font-bold">{modelStatus.availability || 'DATA UNAVAILABLE'}</div>
          {modelStatus.message && <div className="text-slate-300">{modelStatus.message}</div>}
          <div className="text-slate-400">
            {modelStatus.source ? `Source ${shortSourceLabel(modelStatus.source)}` : 'Source DATA UNAVAILABLE'} · {modelStatus.runTime || 'Run unspecified'} · {modelStatus.forecastHour !== undefined ? (typeof modelStatus.forecastHour === 'number' ? `F${modelStatus.forecastHour}` : modelStatus.forecastHour) : 'Hour unspecified'}
          </div>
        </div>
      )}

      {/* Phase 21A: a new site or product whose Level II volume is still being
          fetched. Without it the old radar stays on screen and looks like the
          new location's data. */}
      {radarIngestLoading && !scanIngesting && !tileError && mode !== 'Satellite' && (
        <div
          data-radar-ingest-loading={radarIngestLoading ? 'true' : 'false'}
          className="absolute top-24 left-1/2 -translate-x-1/2 z-40 flex items-center gap-2 rounded-xl border border-sky-500/60 bg-[#0b1220]/95 px-3 py-1.5 font-mono text-[11px] font-bold text-sky-200 shadow-2xl"
        >
          <span className="h-2 w-2 rounded-full bg-sky-400" />
          <span>{radarIngestFirst ? `LOADING ${site.radarId} RADAR` : `UPDATING ${site.radarId} RADAR`}</span>
          <span className="font-normal text-slate-400">
            {radarIngestFirst
              ? (level2MomentForProduct(product)
                  ? 'Live Level II decode — super-resolution takes a few seconds; the basemap is ready now'
                  : 'First scan fetch for this site takes a few seconds')
              : 'Newer scan loading — the previous volume is still on screen'}
          </span>
        </div>
      )}

      {fastScanEnabled && scanIngesting && !scanIngestDismissed && !tileError && (
        <div className="absolute top-28 left-1/2 -translate-x-1/2 z-40 flex items-center gap-2 rounded-xl border border-emerald-500/60 bg-[#0b1220] px-4 py-2 font-mono text-xs font-bold text-emerald-300 shadow-2xl" title={fastScanStatus.source || ''}>
          <span className="h-2 w-2 rounded-full bg-emerald-400" />
          <span>SCAN INGEST FRONTIER</span>
          <span className="font-normal text-slate-400">
            {site.radarId} · {tilt}° · {fastScanStatus.scanTime ? new Date(fastScanStatus.scanTime).toISOString().replace('T', ' ').slice(0, 16) + ' UTC' : 'new scan'} · verified new scan replacing old tiles behind the beam
          </span>
          <button type="button" onClick={() => setScanIngestDismissed(true)} className="ml-1 text-slate-400 hover:text-white" aria-label="Dismiss scan ingest">×</button>
        </div>
      )}
      {fastScanEnabled && !scanIngesting && !tileError && (
        <div className={`rounded border px-2 py-1 font-mono text-[10px] ${fastScanStatus.available ? 'border-emerald-500/40 bg-[#0b1220]/90 text-emerald-300' : 'border-amber-500/40 bg-[#0b1220]/90 text-amber-300'}`} title={fastScanStatus.source || ''}>
          {fastScanStatus.available ? (
            <>
              <span>FASTSCAN · {site.radarId} · {tilt}°</span>
              <span className="text-emerald-400">VERIFIED</span>
              <span>
                {fastScanStatus.scanTime
                  ? new Date(fastScanStatus.scanTime).toISOString().replace('T', ' ').slice(0, 16) + ' UTC'
                  : 'SCAN'}
              </span>
              {fastScanStatus.scanTime ? (
                <span className="text-slate-400">
                  · {Math.max(0, Math.round((Date.now() - Date.parse(fastScanStatus.scanTime)) / 60000))} min ago
                </span>
              ) : null}
            </>
          ) : (
            <>
              <span>FASTSCAN · {site.radarId} · {tilt}°</span>
              <span className="text-amber-400">LIVE ONLY</span>
              <span className="text-slate-400">no verified scan time</span>
            </>
          )}
        </div>
      )}
      {/* Phase 18E lightning status. GLM needs a netCDF-capable interpreter that
          this deployment does not provide, so an enabled-but-empty lightning
          layer must say so instead of looking like "no storms". */}
      {(showLightning || mode === 'Lightning') && !tileError && !glmStatusDismissed && (
        <div className={`flex max-w-[min(34rem,calc(100vw-2rem))] items-center gap-1.5 rounded border px-2 py-1 font-mono text-[10px] ${
          glmStatus.state === 'ready'
            ? 'border-amber-400/40 bg-[#0b1220]/90 text-amber-200'
            : glmStatus.state === 'loading'
              ? 'border-slate-500/40 bg-[#0b1220]/90 text-slate-300'
              : 'border-amber-500/50 bg-[#0b1220]/90 text-amber-300'
        }`} data-lightning-status={glmStatus.state} title={glmStatus.state === 'unavailable' ? `LIGHTNING DATA UNAVAILABLE · ${glmStatus.message || 'GLM interpreter not available'}` : undefined}>
          <span className="min-w-0 truncate">
          {glmStatus.state === 'ready'
            ? `LIGHTNING · ${glmStatus.count.toLocaleString()} FLASHES · ${(glmStatus.densityCells ?? 0).toLocaleString()} DENSE CELLS · 5 MIN`
            : glmStatus.state === 'loading'
              ? 'LIGHTNING · READING GLM…'
              : `LIGHTNING DATA UNAVAILABLE · ${glmStatus.message || 'GLM interpreter not available'}`}
          </span>
          {glmStatus.state === 'unavailable' && (
            <button type="button" onClick={() => setGlmStatusDismissed(true)} className="text-slate-400 hover:text-white" aria-label="Dismiss lightning status">×</button>
          )}
        </div>
      )}
      {/* Phase 30B/31: Level II feed health visible on the main map, not buried
          in the workspace drawer. Color-coded by success rate, with retries/
          timeouts/cached failures shown so operators can diagnose "no radar"
          without opening the workspace. */}
      {feedHealth && (
        <div
          data-level2-feed-health="true"
          className={`flex max-w-[min(34rem,calc(100vw-2rem))] items-center gap-1.5 rounded border px-2 py-1 font-mono text-[10px] ${
            feedHealth.successRate === null
              ? 'border-slate-500/40 bg-[#0b1220]/90 text-slate-300'
              : feedHealth.successRate >= 95
                ? 'border-emerald-500/40 bg-[#0b1220]/90 text-emerald-300'
                : feedHealth.successRate >= 80
                  ? 'border-amber-500/40 bg-[#0b1220]/90 text-amber-300'
                  : 'border-rose-500/40 bg-[#0b1220]/90 text-rose-300'
          }`}
        >
          <span className="min-w-0 truncate">
            {feedHealth.successes === 0 && feedHealth.failures === 0
              ? 'LEVEL II FEED · no loads yet'
              : `LEVEL II FEED · ${feedHealth.successRate?.toFixed(0)}% success · ${feedHealth.successes}/${feedHealth.successes + feedHealth.failures} loads`}
          </span>
          {feedHealth.retries > 0 ? ` · ${feedHealth.retries} retr` : ''}
          {feedHealth.timeouts > 0 ? ` · ${feedHealth.timeouts} timeout` : ''}
          {feedHealth.negativeCacheHits > 0 ? ` · ${feedHealth.negativeCacheHits} cached fail` : ''}
          {feedHealth.avgLatencyMs !== null ? ` · avg ${(feedHealth.avgLatencyMs / 1000).toFixed(1)}s` : ''}
        </div>
      )}
      {scanNotice && !tileError && (
        <div
          data-radar-scan-notice={scanNotice.site}
          className="rounded border border-sky-500/40 bg-[#0b1220]/90 px-2 py-1 font-mono text-[10px] text-sky-200"
        >
          NEW SCAN · {scanNotice.site} · {scanNoticeLabel}
        </div>
      )}
      </div>

      {inspectionMode && (
        <div className="absolute left-3 top-20 z-40 w-[min(22rem,calc(100vw-1.5rem))] rounded-xl border border-sky-700 bg-[#0b1220] p-3 text-xs text-slate-200 shadow-2xl">
          <div className="flex items-center justify-between gap-2">
            <div className="text-[10px] font-black uppercase tracking-wider text-sky-300">Inspection / Sampling</div>
            <button type="button" onClick={() => setInspectionResult(null)} className="text-slate-400 hover:text-white" aria-label="Clear inspection">×</button>
          </div>
          {!inspectionResult ? (
            <div className="mt-2 text-slate-400">Click the map to sample a point. Values shown only when verified; no fake values.</div>
          ) : (
            <div className="mt-2 space-y-1 font-mono text-[11px]">
              <div><span className="text-slate-500">Lat/Lon:</span> {inspectionResult.lat.toFixed(4)}, {inspectionResult.lon.toFixed(4)}</div>
              <div><span className="text-slate-500">Site:</span> {inspectionResult.site} <span className="text-slate-500">Tilt:</span> {inspectionResult.tilt}°</div>
              <div><span className="text-slate-500">Product:</span> {inspectionResult.product.toUpperCase()}</div>
              <div><span className="text-slate-500">Frame:</span> {inspectionResult.time || 'Unknown'}</div>
              <div className="pt-1 border-t border-slate-800"><span className="text-slate-500">Value:</span> <span className="text-amber-300 font-bold">{inspectionResult.value}</span></div>
              {inspectionResult.note && <div className="text-[10px] text-slate-500 leading-snug">{inspectionResult.note}</div>}
            </div>
          )}
        </div>
      )}
      {cameraModal && (
        <CameraPopupModal
          data={cameraModal}
          onClose={() => setCameraModal(null)}
          onOpen3D={(state) => onOpen3DRef.current?.(state)}
        />
      )}
    </div>
  );
}

export default RadarMap;
