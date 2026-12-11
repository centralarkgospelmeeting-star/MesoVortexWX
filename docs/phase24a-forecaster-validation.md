# Phase 24A — Forecaster and Workflow Validation: P0 Forecaster Tools

Mission: verify that the critical forecaster tools are *meteorologically useful*,
not merely functional. Each workflow is classified WORKING / PARTIAL /
UNAVAILABLE with evidence from the Phase 24 build (production, 2026-12-10).

## Master classification

| Workflow | Class | One-line evidence |
| --- | --- | --- |
| Sounding (observed) | **WORKING** | IEM RAOB profile, station + distance + observed time; SBCAPE 0 / MUCAPE 11 / CIN 8226 / LCL 163 m / SRH0-1 304 at a capped Kansas profile |
| Sounding (forecast) | **WORKING** | GFS 24-level profile, valid time and model named; SRH0-1 3193 at the same point |
| Skew-T | **PARTIAL** | data WORKING; diagram is not a skewed Skew-T and carries no adiabats/isohumes, so isotherm-area reading is non-standard |
| Hodograph | **WORKING** | wind path, 1/3/6 km markers, storm-relative trace, real storm motion |
| Point sounding workflow | **PARTIAL** | opens correctly and answers real numbers, but the analysis point cannot be re-pointed without leaving the workspace |
| Radar handoff logic | **WORKING** | search → site switch reaches the new site with a LOADING chip and the new tiles |
| Auto radar stability | **PARTIAL** | no flip-flop (0 immediate re-flips), but the nearest site changed on 23 of 24 drags when zoomed out |
| Lock radar mode | **UNAVAILABLE** | no explicit lock; the only control is turning auto-radar off |
| FastScan user behaviour | **WORKING** | does **not** arm on product/tilt/site changes; arms only on a new verified scan (code-gated) |
| Custom palette system | **PARTIAL** | 4 family-correct tables with previews; imported palettes are previewed but not applied to tiles |
| Per-product palettes | **WORKING** | `resolvePaletteForProduct` enforces the family server-side; wrong-family selections fall back |
| Local palette folder / import | **PARTIAL** | `.pal` import/export works and previews; the render pipeline is unchanged (stated in the UI) |
| Palette preview | **WORKING** | swatch bars per table (50 swatches in the workspace section) |
| Camera integration (DOT / traffic / weather cams) | **UNAVAILABLE** | `live-cameras` is `NOT_IMPLEMENTED` in the source registry |

## 1. Sounding validation

| Check | Result | Evidence |
| --- | --- | --- |
| Real source, no key | **PASS** | `/api/sounding/nearest` → IEM RAOB, key-free |
| Nearest-station fallback | **PASS** | Kansas point: KFRI (183 km) → KDDC → KLBF (224 km) answered; the UI reports station + distance |
| Profile resolution | **PASS** | 125 levels (KLZK 12Z), 205 levels (KMFL 12Z) |
| Consistent indices | **PASS** | SBCAPE/MLCAPE/MUCAPE/CIN/LI/SRH3-layer/shear/PWAT all computed from the same levels (matrix in `phase24-forecast-parameter-matrix.md`) |
| Tropical case sanity | **PASS** | KMFL: SBCAPE 567, MLCAPE 512, MUCAPE 587, CIN 1836, PWAT 1.38 in — a plausible December Miami morning profile |
| Capped winter case | **PASS** | KLBF: SBCAPE 0, MUCAPE 11, CIN 8226, LI −18.5 — a real capped profile reports zeros, not invented instability |
| No fabrication | **PASS** | unsupported terms print `DATA UNAVAILABLE` (MLCAPE/DCAPE when there is no positive area) |

## 2. Skew-T validation

**Data layer: WORKING.** Temperature, dew point, wind barbs, two parcel paths,
pressure grid.

**Diagram layer: PARTIAL.** The chart plots temperature horizontally against
pressure vertically with vertical isotherms — an emagram/Stüve-style grid, not
the Skew-T it is labelled as. Consequences for a forecaster:

| Standard Skew-T capability | This chart |
| --- | --- |
| Skewed isotherms so parcel/level areas read directly | vertical isotherms; area comparisons by eye are not valid |
| Dry/moist adiabats drawn on the grid | not drawn |
| Isohumes / mixing-ratio lines | not drawn |
| Wind barbs (pennants/half-barbs) | single 10 kt barbs per level |
| LCL/LFC/EL markers | computed and printed numerically, not marked on the chart |

The *numbers* are correct and the parcel path is the same integration the
indices use, so decisions made from the printed values are sound; the diagram
itself is the gap. Fix: draw the T axis at ~45° with real adiabats/isohumes, mark
LCL/LFC/EL, and render proper barbs.

## 3. Hodograph validation

| Check | Result |
| --- | --- |
| Wind path from real vectors | **PASS** |
| 1 / 3 / 6 km layer markers | **PASS** |
| Storm-relative trace from measured storm motion | **PASS** |
| Empty state names the missing field | **PASS** (`NO WIND PROFILE`) |
| Density behaviour | **PASS** — level count printed next to the indices |
| Per-level storm-relative barbs / helix annotation | **MISSING** (P2) |

## 4. Point sounding workflow

1 click → Forecaster Workspace → Expert radar/satellite panes + analysis panel
(1,960 ms in Phase 23). The panel shows source, station, distance, valid time,
Skew-T, hodograph and 19 indices. **Re-pointing is the break**: the analysis point
is the map centre at open time, so moving the target requires closing and
re-opening the workspace. Classified PARTIAL (data WORKING, workflow PARTIAL);
fix is roadmap R1 in `docs/phase24-readiness-roadmap.md`.