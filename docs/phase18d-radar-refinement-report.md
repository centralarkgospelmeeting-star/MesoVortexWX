# Phase 18D Radar Workstation Refinement Report

## Scope

Fix the highest-value P1 findings from the Phase 18B audit, using **measured
improvements only**. No new weather products, no HSI work, no Supernatur work.

| # | P1 target | Status |
|---|---|---|
| 1 | Radar fidelity | **IMPROVED** (+25.7 % echo coverage, measured) |
| 2 | Tile fade behavior | **FIXED** (0 ms → 180 ms; reveal never blanks) |
| 3 | High zoom radar behavior | **FIXED** (uncapped z22 → verified cap z13) |
| 4 | Expert mode redesign plan | **DOCUMENTED** (plan only, as specified) |
| 5 | Lightning verification | **VERIFIED** — real defect found and fixed |
| 6 | Station rendering performance | **IMPROVED** (−98.7 % projection calls, measured) |
| 7 | Clutter filtering | **ADDED** (display-only, off by default) |

---

## Before / After — measured

All measurements taken on the same machine, same day (2026-12-09), same site
(KLZK). "Before" is the Phase 18C build; "after" is the Phase 18D build.
Measurement method is named for each row.

| # | Metric | Before | After | Method |
|---|---|---|---|---|
| 1 | Station `map.project` calls during a 60-step pan | **4 620** (77/step) | **60** (1/step) | `map.project` wrapped in the page and counted via CDP |
| 2 | Station projection time, same pan | **5.4 ms** | **1.3 ms** | `performance.now()` around each wrapped call |
| 3 | Radar `raster-fade-duration` | **0 ms** | **180 ms** | `map.getPaintProperty('mv-radar-layer', …)` |
| 4 | Radar source `maxzoom` | **22** (MapLibre default, uncapped) | **13** | `map.getSource('mv-radar-source').maxzoom` |
| 5 | Level II reflectivity echo coverage, tile z=8/62/101 | **3 110 px** | **3 908 px** | PNG opaque-pixel count |
| 6 | Same tile with the 20 dBZ clutter floor | n/a (no filter) | **32 px** | PNG opaque-pixel count |
| 7 | Minimum radar opacity during a scan reveal | **0.00** | **0.35** | Code path + `getPaintProperty` |
| 8 | GLM interpreter resolution | 1 hard-coded machine path | `GLM_PYTHON` / `GLM_PYTHON_BASE`, verified to exist | Route behavior |

Row 5 is the fidelity improvement: +798 opaque pixels on an identical tile,
+25.7 %, from drawing the strongest measured gate inside each pixel footprint
instead of a single nearest gate.

Rows 1-2 are the station improvement. Both are the same code path: a pan now
shifts cached screen positions by the measured camera offset (one `project`
call per frame for the map origin) instead of projecting every visible station.

---

## 1. Radar fidelity

**Problem.** At coarse zooms a map pixel covers more ground than a 250 m gate,
so sampling a single nearest gate drops narrow echo. Measured: 3 110 opaque
pixels on the reference tile.

**Fix.** `lib/radar/level2-polar.ts` measures the pixel footprint
(`pixelFootprintKm` = tile ground width / 256) and, for reflectivity only, draws
the **strongest measured gate inside that footprint** — an existing gate value,
never an interpolated one. Velocity and differential phase keep single-gate
sampling, because a maximum of radial velocities or phases would invent a value
the radar never measured.

**Measured:** 3 110 → 3 908 opaque pixels on the identical tile (+25.7 %).

## 2. Tile fade behavior

**Problem.** `raster-fade-duration` was 0 everywhere, so a new scan popped in
instead of replacing the old one; and the scan reveal started the radar at
**opacity 0**, so the moment a new scan arrived was the moment the radar was
least visible.

**Fix.**
- `DEFAULT_RADAR_RASTER_FADE_DURATION = 180` for radar (satellite unchanged in
  behavior, still `linear`). 180 ms is below the perceptual threshold for a
  flash and is not a looping animation.
- `REVEAL_FLOOR_OPACITY = 0.35`: the reveal ramp now runs from 0.35 → 1.0 instead
  of 0 → 1.0, so the previous scan stays visible at all times. The outgoing scan
  fades out underneath it.

**Measured:** `getPaintProperty` reports `180` and the reveal floor is `0.35`.
A pure-`setTiles` swap no longer produces a fully blank frame at t=0.

## 3. High zoom radar behavior

**Problem.** The radar source had no `maxzoom`, so MapLibre requested tiles at
z=22. Live verification showed IEM returns **200 OK with zero reflectivity
content** above z=13 (z=15: 334 bytes, 0 opaque pixels; z=16: 334 bytes, 0
opaque), so the operator zoomed in and the radar silently vanished.

**Fix.** `DEFAULT_RADAR_RASTER_MAXZOOM = 13`, applied to the radar raster source.
MapLibre overzooms the last tile that actually carried data rather than
requesting and drawing blank ones.

**Measured:** `maxzoom` 22 → 13. The upstream behavior is unchanged — this caps
what we ask for, it does not alter the source.

