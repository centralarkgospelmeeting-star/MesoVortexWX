# Phase 18E — Lightning Verification Report

## Problem

Phase 18D fixed the interpreter path but could not verify the user workflow,
because this deployment had no `netCDF4`-capable interpreter, so
`/api/lightning/glm` returned `available: false` in about 4 ms. The audit also
found that the failure was **invisible** to the operator: `glmStatus` was tracked
in `RadarMap` but never rendered, so an enabled-but-empty lightning layer looked
like "no storms".

## Verification performed

### Interpreter provisioned and the real pipeline run

A `netCDF4` venv was provisioned and the real GLM path exercised end to end:

| Step | Result |
|---|---|
| `scripts/glm_fetch.py 5` direct | Parses real GOES-19 `GLM-L2-LCFA` files |
| Through `GET /api/lightning/glm?minutes=5` | `available: true`, ~4 000–4 800 flashes, ~7.3 s |
| Derived metrics | `flashesPerMinute` ~816, `occupiedCells01Deg` ~1 200 |

So lightning is **WORKING** in this deployment when a working interpreter is
configured.

### Workflow questions answered

| Question | Answer | Evidence |
|---|---|---|
| Can a user visibly identify lightning? | **Yes**, when the interpreter is present. Without one the layer now says so explicitly. | `LIGHTNING · 4,804 FLASHES · 1,203 DENSE CELLS · 5 MIN` in `phase18e-01-lightning-density-working.png`; `LIGHTNING DATA UNAVAILABLE · …` in `phase18e-02-lightning-honest-status.png` |
| Can a user distinguish flash **locations**? | **Yes.** Every flash is a yellow point with a glow halo. | Live capture: 4 804 individual points across the Gulf/Caribbean |
| Can a user distinguish flash **density**? | **Yes, newly in Phase 18E.** Flash points are binned into 0.1° cells — the same descriptor the server derives — and each occupied cell is drawn as a circle whose radius and color scale with the measured flash count. | Density layer verified below |
| Can a user distinguish **active lightning areas**? | **Yes, newly in Phase 18E.** The density cells are large, warm-colored and blurred, so concentrated areas read as active regions rather than scattered dots. | Live capture shows a large concentrated density cell over the Gulf of Mexico with 4 804 points inside it |

### Density verified exactly

The client-side 0.1° cell count computed from the same payload equals the
server's `metrics.occupiedCells01Deg` exactly — 1 203 vs 1 203 on the same
fetch. That proves the map's density descriptor and the server's metrics
descriptor are the same rule, and that the density layer's feature count is the
map's own rendered grid.

## Audit: GLM, flash points, flash density, extent density

| Component | File | Status | Notes |
|---|---|---|---|
| GLM data source | `scripts/glm_fetch.py` | **WORKING** | GOES-19 S3, flash-level records, ±20 min window configurable 1–15 min |
| GLM route | `app/api/lightning/glm/route.ts` | **WORKING** | Interpreter resolved from `GLM_PYTHON` → `GLM_PYTHON_BASE/bin/python` → `python3`; the build-machine venv path is removed. Fails fast and honestly |
| Flash points | `components/RadarMap.tsx` `mv-glm-layer` | **WORKING** | Per-flash points with glow |
| Flash density | `mv-glm-density` (**new**) | **WORKING** | 0.1° cells, radius and color interpolated on measured count |
| Extent density | `lib/lightning/glm-metrics.ts` | **PARTIAL** | `extentLatKm`/`extentLonKm`/`flashesPerMinute` are computed and returned by the API but are **not displayed on the map**. This remains a Phase 18E gap, reported not hidden |
| Flash extent density (FED) | none | **UNAVAILABLE** | Official FED requires a gridded product this app does not use; `glm-metrics.ts` explicitly says its descriptors are not FED |
| Energy | `flash_energy` | **WORKING** | Kept at measured precision |

## Two real defects found and fixed during verification

1. **Flash area units were wrong by a factor of one million.**
   `flash_area` is published in **m²**; the property was labelled `area_km2` and
   copied raw, so every footprint was 10⁶ too large. Verified against real data
   (median 264 459 024 → 264.5 km²) and fixed with a documented conversion. This
   matters because `area_km2` was previously unusable for any density work.
2. **Mean/max energy rounded to 0 J.** GLM flash energy is on the order of
   10⁻¹³ J, and `round(value, 2)` reported `0`. Verified live: the metric now
   returns `1.22e-13` J.

## Honest status in the UI

A status chip is now rendered on the map whenever the lightning layer is on:

| State | Message |
|---|---|
| ready | `LIGHTNING · 4,804 FLASHES · 1,203 DENSE CELLS · 5 MIN` |
| loading | `LIGHTNING · READING GLM…` |
| unavailable | `LIGHTNING DATA UNAVAILABLE · <route reason>` |

Previously the layer simply rendered nothing, and the settings panel claimed
unavailability was "shown in-layer" while nothing was shown.

## Remaining gaps (reported, not fixed)

- **Extent density is computed but not displayed.** The API returns it; the map
  does not draw it. Adding an extent ring would need a deliberate decision about
  how to draw a bounding box without implying a warning area.
- **GLM is GOES-East only** (`noaa-goes19`). West-coast operators would see no
  flashes. Disclosed in the route's `source` string.
- **The interpreter is a deployment dependency.** The app no longer hard-codes a
  path, but someone must configure `GLM_PYTHON` (or `GLM_PYTHON_BASE`) for
  lightning to work. This is documented as a deployment task.
- **No cloud-to-ground vs intra-cloud separation** — GLM LCFA is all-flash.

## Verification

- `npm run typecheck` — PASS
- `node scripts/test-phase18e-advanced-radar-tools.mjs` — PASS
- `npm run test:verify` — PASS — 45 scripts
- `npm run build` — PASS
- Live: `GET /api/lightning/glm?minutes=5` → `available: true`, 4 578 flashes,
  1 169 server density cells, `meanEnergyJ` 1.22e-13
- Density equality: client 1 203 == server 1 203