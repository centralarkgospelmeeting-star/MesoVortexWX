# Phase 30A Live Data Reliability Report

Rule honoured: no new products/datasets/AI/3D/cameras. Each item was
reproduced live or in code, then fixed at the root.

## P0 Level II feed reliability — FIXED (retry)
- **Actual:** one transient index/download failure poisoned a site for
  the 8s negative-cache window; the next tile request re-failed from
  cache with no second attempt.
- **Root cause:** `loadVolume` made a single attempt
  (index → download → decode) and remembered the failure.
- **Fix:** one retry of the whole load after 750ms before remembering
  the failure (`attemptLoad` in `lib/radar/level2-polar.ts`).
- **Verification:** tsc + suite; multi-site matrix from Phase 29D
  still green (all SR/base tiles 200).

## P0 Lightning reliability — FIXED (PATH resolution bug)
- **Actual:** GLM always "parser/runtime not available" (23ms fast-fail).
- **Root cause:** bare `'python3'` candidate checked with cwd-relative
  `fs.existsSync` — never found via PATH, so even a correctly equipped
  deployment without env vars could never spawn the decoder.
- **Fix:** bare names resolve through `PATH` directory search.
- **Verification (live):** route now spawns python3 and honestly
  reports `ModuleNotFoundError: netCDF4` on this deployment (which
  lacks netCDF4) — deployments with netCDF4 installed will now work
  with zero configuration.

## P0 Skew-T correctness — CAPE shading added
- Positive-buoyancy area (parcel warmer than environment) is now
  shaded between parcel path and temperature trace, drawn from the
  same `parcelPath`/`parcelAtHeight` values as the indices.
- Transform/labels from 29A re-verified (log-P, skewed isotherms).
  Wind barbs remain coarse (round(kt/10), no half-barb) — logged,
  unchanged.

## P1 Spotter click reliability — FIXED
- Position dots are 3.5–5px; clicks on the surrounding halo missed.
- Fix: halo layer now opens the same popup (click + pointer cursor);
  position layer unchanged. (Popup property mapping verified against
  live /api/spotter features: id/name/timeIso/ageMinutes present;
  movement fields honestly "MOVEMENT UNKNOWN" when feed lacks them.)

## P1 Quad-view clipping — FIXED
- Grid lacked `min-h-0` (rows could overflow the flex column) and
  pane labels could exceed pane width. Added `min-h-0` to grid/panes
  and `max-w + truncate` on pane labels.

## P1 Radar pill size discipline — FIXED
- Pills now compact below zoom 7 (8px font, tighter padding) and fade
  in over zoom 5–6 (Phase 29E) instead of full-size at the gate.

## Verification
See `verification.md`.
