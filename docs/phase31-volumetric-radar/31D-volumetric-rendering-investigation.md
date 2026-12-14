# Phase 31D — Volumetric Rendering Investigation

## Constraint context

- **Performance rule:** 2D radar remains primary. 3D must never slow Radar,
  Warnings, Soundings, or Expert Mode.
- **Honesty rule:** No fabricated tilts, no invented volume scans, no
  synthetic radar. Only real Level II data.
- **Current stack:** Next.js 14, React 18, MapLibre GL JS (canvas/WebGL hybrid
  for tiles), no existing WebGL/Three.js/deck.gl dependency.

## Investigation: WebGL / deck.gl / Three.js / GPU rendering

### Option A: Three.js

**Pros:** Mature, extensive examples for volumetric rendering, isosurfaces
(marching cubes), point clouds, and volume textures. Good TypeScript support.

**Cons:** Heavy dependency (~600KB+ minified), requires a separate WebGL canvas
alongside MapLibre's WebGL context (context contention on mobile/low-end GPUs),
steep learning curve for correct integration with React/Next.js.

**Verdict:** Not recommended for Phase 31. The performance rule (3D must never
slow 2D) is hard to guarantee with a second WebGL context competing for GPU
resources alongside MapLibre's tile rendering.

### Option B: deck.gl

**Pros:** Built on top of luma.gl (WebGL), designed for large geospatial
datasets, has `GridLayer`, `PolygonLayer`, `PointCloudLayer`, integrates with
React and MapLibre (as a MapLibre layer or standalone).

**Cons:** Still a significant dependency, WebGL context management complexity,
volumetric/isosurface rendering not built-in (would need custom shaders).

**Verdict:** Possible for 31E isosurface overlays if a lightweight proof of
concept shows no 2D impact. Not recommended as a first step.

### Option C: MapLibre GL JS custom layers (existing stack)

**Pros:** Zero new dependencies, shares the existing WebGL context, already
integrated with React/Next.js, MapLibre supports custom render functions via
`map.addLayer({ type: 'custom', ... })`.

**Cons:** Custom layers are low-level (raw WebGL calls), limited documentation,
no built-in volume/isosurface primitives.

**Verdict:** Recommended starting point. Any 3D rendering should first be
prototyped as a MapLibre custom layer to validate the "no 2D slowdown"
constraint before considering heavier dependencies.

### Option D: 2D canvas volumetric visualization (no WebGL)

**Pros:** Zero new dependencies, no GPU context contention, works everywhere.

**Cons:** Limited to 2D projections (e.g., height-colored cross-sections,
CAPPI-like plan views), not true 3D.

**Verdict:** This is what Phase 31A–31C already deliver (cross-sections,
vertical profiles). Sufficient for operational analysis without 3D.

## Recommendation

1. **Keep Phase 31A–31C (cross-sections, vertical profiles) as the primary
   volumetric analysis tools.** They are 2D projections of real Level II data,
   require no new dependencies, and cannot slow 2D radar.
2. **Prototype any true 3D (Phase 31E isosurfaces) as a MapLibre custom layer**
   first. Only add Three.js/deck.gl if the prototype proves no 2D impact and
   the isosurface requirement cannot be met with custom layers.
3. **Do not add Three.js/deck.gl dependencies in Phase 31.** The honesty and
   performance rules make the risk too high for the operational value.

## Isosurfaces (Phase 31E)

40/50/60/70 dBZ isosurfaces require a 3D grid of real Level II gates and
marching-cubes extraction. Without a committed 3D rendering path (see 31D),
isosurfaces should be represented as **2D cross-section contours** at each
isosurface level rather than fabricated 3D meshes.

## Live volume updates (Phase 31F)

Achievable without 3D: poll `/api/radar/volume?site=…` for new scan times, and
when a new volume arrives, auto-refresh open cross-sections and vertical
profiles. This is a polling layer on top of existing endpoints, no WebGL needed.

## Conclusion

No new WebGL/Three.js/deck.gl dependencies are added in Phase 31. Volumetric
analysis is delivered via 2D cross-sections and vertical profiles of real
Level II data. True 3D is deferred pending a separate performance-validated
prototype.
