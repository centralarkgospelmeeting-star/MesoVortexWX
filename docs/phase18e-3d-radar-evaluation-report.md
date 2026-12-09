# Phase 18E — 3D Radar Evaluation Report

## Question

Is the current "3D" feature true 3-D analysis, a pitched radar view, or a
visualization effect?

## Verdict: a pitcher camera over a flat raster — **PARTIAL**, and it is now
labelled honestly as **"3D View"**.

## Evidence

| Aspect | Reality | Evidence |
|---|---|---|
| What the control does | `map.setPitch(0–60°)` over a raster plane | `components/RadarMap.tsx` `setPitch` clamp 0–75 |
| Terrain | **None.** `map_terrain` and `map_elevation` are UNAVAILABLE in the platform capability matrix, and there is no `raster-dem` source | `lib/capabilities/platform-capabilities.ts` |
| Vertical exaggeration | **None** | no exaggeration code path anywhere |
| Draped / volumetric radar | **None.** Radar, satellite, models, outlooks and the rotation overlay are all `type: 'raster'` | `components/RadarMap.tsx` raster layer additions |
| Only real relief | A zoom-14 OpenFreeMap building extrusion, which is basemap-only and not radar data | `lib/map/basemap-styles.ts` |
| Default framing | globe projection with 60° pitch | `app/page.tsx` `DEFAULT_PREFS` |

So the feature is a **camera effect**: the radar image is tilted, not made
three-dimensional. Echo height is not represented; only its ground position is.

## Changes made in Phase 18E

Relabel honestly rather than claim a capability that does not exist:

| Location | Before | After |
|---|---|---|
| Settings slider | `3D Pitch/Tilt` | **`3D View · camera pitch/tilt`** with an explicit note: *"Camera pitch over the radar raster. This is a 3-D view, not a 3-D radar volume: there is no terrain, no vertical exaggeration, and no volumetric rendering. Verified 3-D radar rendering is UNAVAILABLE in this build."* |
| Settings site picker | `3D Radar Volumetric` | `3D View (camera pitch)` |
| Capability matrix | `radar_3d` named "Three-dimensional radar visualization" | `radar_3d` named **"3D View (camera pitch/tilt)"**, reason restated to require that volumetric rendering stay unclaimed, evidence updated to point at the new label and note |

`radar_3d` stays **PARTIAL** — the camera does work and is genuinely useful for
orientation — but nothing in the UI may now describe it as volumetric or as a
3-D radar volume.

## Known artifacts of the pitched view (documented, not fixed)

- **The map is destroyed and rebuilt on basemap change**, so a switch visibly
  snaps the camera back.
- **The map opens at CONUS** (`[-98.5795, 39.8283]`, z4.4), not the selected
  radar; the site fly-to only runs when range rings are enabled.
- **Projection is not synced across expert/quad panes** — camera sync mirrors
  center/zoom/bearing/pitch but not projection, so one pane can be a globe while
  its sibling is flat.
- **Camera sync uses `jumpTo`**, which cancels a sibling's `flyTo`.
- **Range rings fly the pane whenever the site changes** — with four panes this
  can drag sibling cameras.

These are Phase 18B P1 items and remain open; they are listed here because they
all surface through the same feature.

## What would make true 3-D possible

A draped or volumetric view needs a source with vertical structure. The app has
one: raw Level II, already decoded, contains multiple elevation cuts. XSEC
(Phase 18E Part 1) already samples that structure for a single transect. A
volume renderer would still require a gridding step this build does not do, and
a terrain source that is currently UNAVAILABLE — so **3-D radar remains
UNAVAILABLE and is not claimed**.

## Status

| Capability | Status |
|---|---|
| Camera pitch over radar (labelled "3D View") | **WORKING** |
| Terrain | **UNAVAILABLE** |
| Vertical exaggeration | **UNAVAILABLE** |
| Volumetric / draped radar rendering | **UNAVAILABLE** |
| Honest labelling of the above | **WORKING** (Phase 18E) |

## Verification

- `npm run typecheck` — PASS
- `node scripts/test-phase18e-advanced-radar-tools.mjs` — PASS, asserting the
  label, the note, the explicit UNAVAILABLE statement and the capability name
- `npm run test:verify` — PASS — 45 scripts
- `npm run build` — PASS
- `scripts/test-capability-consistency.mjs` — PASS (capability wording still
  matches the radar matrix)