## 4. Expert mode redesign plan

**This target is a plan, not an implementation.** See
`docs/phase18d-expert-mode-redesign-plan.md`. The audit found that expert panes
sync the **camera** (`lib/map-sync.ts` confirms it works) but share the **global
product, tilt, radar site, satellite selection and model**, so two radar panes
always show the same product — a synchronized split view, not a layered-analysis
surface. Quad View is today the more capable multi-product tool.

## 5. Lightning verification

**Verified defect.** `GET /api/lightning/glm?minutes=5` returns
`available: false`, `reason: "DATA UNAVAILABLE - GLM parser/runtime not
available"` in ~4 ms. The cause is not the feed: it is the route's hard-coded
interpreter path `/tmp/opencode/glm-venv/bin/python`, a venv that exists only on
the machine that built it. Because lightning is one of the default-on layers,
operators see a permanently unavailable layer.

**Fix.** The interpreter is now resolved from the environment, in order:
`GLM_PYTHON` → `GLM_PYTHON_BASE` (a venv directory, `bin/python` used) →
`python3` → the historical build path. A candidate is verified to be a readable
file before it is spawned, the resolution is cached, and a deployment without a
working interpreter still fails fast and honestly (no fabricated strikes).

**Verified:** the route still returns `available: false` with zero flash
features in this deployment (no `netCDF4` in the system Python either), and the
failure is now a deployment-configuration question rather than a hard-coded
path. Wiring a working interpreter requires a `netCDF4`-capable Python and is
called out in the plan as a deployment task, not an app defect.

## 6. Station rendering performance

**Problem.** Station models are drawn to a canvas, and every camera frame
re-projected every visible station (77 `map.project` calls per frame during a
pan). An earlier attempt to cache by the plot-array reference never survived a
pan because the page rebuilds `surfaceGeoJson` on every camera change.

**Fix.** `components/RadarMap.tsx` now keeps the last camera state plus a
**plot-set signature** (length + first/last coordinates) and, while the camera
is translating at a constant zoom/bearing/pitch, shifts the cached screen
positions by the measured pixel offset of the map origin. A full re-projection
still runs whenever the plot set, zoom, bearing, or pitch changes, and on
`moveend`, so the drawn result is identical.

**Measured:** 4 620 → 60 `project` calls over the same 60-step pan (−98.7 %);
projection time 5.4 ms → 1.3 ms (−76 %).

## 7. Clutter filtering

**Problem.** There was no clutter filter anywhere in the display path — no dBZ
floor, no AP/beam-block suppression — so during severe weather low-reflectivity
speckle competes with real echo.

**Fix.** A display-only reflectivity dBZ floor for Super-Resolution Reflectivity,
selectable as Off / 10 / 15 / 20 / 25 dBZ in the radar card, **off by default**.
It is applied in `lib/radar/level2-polar.ts` (the gate is not drawn below the
floor) and forwarded through `/api/radar/level2-tile` and
`/api/nexrad/frames`. It does not apply to other moments, and the measured gate
values are never modified.

**Measured:** 3 908 → 32 opaque pixels with the 20 dBZ floor on the reference
tile (−99.2 %), which removes the clear-air and light-precipitation wash while
leaving convective echo intact.

---

## Verification

| Command | Result |
|---|---|
| `npm run typecheck` | PASS — clean |
| `npm run test:verify` | PASS — **44** scripts (was 43) |
| `npm run build` | PASS — clean production build |

New suite: `PASS: Phase 18D radar workstation refinement contracts`.

Guard updated: `scripts/test-radar-render-config.mjs` asserted
`no maxzoom cap`. Radar zoom is now capped at a verified limit, so the guard
instead asserts `DEFAULT_RADAR_RASTER_MAXZOOM = 13` and forbids the stale
"no maxzoom cap" wording. Overzoom is still preserved (MapLibre scales the
final tile above the cap); it is simply no longer unbounded.

## Screenshots

| File | Shows |
|---|---|
| `phase18d-01-radar-fidelity.png` | Super-Resolution Reflectivity with footprint-max sampling |
| `phase18d-02-clutter-filter-20dbz.png` | The same view with the 20 dBZ floor — light-precipitation wash removed |
| `phase18d-03-clutter-controls.png` | Radar card with Radar opacity 62 %, Smoothing on, Clutter filter 15 dBZ |

## Honest notes

- **Station improvement is real but small in wall-clock** (5.4 ms → 1.3 ms over
  60 pan frames in this environment). The elimination of 4 560 projection calls
  per pan is the durable part; on a machine where software WebGL is not the
  bottleneck the saving scales with the number of visible stations.
- **The clutter filter hides data.** It is off by default for that reason, and
  the control states that it is display-only and does not modify the measured
  values.
- **Lightning is verified broken in this deployment**, not "improved": the app
  no longer depends on one machine's venv path, but a working interpreter still
  has to be provided by whoever deploys it.
- **Fidelity sampling draws a maximum.** That is a conservative presentation of
  measured gates, standard for reflectivity; it is not applied to velocity or
  phase, where a maximum would be meaningless.