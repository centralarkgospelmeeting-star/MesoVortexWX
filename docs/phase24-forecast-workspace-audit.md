# Phase 24 — Forecast Workspace Audit

The Phase 23 feedback was: "the workspace exists but may not provide operational
forecasting utility". This audit states what a forecaster can actually do on it
today, what remains unavailable, and which workflows break.

## What the Forecaster Workspace gives you

Entry: menu → **Open Forecaster Workspace** (one click, 1,960 ms measured in
Phase 23). It:

1. switches to Expert Mode with **Radar | Satellite** side by side (synced
   camera),
2. sets an analysis point at the map centre,
3. opens the **Atmospheric Analysis** panel at that point (Skew-T + hodograph +
   parameter grid + PNG export).

From there the operator can re-point by reading the panel only for the viewport
centre; deeper analysis is available through the XSEC tool and the radar product
drawer (as audited in Phase 23).

## What works today (evidence)

| Capability | Evidence |
| --- | --- |
| Observed balloon profile, temperature/dew point/wind | `01-sounding-observed.png`, matrix numbers |
| Model profile (GFS), temperature/dew point/wind | `02-sounding-forecast.png`, matrix numbers |
| Skew-T with T/Td, surface + mixed-layer parcel paths, wind barbs | `02-sounding-forecast.png` |
| Hodograph with layer markers and storm-relative trace | `02-sounding-forecast.png` |
| 19 indices computed from real levels, `DATA UNAVAILABLE` when unsupported | matrix |
| PNG export of the analysis | panel header button |
| Radar + satellite pairing while analyzing | `02-sounding-forecast.png` |

## What remains unavailable

| Gap | Class | Evidence |
| --- | --- | --- |
| Analysis point is fixed to the viewport centre; no "click to re-locate" while the panel is open | **P1** | panel has no map-click handler; the point is set once on entry |
| Model profile density: 24 pressure levels (no convective-scale model) | **P1** | matrix density caveat |
| HRRR/RAP/NAM profile access (only GFS/ICON/GEM/ECMWF global profiles) | **P1** | route allow-list; `phase24-model-integration-matrix.md` |
| DCAPE in the measured profiles (no negative area found) | **P2** | matrix |
| Ensemble spread / plume / meteogram | **P2** | not built; no fabricated substitute |
| Sounding at an arbitrary clicked point *without* opening the workspace | **P1** | the panel opens from the Forecaster Workspace only |

## Which workflows break

1. **"Where is the instability?" on a *specific* target.** The operator must pan
   the map, close the workspace, and re-open it to re-point the analysis. That is
   a workflow break during a live event.
2. **"Compare this model run to the sounding."** The model profile is one model
   with no hour selector in the UI (the route accepts `valid=` and `model=` but
   the panel does not expose them).
3. **"What changed since 12Z?"** No forecast-hour stepping in the panel.

## Verdict

The workspace went from "empty panels" to "a working sounding workstation on real
data" in this phase. The remaining breaks are about **re-pointing and choosing the
model/time**, not about data.