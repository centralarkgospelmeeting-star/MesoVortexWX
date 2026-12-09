/**
 * Radar raster render configuration.
 *
 * Inspired by Supercell-Wx's separation of product/view state from rendering:
 * rendering decisions are centralized and explicit. This module is intentionally
 * conservative: it does not enable unverified products or fabricate data.
 *
 * Phase 4B quality note: the normal single-site N0B-family path uses 256 px
 * IEM RIDGE raster tiles with nearest-neighbor resampling and no maxzoom cap.
 * Overzoom is preserved without blur interpolation. This is a display choice
 * for already-rendered tiles; it does not claim raw super-resolution Level II
 * gate decoding, app-side downsampling, or a perceptually verified A/B upgrade.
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
export const DEFAULT_RADAR_RASTER_FADE_DURATION = 0;

const DEFAULT_RADAR_RASTER_RENDER_CONFIG: RadarRasterRenderConfig = {
  tileSize: DEFAULT_RADAR_RASTER_TILE_SIZE,
  rasterResampling: 'nearest',
  rasterFadeDuration: DEFAULT_RADAR_RASTER_FADE_DURATION,
};

const SATELLITE_RASTER_RENDER_CONFIG: RadarRasterRenderConfig = {
  tileSize: DEFAULT_RADAR_RASTER_TILE_SIZE,
  rasterResampling: 'linear',
  rasterFadeDuration: DEFAULT_RADAR_RASTER_FADE_DURATION,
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
}): RadarRasterRenderConfig {
  if (params.mode === 'Satellite') {
    return { ...SATELLITE_RASTER_RENDER_CONFIG };
  }

  const resampling: RadarRasterResampling = params.smoothing ? 'linear' : 'nearest';
  const product = (params.product || '').toLowerCase();
  // Current verified/partial radar products are rasterized gate/value tiles where
  // nearest-neighbor preserves crisp edges at overzoom. Keep conservative defaults.
  if (product === 'ref' || product === 'vel' || product === 'srvel' || product === 'max_ref' || product === 'ref_x' || product === 'hhc' || product === 'cc' || product === 'zdr') {
    // HHC categorical, CC/ZDR MRMS-derived raster tiles: nearest preserves value edges.
    return {
      ...DEFAULT_RADAR_RASTER_RENDER_CONFIG,
      rasterResampling: resampling,
    };
  }

  return {
    ...DEFAULT_RADAR_RASTER_RENDER_CONFIG,
    rasterResampling: resampling,
  };
}
