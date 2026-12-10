/**
 * Radar raster render configuration.
 *
 * Inspired by Supercell-Wx's separation of product/view state from rendering:
 * rendering decisions are centralized and explicit. This module is intentionally
 * conservative: it does not enable unverified products or fabricate data.
 *
 * Phase 4B quality note: the normal single-site N0B-family path uses 256 px
 * IEM RIDGE raster tiles with nearest-neighbor resampling. This is a display
 * choice for already-rendered tiles; this module
 * does not claim raw super-resolution Level II
 * gate decoding, app-side downsampling, or a perceptually verified A/B upgrade.
 *
 * Phase 18D tile fade: radar tiles cross-fade in, so a new scan replaces the
 * previous image instead of popping it. 180 ms is below the perceptual threshold
 * for a flash while still masking a hard swap, and it is not a looping animation.
 *
 * Phase 18D high-zoom cap: verified live (2026-12-09) that above zoom 13 IEM and
 * the Level II renderer both return 200-OK tiles with zero reflectivity content.
 * An uncapped source requests and draws those blank tiles while the operator
 * believes the radar has stopped working, so the radar source is capped and
 * MapLibre overzooms the last tile that actually carried data.
 */

export type RadarRasterResampling = 'nearest' | 'linear';

export interface RadarRasterRenderConfig {
  tileSize: number;
  /** Optional MapLibre raster source maxzoom. Undefined preserves overzoom behavior. */
  maxzoom?: number;
  rasterResampling: RadarRasterResampling;
  rasterFadeDuration: number;
}

export const DEFAULT_RADAR_RASTER_TILE_SIZE = 256;
export const DEFAULT_RADAR_RASTER_FADE_DURATION = 180;
export const DEFAULT_RADAR_RASTER_MAXZOOM = 13;

const DEFAULT_RADAR_RASTER_RENDER_CONFIG: RadarRasterRenderConfig = {
  tileSize: DEFAULT_RADAR_RASTER_TILE_SIZE,
  rasterResampling: 'nearest',
  rasterFadeDuration: DEFAULT_RADAR_RASTER_FADE_DURATION,
  maxzoom: DEFAULT_RADAR_RASTER_MAXZOOM,
};

const SATELLITE_RASTER_RENDER_CONFIG: RadarRasterRenderConfig = {
  tileSize: DEFAULT_RADAR_RASTER_TILE_SIZE,
  rasterResampling: 'linear',
  rasterFadeDuration: DEFAULT_RADAR_RASTER_FADE_DURATION,
  maxzoom: undefined,
};

/**
 * Product-aware raster render settings for current tile-based radar/satellite sources.
 *
 * Data honesty: this only controls display of already-selected sources; it never
 * upgrades capability availability, archive/playback support, or product verification.
 *
 * Phase 18C smoothing restoration: `smoothing` is a display preference the user
 * can actually see now. It selects linear (interpolated) vs nearest (crisp)
 * resampling for radar rasters; disabled restores the previous nearest default,
 * so the default appearance is unchanged.
 */
export function getRadarRasterRenderConfig(params: {
  mode?: string | null;
  product?: string | null;
  /** Phase 18C: operator smoothing preference. */
  smoothing?: boolean | null;
  /** Phase 21: operator tile-fade preference. Off is a hard tile swap. */
  radarFade?: boolean | null;
}): RadarRasterRenderConfig {
  if (params.mode === 'Satellite') {
    return { ...SATELLITE_RASTER_RENDER_CONFIG };
  }

  const resampling: RadarRasterResampling = params.smoothing ? 'linear' : 'nearest';
  const product = (params.product || '').toLowerCase();
  const fade = params.radarFade === false ? 0 : DEFAULT_RADAR_RASTER_FADE_DURATION;
  // Current verified/partial radar products are rasterized gate/value tiles where
  // nearest-neighbor preserves crisp edges at overzoom. Keep conservative defaults.
  if (product === 'ref' || product === 'vel' || product === 'srvel' || product === 'max_ref' || product === 'ref_x' || product === 'hhc' || product === 'cc' || product === 'zdr') {
    // HHC categorical, CC/ZDR MRMS-derived raster tiles: nearest preserves value edges.
    return {
      ...DEFAULT_RADAR_RASTER_RENDER_CONFIG,
      rasterResampling: resampling,
      rasterFadeDuration: fade,
    };
  }

  return {
    ...DEFAULT_RADAR_RASTER_RENDER_CONFIG,
    rasterResampling: resampling,
    rasterFadeDuration: fade,
  };
}
