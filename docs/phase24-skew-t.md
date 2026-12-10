# Phase 24 — Skew-T Restoration

Rule: real data renders, and missing data states the reason.

## What the Skew-T draws now

| Element | Source | Status |
| --- | --- | --- |
| Temperature trace (red) | measured T at each profile level | **WORKING** |
| Dew point trace (green) | measured Td (or model dew point / RH-derived on the forecast path) | **WORKING** |
| Parcel path (dashed yellow, labelled) | `parcelPath()` — the same integration that computes the indices | **WORKING** |
| Mixed-layer parcel path (dashed yellow, labelled) | mean of the lowest 500 m, then the same integration | **WORKING** |
| Wind barbs (right edge) | measured wind direction/speed per level; levels without wind are skipped | **WORKING** |
| Pressure gridlines 1000→200 hPa | axis, not data | **WORKING** |
| Empty state | `NO SOUNDING PROFILE — temperature/pressure levels unavailable for this location` (drawn on the canvas) | unchanged, correct |

`docs/screenshots/phase24/02-sounding-forecast.png` shows both traces, both parcel
paths and the wind barbs together on the model profile.

## Display correctness fixes that came with it

1. **The panel no longer has a private lapse-rate formula.** Before Phase 24 the
   canvas drew `T - 9.8·h/1000 - 6·(h-LCL)/1000` while the indices used a
   different formula; the drawn path and the numbers could disagree. Both now
   call `parcelPath()`.
2. **No tropopause artifact.** The path stops at the EL crossing, so a moist
   parcel cannot be drawn (or integrated) as warmer than the stratosphere.
3. **Parcel is always shown at its own LCL** — the derived level every convective
   discussion references — even when the profile ends before it.

## Classification

**WORKING** for observed and forecast profiles. The only Skew-T content that
remains absent is what the source does not provide (e.g. a station with no
published launch today), and that is stated on the chart, not left blank.

## Remaining differences from a full analysis suite

- No hodograph-barb-style wind rendering on the Skew-T axis (barbs are drawn as
  shaft + 10 kt barbs, not full 50-kt pennants).
- No parcel forcing buttons (SB/ML/MU selection); the surface and mixed-layer
  paths are drawn and both CAPE variants are computed.
- Height axis is pressure/level driven; no optional AGL altitude grid.