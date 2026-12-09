# Phase 18D — Expert Mode Redesign Plan

**Plan only.** Phase 18D does not implement this; it documents the design so the
work can be scheduled and reviewed on its own.

## What expert mode is today

| Aspect | Current behavior | Evidence |
|---|---|---|
| Panes | 2 (3 with Triple), fixed 1 px divider, no drag resize | `app/page.tsx` expert layout |
| Camera | **Synchronized** across panes | `paneProps` passes `syncGroup="expert-main"` → `lib/map-sync.ts` mirrors center/zoom/bearing/pitch |
| Product | **Shared global** `product` for every radar pane | `productForMode(paneMode)` returns the global product |
| Tilt | **Shared global** `tilt` | single `setTilt` |
| Radar site | **Shared global** `radarSite` | single state |
| Satellite selection | **Shared global** (one pane's change mutates the other) | `onSatelliteSelectionChange` writes global state |
| Model | **Shared global** `modelId`/`activeModelField` | `RadarMap` reads them from global `paneProps` |
| Bottom control bar | Follows the **left** pane only | `controlMode = expertMode ? leftPane : tab` |
| Projection | Not synced (only the camera is) | `lib/map-sync.ts` |
| Playback | Never — `loopAvailable` is false except for the two products with verified archive | `app/api/nexrad/frames/route.ts` |

Consequence: the tooltip says *"Pair any two modes side-by-side with
synchronized camera movement"* and that is exactly what it does. It cannot do
layered analysis because every radar pane renders the same product at the same
tilt for the same site.

Quad View is currently the more capable surface: it has per-pane product (six
choices) but still shares tilt, site, model and satellite selection, and it has
a fixed 2×2 grid.

## Design goals

1. **Per-pane product and tilt** for radar panes, so REF | VEL | CC | SR-V can
   be compared at the same instant with the same camera.
2. **Per-pane opacity and blend**, so a second product can be layered over the
   first instead of only side-by-side.
3. **Optional camera link** (default on), with a visible state, because linked
   cameras are the reason to have two panes at all.
4. **A resizable divider**, because a fixed 50/50 split wastes space.
5. **Sync that carries projection** and uses `easeTo` rather than `jumpTo`, so a
   fly-to in one pane does not snap its sibling.
6. **Never claim what the pipeline cannot deliver**: panes whose product has no
   verified archive must not offer playback in that pane.

## Proposed data model

```ts
type ExpertPane = {
  id: 'left' | 'right' | 'third';
  mode: 'Radar' | 'Satellite' | 'Composite' | 'Models';
  product: RadarProduct;     // per pane, validated against the capability matrix
  tilt: string;              // per pane, reset to cap.tiltSupport[0] on product change
  opacity: number;           // per pane, applied as a paint property
  blend: boolean;            // when true, the pane's raster composites over the linked pane
  cameraLink: boolean;       // per pane opt-out
};
```

Persist as one key (`mesovortex_expert_panes_v1`) rather than adding six more.
The existing pref blob already carries 20+ keys; this is the moment to stop
adding them.

## Interaction model

- Pane header shows mode, product, tilt and opacity, with a product picker that
  filters to the selected tilt's available tilts (reusing the Phase 18C
  `/api/radar/tilt-availability` probe).
- Camera link is a per-pane toggle with an explicit `LINKED` / `FREE` chip, so
  the operator can always tell why a pane is or is not moving.
- Dragging the divider resizes; a double-click resets to 50/50.
- `blend` is opt-in per pane and defaults to off, because a blended radar image
  is easy to misread.

## Sequencing

| Step | Work | Risk |
|---|---|---|
| 1 | Add the `ExpertPane` state and per-pane product/tilt, keeping the existing two-pane layout and camera link | Low — additive; the global product stays as the default for each pane until a pane is changed |
| 2 | Per-pane opacity applied as a paint property (reuse the Phase 18C opacity path) | Low |
| 3 | Resizable divider | Medium — layout only |
| 4 | Extend `lib/map-sync.ts` to carry projection and use `easeTo` | Medium — touches quad mode too, so it must be verified in both |
| 5 | `blend` (raster compositing across panes) | High — needs a deliberate render order and a clear disclosure that the image is a composite, not a product |

## Why this is not in Phase 18D

The Phase 18D brief lists expert mode as a *plan* deliverable and forbids new
features. Steps 1-3 are mechanical; step 5 changes what the operator is looking
at and needs its own verification pass, including a screenshot set and a test
that a blended pane can never be mistaken for a single product.

## Related fixes already landed that this plan depends on

- Phase 18C `/api/radar/tilt-availability` — the per-pane tilt picker needs it,
  otherwise a pane can be set to a tilt the upstream is not serving.
- Phase 18C opacity-as-paint-property — the per-pane opacity path reuses it.
- Phase 18B P1-15/P1-16 — per-pane tilt also fixes the quad-pane tilt-bypass and
  cold-start product/tilt mismatch, because tilt validation moves with the pane.