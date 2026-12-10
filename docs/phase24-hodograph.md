# Phase 24 — Hodograph Restoration

## What the hodograph draws now

| Element | Source | Status |
| --- | --- | --- |
| Wind profile trace (blue) | measured wind speed/direction per level, sorted by height | **WORKING** |
| Speed rings (10/20/30/50 kt) | axis | **WORKING** |
| 1 / 3 / 6 km layer markers with labels | nearest measured level to each depth | **WORKING** (Phase 24) |
| Storm-relative trace (dashed pink, labelled) | observed storm motion (Bunkers right-mover on the measured 0–3/0–6 km winds) subtracted from the real winds | **WORKING** (Phase 24) |
| Storm motion line | `dir° / speed kt (real winds)` | **WORKING** |
| Empty state | `NO WIND PROFILE — wind direction/speed levels unavailable for this location` | unchanged, correct |

`docs/screenshots/phase24/02-sounding-forecast.png` shows the hodograph with
layer markers and the storm-relative trace alongside the wind path.

## Verification

- Observed profile at 39.83/-98.58 (nearest launch KLBF, 224 km): storm motion
  338° / 157 kt, SRH 0–1 304, 0–3 405, 0–6 977 m²/s², 0–6 km shear 27 kt.
  (Winds aloft in that profile are strong, so the "storm motion" is a jet-level
  value; the panel labels it "real winds" and shows the layers it came from.)
- Forecast model profile at the same point: storm motion 338°/157 kt, SRH 0–1
  3193, 0–3 4312, 0–6 5293 — see the matrix for the density caveat that applies.

## Classification

**WORKING** for the wind profile, layer markers, shear layers and storm-relative
vectors. **PARTIAL** by density: on the 24-level model profile, the "0–1 km"
vector is an interpolation between sparse levels, so the low-level SRH numbers
are less trustworthy than on an observed profile. The panel states this.

## Remaining gaps

- Storm-relative vector *barb heads* are not drawn per level (only the trace).
- No helix-shear / critical-angle annotation.
- The hodograph is capped at the profile's top level; no separate altitude
  scale is printed next to the trace.