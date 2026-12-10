# Phase 24 — Point Forecast Workflow Report

Target workflow: **click point → forecast information → forecast diagnostics →
sounding context**.

## Step-by-step as it exists

| Step | How it works today | Time | Class |
| --- | --- | --- | --- |
| Pick a point | the Forecaster Workspace sets the analysis point to the **map centre**; there is no "click here" on the map | 1,960 ms (workspace open) | **PARTIAL** |
| Forecast information | radar + satellite panes with the current product/tilt; METAR/ASOS stations via the Surface Observations workspace | radar 1–9 s cold, 30–330 ms warm | **WORKING** |
| Forecast diagnostics | the Atmospheric Analysis parameter grid (19 indices) at that point | observed 3.3 s cold / 0.1 s warm; model 0.84 s / 0.07 s | **WORKING** |
| Sounding context | Skew-T + hodograph at the same point | same fetch | **WORKING** |
| Re-point | close/leave the workspace, pan the map, re-open it | several clicks | **PARTIAL** |
| Choose model / valid time | not exposed in the panel (the route supports `model=` and `valid=`) | — | **GAP** |

## The one workflow break

Re-pointing is the break. During a live event an operator reads a sounding at the
target county, then wants the sounding 40 km west. Today that means leaving the
workspace (or using the compact radar card) and re-entering it. Everything after
re-pointing is fast and correct.

## Fixes ranked by operational utility

1. **P0 — keep the analysis point live.** The analysis panel should follow a map
   click (or the viewport centre with a small settle debounce), re-fetching the
   profile for the new point. The fetch is 0.1–3.3 s and the panel already
   re-renders on `lat`/`lon` change.
2. **P1 — expose model and valid time.** A model select (`gfs_seamless`,
   `icon_seamless`, `gem_global`, `ecmwf_ifs04`) and a valid-hour slider on the
   panel; both are already accepted by the route.
3. **P1 — convective-scale profiles.** Wire a convective model profile source so
   the low-level indices stop being interpolated across 25–50 hPa layers.
4. **P2 — analysis point marker on the map** so the operator knows which point
   the panel is describing (today only the coordinates are printed).

## What explicitly does not get built here

- No synthetic profiles, no "example soundings", no default CAPE/lapse values.
- No pseudo-model rendering: a model field without a verified source stays
  `NEEDS_SOURCE`.