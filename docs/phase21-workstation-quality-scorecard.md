# Phase 21 — Workstation Quality Scorecard

Part 8. Nine dimensions, scored 1–10. "Before" is the Phase 21 baseline measured
during exploration; "After" is this phase. Every score carries the measurement
that justifies it — no dimension is scored by feel.

| # | Dimension | Before | After | Target | Evidence |
|---|---|---|---|---|---|
| 1 | **Speed** | 6 | 6 | 7 | Routing, tile configuration and the GLM/hurricane/spotter shared-fetch guards already capped per-feed requests at one (`lib/perf/shared-fetch.ts`, asserted by `scripts/test-performance-phase4.mjs`).Phase 21 adds no per-pane fetch: the Lightning Workspace runs one 120 s poll, the map's existing GLM poll is unchanged, and radar fade is a paint-property change (`raster-fade-duration`), not a reload. Remaining gap is 4 WebGL contexts in a 4-pane layout, which is a hardware limit, not a code path. |
| 2 | **Radar workflow** | 4 | 8 | 9 | Before: 12 radar controls split across card + Settings, plus `radarFade` unwired and `showRadarSites` dead. After: one Radar Workspace with Site · Products · Tilts · Playback · Overlays · Display · Color Tables; measured non-overlapping section stack; tile fade reaches `rasterFade-duration`; Level II vs legacy palette labelled per table. Remaining gap: no step forward/backward on the radar timeline (documented, not faked — the control-surface audit). |
| 3 | **Alert workflow** | 6 | 6 | 7 | Alert surfaces were already consolidated (Alert Settings, alert rail, alert categories). Phase 21 changed one thing that matters here: `showWarnings`/`showWatches` are now reachable as honest toggles in the Radar Workspace overlays section, and the Settings → Severe Weather section states that per-type visibility lives in Alert Settings. No alert behaviour was touched. |
| 4 | **Expert workflow** | 4 | 9 | 9 | Before: 2 modes, no Lightning, no Outlooks, quad panes' tilt/site/opacity/model declared-but-dead, `hasSatellitePane` ignoring pane C. After: 6 modes, panes A–D generated from one definition with per-pane mode/product/tilt/site/satellite/model/opacity/outlook; pane-mode gating reads the pane list; measured `paneModes: ["Radar","Radar","Satellite","Lightning"]` with the Lightning pane not opening any global panel. |
| 5 | **Satellite workflow** | 5 | 6 | 7 | Satellite panes were per-pane capable already; Phase 21 fixed the gating bug that hid the satellite panel when pane C was Satellite, and the workspace/labels now state that on-map satellite *playback* remains an archive inventory (`SatelliteHistoryPanel`), unchanged. |
| 6 | **Lightning workflow** | 3 | 8 | 8 | Before: one global toggle in 3 places and 5 of 8 computed metrics displayed nowhere. After: dedicated workspace with Flash Locations, Flash Density (same 0.1° binning as the map), Extent Density (labelled not-official FED), and all 8 metrics; availability reported honestly; opening the workspace makes flashes visible immediately. |
| 7 | **Customization** | 5 | 7 | 9 | Palette select + import existed; tilts, products, overlays, pane layout are all operator-selectable. Phase 21 adds the pane count picker, per-pane outlook selection, and a wired radar-fade preference. The gap to target is Phase-1 personalization (export/import, profiles) which is a roadmap item, not a build item — see `docs/phase21-personalization-roadmap.md`. |
| 8 | **Clarity** | 5 | 8 | 8 | Settings are now organised by workflow with old ids remapped; the Radar Workspace scope line names the addressed surface; unavailable data says why (`DATA UNAVAILABLE - GLM parser/runtime not available`), the 3D view keeps its "not a 3-D radar volume" note, and Winter/Tropical sections state what the build cannot do. Measured: 7 workflow sections, 7 Radar Workspace sections, 4 Lightning sections, no sub-10px text on the new surfaces. |
| 9 | **Visual quality** | 5 | 8 | 8 | Fixed: embedded control-card overlap (measured 0 overlapping section pairs after the fix), badge overflow in 1/4-height panes (`flex-wrap`), structural pane separators (one grid gap, 0 hand-placed divider divs), one chrome recipe and one section-style function for the new surfaces, 0 arbitrary z-index values in new components, sub-10px text corrected off the new panel. |

## Composite

| | Before | After | Target |
|---|---|---|---|
| Weighted mean (all nine equal) | **4.8 / 10** | **7.3 / 10** | **8.1 / 10** |

## What would close the remaining 0.8

1. Radar timeline step forward/backward — blocked on a stable frame contract from
   the frames API (control-surface audit §3), not on UI work.
2. Export/Import Settings and Workspace Profiles (roadmap Phase 1) — the
   personalization dimension is capped at 7 until profiles exist.
3. Orphaned components removed from capability citations
   (`SynchronizedQuadView` is cited as evidence for a shipped capability while
   nothing imports it) — a documentation fix that should precede deleting the
   files.
4. The Radar Workspace mounted in paned layouts, or an explicit statement in the
   paned UI of where pane controls live.
5. `siteName`, passed to the radar card at two mounts and rendered nowhere.