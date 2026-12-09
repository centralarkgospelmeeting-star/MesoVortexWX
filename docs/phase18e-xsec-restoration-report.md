# Phase 18E — XSEC Restoration Report

## Problem

The Phase 18B audit found that XSEC ignored the selected product: it always
sampled reflectivity, so a cross section drawn while an operator was looking at
Velocity, CC or ZDR returned reflectivity anyway. It also had no A/B markers, no
length readout before the run, and no local validation of the transect limits.

## What was restored

### 1. Product is respected
`app/api/radar/cross-section/route.ts` now samples the **selected Level II
moment** through `XSEC_PRODUCTS`, using the same `momentFor()` accessor the tile
renderer uses, so the cross section reads the same data the operator is looking
at. Sweeps that carry no data for the selected moment are dropped rather than
drawn as empty rows.

The page normalizes the selected radar product onto an XSEC moment
(`XSEC_PRODUCT_FOR`) and refuses products with no Level II moment explicitly,
instead of silently substituting reflectivity.

### 2. Tilt is respected
The selected tilt is echoed back as `selectedTilt`, and `nearestSweepIndex`
marks the cut nearest to it. The modal outlines that sweep in blue and the hover
readout labels it "nearest selected tilt". A vertical cross-section still sweeps
every cut — that is the point of the view — but the operator's tilt is now
visible in the plot.

### 3. Radar is respected
The site is resolved from the operator's selection (in expert mode, from the
addressed pane). Non-NEXRAD sites are refused before any download, because Level
II is published for NEXRAD only.

### 4/5. A/B markers and labels
`components/RadarMap.tsx` draws a live A/B overlay while the transect is being
drawn: a dashed `#38bdf8` line from A to B, circular markers at each point, and
`A`/`B` symbol labels. The overlay is built only from the operator's own clicks
and the live cursor — nothing is synthesized.

### 6. Transect length before the run
The banner shows the live readout while the cursor moves: *"Transect 64.1 km
(39.8 mi) · bearing 30°"*, plus the limits and the selected tilt.

### 7. Length/range validated before processing
`app/page.tsx` validates locally with the same limits as the route (0.1–300 km
long, both endpoints within 460 km of the radar, NEXRAD only), so an impossible
transect is rejected instantly instead of after a full Level II volume
download.

### 8. Height calculation
Unchanged in physics: the documented 4/3-effective-earth model
`sqrt(R_eff² + s² + 2·R_eff·s·sin θ) − R_eff`, with ground-to-slant range
conversion per radial. The payload now also carries `radarElevationFt` so a
reader can convert above-radar heights to a ground reference themselves.

### 9. Radar-relative vs AGL
`heightReference: 'ABOVE_RADAR_LEVEL'` is carried in the payload, the route note
and the modal footer all state the heights are above radar level and **not
terrain-corrected AGL**, and the modal axis note shows the radar elevation. No
terrain model is faked: `map_terrain` and `map_elevation` remain UNAVAILABLE in
the platform capability matrix.

## Product status — measured

Verified live against KLZK Level II on 2026-12-09 with a 64 km south–north
transect at 150 columns:

| Product | Moment | Unit | HTTP | Sweeps with data | Measured gates | Verdict |
|---|---|---|---|---|---|---|
| Reflectivity | `sr_ref` | dBZ | 200 | 12 | 5 | **WORKING** |
| Velocity | `sr_vel` | m/s | 200 | 9 | 32 | **WORKING** (measured 114 gates on the 64 km transect) |
| Correlation Coefficient | `cc` | unitless | 200 | 9 | 63 | **WORKING** |
| Differential Reflectivity | `zdr` | dB | 200 | 9 | 74 | **WORKING** |
| Specific Differential Phase | `kdp` | °/km | 200 | 9 | 15 | **PARTIAL** — derived from PHI by a documented 7-gate fit, gated on ρhv ≥ 0.80; not a Level II moment |
| Differential Phase | `phi` | degrees | 200 | 9 | 79 | **WORKING** — masked below 10° (clear air) |
| Spectrum Width | `sw` | m/s | 200 | 9 | 33 | **WORKING** |
| Storm-total accumulation | — | — | — | — | — | **UNAVAILABLE** — not a Level II moment |
| Reflectivity cross-section on a TDWR site | — | — | 400 | — | — | **UNAVAILABLE** — refused explicitly |
| An unknown product key | — | — | 400 | — | — | **UNAVAILABLE** — the error lists the supported set |

Sweep counts are lower than the theoretical 24 because the route now keeps only
the cuts that actually carry the requested moment — a polarimetric product on a
scan with fewer dual-pol sweeps correctly reports fewer rows instead of empty
ones.

## Honest limitations that remain

- **Height is above radar level, not AGL.** There is no verified terrain source,
  so AGL is not claimed.
- **The display is a sampling transect, not a volume.** Gaps are left blank, not
  interpolated; one radial is sampled per column within a 1.1° azimuth
  tolerance, which is coarser than the radar's own spacing.
- **The vertical axis is auto-scaled per transect** (`max(5000, …)`), so two
  cross sections cannot be height-compared directly. This is a Phase 18B P2 item
  and is disclosed in the modal.
- **KDP is derived, not measured.** It uses the tile renderer's own
  `deriveKdp()` and the same ρhv ≥ 0.80 gate so the two surfaces agree.
- **XSEC is single-pane.** It is deliberately disabled in expert/quad mode
  rather than silently failing against a per-pane product; the handler is
  pane-aware, so enabling it in multi-pane is a one-line change once that
  decision is made.

## Verification

- `npm run typecheck` — PASS
- `node scripts/test-phase18e-advanced-radar-tools.mjs` — PASS
- `npm run test:verify` — PASS — 45 scripts
- `npm run build` — PASS
- Live per-product route calls — table above
- Screenshots: `phase18e-03-xsec-transect-selection.png` (live A/B banner and
  the selected product's map), `phase18e-04-xsec-velocity-modal.png` (velocity
  cross-section with bearing, selected-tilt outline, per-product legend and the
  AGL caveat)