# Phase 24 — Readiness Improvement Roadmap

Prioritised by operational utility during a live event, not by feature count.
Every item is a gap this phase measured; nothing here invents work.

## P0 — what blocks a live forecast decision

| # | Item | Why it is P0 | Evidence |
| --- | --- | --- | --- |
| R1 | **Live analysis point** — the panel follows a map click / settled viewport centre instead of being anchored once on entry | Re-pointing is the only break in the point-forecast workflow; today it needs leaving and re-entering the workspace | `phase24-point-forecast-workflow.md` |
| R2 | **Show which failed** — when both observed and forecast are unavailable, keep the exact reason on screen (already true) and add the nearest station + distance in the panel header, not only the JSON | The operator must know whether the point is 6 km or 224 km from the balloon | `phase24-sounding-audit.md` |

## P1 — what costs accuracy or time

| # | Item | Evidence |
| --- | --- | --- |
| R3 | Expose **model + valid hour** in the panel (route already accepts them) | `phase24-forecast-workspace-audit.md` |
| R4 | Wire a **convective-scale profile** source so low-level SRH/storm motion are not interpolated across 25–50 hPa layers | matrix density caveat (SRH 304 observed vs 3193 model at the same point) |
| R5 | **Convective-model map fields**: HRRR has 1/33 fields wired, RAP 0/33, NAM 0/33 | `phase24-model-integration-matrix.md` |
| R6 | **Analysis-point marker** on the map so the panel's coordinates have a visible reference | point forecast workflow |

## P2 — scope and polish

| # | Item | Evidence |
| --- | --- | --- |
| R7 | Hodograph per-level storm-relative barbs; helix-shear annotation | hodograph report |
| R8 | Parcel-source buttons (SB/ML/MU) on the Skew-T | both paths are already computed and drawn |
| R9 | DCAPE source tuning (choose the descent level from the level of minimum θe *below the LCL*, so moist profiles with a dry sub-cloud layer resolve) | matrix DCAPE row |
| R10 | Ensemble spread / plume / meteogram surface | out of measured scope; listed for completeness |

## Not on this roadmap

- No fabricated profiles, no example soundings, no default values.
- No pseudo-model fields: a model without a verified source stays labelled
  `NEEDS_SOURCE` in the registry.