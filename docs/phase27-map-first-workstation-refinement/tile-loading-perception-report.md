# Phase 27 Tile Loading Perception Report

##User feedback
Radar appears in blocks; visibly tile-based.

##Measured (Resource Timing, prod, before fix)
- First Level II tile batch: 16 tiles starting together at ~1.7s,
  last ending ~3.2s → **arrival window ≈1.5s**, per-tile decode
  ~1.0s in parallel. Tiles arrive staggered by server decode +
  network, so the grid pops in tile-by-tile.
- Cross-fade was only **180ms** (`DEFAULT_RADAR_RASTER_FADE_DURATION`),
  chosen in Phase 18D to stay below flash threshold — too short to
  mask a 1.5s staggered arrival.

##Investigation
- **Arrival order:** MapLibre requests the visible tile grid in
  parallel; arrival order follows per-tile server decode time
  (Level II volume decode is shared/cached, then per-tile render).
  No client ordering fix exists without delaying first useful image.
- **Loading order:** first frames fetch starts at `style.load`
  (Phase 25A), so tiles begin as early as the style allows; the
  remaining stagger is decode variance, not request serialization.
- **Cross-fade:** `raster-fade-duration` from render config, applied
  on layer add and paint updates; 0 when operator disables fade.
- **Overzoom:** source `maxzoom` capped at 13 (verified blank tiles
  above z13) — overzoomed tiles stretch the last real tile; nearest
  resampling (default) keeps gate edges crisp but blocky at high
  zoom, linear smoothing is the existing operator preference.

##Fix implemented
- **Fade duration 180ms → 400ms** (`lib/radar/render-config.ts`):
  arriving tiles now cross-fade over 400ms, masking per-tile pop-in
  during the measured ~1.5s batch arrival without delaying first
  paint (MapLibre paints each tile as it decodes; fade only smooths
  its appearance). Operator fade-off preference still forces 0.
  Phase 18D contract updated to the new value with rationale.

##Honest limits
- Server decode variance still staggers arrival; fade masks
  perception, it cannot synchronize tiles.
- At high zoom the 256px grid + nearest resampling remains visibly
  blocky by design (crisp gates); the smoothing preference (linear)
  is the operator's existing remedy.
- Cold-server first batches are slower (~2.8s window observed
  post-restart); tile cache makes repeat views fast.

##Verification
Contract test asserts the 400ms default and its application in
RadarMap paint updates; Resource Timing numbers above recorded from
prod browser this phase.
