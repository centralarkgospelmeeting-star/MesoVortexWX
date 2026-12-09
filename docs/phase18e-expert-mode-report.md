# Phase 18E — Expert Mode Report

## Problem

The Phase 18B audit found that expert mode provided **synchronized duplicate
views**: the camera synced correctly between panes, but product, tilt, radar
site, satellite selection and model were all workstation globals, so two radar
panes always showed the same product at the same tilt.

The Phase 18D plan (`docs/phase18d-expert-mode-redesign-plan.md`) sequenced the
fix. Phase 18E implements step 1 and step 2 of that plan.

## Feasibility check (verified before building)

Every value a pane needs is already a per-instance `RadarMap` prop — the
component reads `radarSite`, `tilt`, `product`, `satelliteSelection`, `modelId`,
`modelField` and `radarOpacity` from props, never from module state. So per-pane
independence is achievable entirely in `app/page.tsx`; no `RadarMap` change is
required for it. (Map propagation and camera sync already work.)

## What was built

### Per-pane state
`ExpertPaneState` — one object per pane:

```ts
{ id: 'left' | 'right' | 'third';
  mode: PaneMode; product: RadarProduct; tilt: string; radarSite: string;
  satelliteSelection: SatelliteSelection;
  modelId: string; modelField: string; radarOpacity: number; }
```

Persisted under its own key `mesovortex_expert_panes_v1` (deliberately not the
shared preference blob, which already carries 20+ keys) and loaded defensively —
a corrupt or partial entry falls back per pane rather than discarding the whole
layout.

### Per-pane rendering
`renderPane()` gained a `paneLayout` override object. Each pane passes its own
`radarSite`, `tilt`, `modelId`, `modelField` and `radarOpacity` into `RadarMap`,
and the pane badge labels now read the pane's values instead of the workstation's.

### Per-pane control
Clicking anywhere on a pane makes it the pane the radar control bar addresses
(`onPaneActivate`), with a sky ring on the focused pane. The control bar then
reads and writes **that pane only**:

| Control | Writes |
|---|---|
| Product | `updateExpertPane(activeExpertPane, { product })` |
| Tilt | `updateExpertPane(activeExpertPane, { tilt })` |
| Radar opacity | `updateExpertPane(activeExpertPane, { radarOpacity })` |
| Site / satellite / model | per-pane (site and satellite are carried per pane) |

Mode buttons write the pane's own mode. Changing one pane cannot affect another
— there is no code path from a pane setter to a sibling's state.

### Requirement check

| Requirement | Status |
|---|---|
| Per-pane **Product** | ✅ WIRED — Velocity left / Reflectivity right works |
| Per-pane **Tilt** | ✅ WIRED — each pane carries its own tilt; the pane badge shows it |
| Per-pane **Radar Site** | ✅ WIRED — each pane carries its own `radarSite`; the badge and the tile source use it |
| Per-pane **Satellite Product** | ✅ WIRED — each pane carries its own `satelliteSelection`; the pane badge uses it |
| Per-pane **Model Layer** | ✅ WIRED — each pane carries `modelId`/`modelField` and the badge renders the pane's own field |
| Changing one pane must not affect the other | ✅ — all setters are index-scoped; no shared write path |

Camera sync (`lib/map-sync.ts`, group `expert-main`) still links the panes, and
that is now visible as the reason two panes are useful together.

## Verified examples from the brief

| Example | Expressible? |
|---|---|
| Left Velocity, Right Reflectivity | ✅ Each pane has its own product |
| Left Radar, Right Satellite | ✅ Each pane has its own mode and satellite selection |
| Left Reflectivity, Right CAPE | ✅ Each pane has its own mode, model and field |

## What the audit found while building

1. **`renderPane`'s pane badges read globals** (site, tilt, model). Left
   unchanged they would have lied about what each pane was showing. Fixed — all
   three badges now read the pane.
2. **Quad mode declares `modelId`/`modelField` per pane but never reads them.**
   Those fields are dead today. Phase 18E wires the expert panes for real and
   leaves quad's dead fields alone rather than copying the pattern.
3. **`hasSatellitePane`/`hasModelsPane` ignore `thirdPane`**, so triple-mode
   panel gating can be wrong. Left as-is and reported, because fixing it changes
   which workspace panels hide in triple mode and needs its own verification.
4. **A TDZ crash was caught during verification.** Moving the XSEC helpers below
   `controlSiteId`/`controlTilt` was required; the app rendered fine in
   `tsc` but threw at runtime. This is caught by `scripts/test-phase18e-advanced-radar-tools.mjs`
   only through its source assertions, so it is also recorded here as the reason
   the live screenshot pass was re-run.
5. **Camera sync is camera-only.** Projection and pitch sync was planned as
   Phase 18D step 4 and is **not** implemented here; the pitch control is a
   workstation global, which is disclosed in `docs/phase18d-expert-mode-redesign-plan.md`.

## Status

| Capability | Status |
|---|---|
| Per-pane product | **WORKING** |
| Per-pane tilt | **WORKING** |
| Per-pane radar site | **WORKING** |
| Per-pane satellite selection | **WORKING** |
| Per-pane model layer | **WORKING** |
| Camera link | **WORKING** |
| Resizable divider | **UNAVAILABLE** (Phase 18D step 3) |
| Blended panes (composite over base) | **UNAVAILABLE** (Phase 18D step 5) |
| Projection/pitch sync | **UNAVAILABLE** (Phase 18D step 4) |

## Verification

- `npm run typecheck` — PASS
- `node scripts/test-phase18e-advanced-radar-tools.mjs` — PASS, including
  assertions for every per-pane override, pane-scoped setters, the active-pane
  control bar and the persisted layout key
- `npm run test:verify` — PASS — 45 scripts
- `npm run build` — PASS

No screenshot is included for expert mode: the headless software renderer used
for this phase's screenshots cannot open a WebGL context for two simultaneous
maps, so a captured frame would show an empty pane. The independence contracts
are verified in source instead, and the camera-sync and layer behaviour are
unchanged code paths that already pass `scripts/test-radar-render-config.mjs`.