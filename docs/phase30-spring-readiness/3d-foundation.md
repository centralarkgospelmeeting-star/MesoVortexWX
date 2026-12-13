# Phase 30 3D Foundation (Planning — No Volumetric Rendering Built)

## Current verified foundation (exists today)
- **Vertical slicing exists**: XSEC cross-section tool
  (`CrossSectionModal`) plots measured Level II reflectivity gates by
  distance along transect and estimated beam height — real gates,
  honest approximations labeled in UI.
- **2D remains primary** everywhere: radar, satellite, models,
  outlooks. The map "3D View" pitch control already states plainly
  that verified 3D radar rendering is UNAVAILABLE in this build.

## Deliberately NOT built here
Volumetric rendering, 3D hurricanes, and storm-structure 3D would
require new verified data pipelines (multi-tilt gate grids are
already decoded server-side for Level II tiles, but compositing
them into a volume with honest height assignment — 4/3-earth beam
model already used for min-CC — is a rendering project, not a
correctness fix). Shipping a fake volume would violate the
no-placeholder rule.

## Phased plan (future, performance-gated)
1. **Slice-first**: extend XSEC to multi-product (velocity dual-pol)
   and multiple parallel slices; measure render cost per slice.
2. **Volume cache**: per-volume multi-tilt gate grids cached
   server-side (shared with tile renderer), memory-bounded.
3. **Client volumetric spike** behind an explicit 3D mode flag:
   pre-rendered slab textures (no per-frame decode), budget:
   first frame <2s on the dev machine, pan/rotate without
   re-decode; 2D workflows untouched when flag is off.
4. **Hurricane structure**: only with a verified vertical-profile
   source (satellite/model), labeled as model-derived — never
   presented as observed volume.

Gate for each phase: correctness review + live performance
measurement before merging; 2D remains the default primary view.
