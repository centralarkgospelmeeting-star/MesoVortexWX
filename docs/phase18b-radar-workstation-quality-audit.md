# Phase 18B Radar Workstation Quality Audit

**Audit only. No code was changed in this phase.**

## Mission

Users report MesoVortexWX feels less comfortable than WeatherWise during live
severe weather. This audit determines why, with measured evidence rather than
impressions.

## Method

| Evidence type | Source |
|---|---|
| Live tile probes | Direct HTTP + PNG pixel analysis against IEM RIDGE, the app's own `/api/radar/level2-tile`, `/api/nexrad/frames`, and MRMS |
| Timing measurements | Cold vs warm Level II volume download per site; IEM raster latency |
| Code trace | `components/RadarMap.tsx`, `app/api/*`, `lib/radar/*`, `app/page.tsx`, `lib/map-sync.ts`, `app/globals.css` |
| Contract records | `lib/radar/capability-matrix.ts`, `lib/radar/render-config.ts` |

Everything below was measured on **2026-12-09** against KLZK unless stated.

---

# 1. Audit by area

## 1.1 Radar Performance

**Measured cold-start cost of the Level II (super-resolution) path:**

| Site | First tile (cold volume) | Second tile (warm) |
|---|---|---|
| KFWS | 4.83 s | 0.015 s |
| KTLX | 6.12 s | 0.029 s |
| KSHV | 8.58 s | 0.068 s |
| KLZK (warm) | — | 0.052 s |
| IEM raster N0B | — | 0.115 s |

The Level II route S3-lists the latest volume, downloads the whole `.gz2`
(up to a 50 MB safety cap), decodes it, and *then* renders the first tile. A
radar view at z=8 needs roughly 9–16 tiles; the first one bears the whole
volume download.

**Per-frame and per-interval work found in `components/RadarMap.tsx`:**

| Item | Cadence | Cost |
|---|---|---|
| FastScan poll → `updateRadar` | 10 s | frames API + full tile re-request |
| Lightning poll | 120 s | full GeoJSON `setData` replacement; the API **spawns a Python subprocess** each call (`app/api/lightning/glm/route.ts:18`) |
| Spotter poll | 60 s | GeoJSON refresh |
| Hurricane poll | 300 s | GeoJSON refresh |
| Warning emergency dash flip | 1.4 s | `setPaintProperty` on the warnings line |
| Rotation halo pulse | 1.1 s | `setPaintProperty` ×2 |
| FastScan reveal | rAF, ~1 per frame, 6 s | rebuilds the sweep wedge GeoJSON and calls `setData` **every frame**, plus a second raster source for the previous tile |
| Station-model canvas | per pan/zoom frame | `drawStationModels` for every visible station, O(stations) per frame (`components/RadarMap.tsx:1294`, `:1315-1318`) |
| Max-Ref / Ref-X recompute | every `updateRadar` (10 s) | downloads and decodes up to 30 frame PNGs, 262 144 per-pixel RGB searches (`lib/max-reflectivity.ts:88-106`), then PNG-encodes — synchronously on the main thread |
| `radar-flash-active` | `infinite` 0.72 s | `filter: brightness(1.75) contrast(1.5) saturate(2) drop-shadow()` **plus an opacity change on the entire map container** (`app/globals.css:172-185`, applied at `components/RadarMap.tsx:3109`) |

All intervals are correctly gated by `isPageVisible()`, which is good — this is
a genuine performance guard and it is used consistently. The default Off/On
layer stack is the problem here: `DEFAULT_PREFS` turns on lightning, watches,
warnings, MCD, spotters, spotter reports, metars, mesonet, storm tracks,
counties, tornado analysis and hurricanes at once (`app/page.tsx:319-331`) —
roughly 14 simultaneous overlay layers, each with its own re-tile cost. The
default is also `projectionMode: 'globe'` with `mapPitch: 60`
(`app/page.tsx:300-301`), so the first paint is a steeply tilted globe, which is
markedly more expensive to redraw than flat mercator and is a strong candidate
for the "less comfortable" complaint on its own.

**Direct WeatherWise comparison:** the reference implementation wires smoothing
straight into the raster resampler — `mvwx.patch:1767`:
`'raster-resampling': smoothing ? 'linear' : 'nearest'`. MesoVortexWX computes
the same config object (`lib/radar/render-config.ts`) but hard-codes it to
`nearest` for radar and never reads the pref.

**Root cause of "feels slower":** the super-resolution product is the correct
scientific upgrade, but it converts a streamable-tile experience into a
download-then-render experience. Combined with 10 s polling and an opacity
dependency that forces a rebuild (see 1.9), the radar visibly stalls and
repaints far more often than an IEM raster path would.

## 1.2 Radar Loading

- The radar raster is added by `updateRadar`, which fetches `/api/nexrad/frames`
  and then either reuses the source (`setTiles`) or rebuilds it.
- `updateRadar`'s dependency array (line ~1997) includes **`radarOpacity`** and
  **`playbackIndex`/`playbackActive`**. Any of these re-runs the whole update:
  new frames fetch, `setTiles` (which drops and re-requests every visible tile),
  and paint re-application.
- There is no loading state for the radar layer itself: the layer is simply
  absent/empty until tiles arrive. There is a `SCAN INGEST FRONTIER` banner for
  FastScan, but nothing for ordinary tile loading or product switching.

## 1.3 Radar Fidelity

| Path | Source data | Native resolution |
|---|---|---|
| Legacy `ref` / `vel` | IEM RIDGE Level III raster tiles | 1° azimuth / 1 km (down-sampled) |
| `super_res_ref` / `super_vel` / `phi` | decoded Level II gates | 0.5° azimuth / 250 m (super-resolution) |

The super-resolution path is a genuine fidelity upgrade; the problem is that it
is **not selected by default in the user's existing saved preferences**, and for
sites/products where the Level II volume is stale or missing it degrades to a
multi-second wait instead of degrading to a fast raster.

## 1.4 Tile Quality

- Radar tiles are 256 × 256 px (`DEFAULT_RADAR_RASTER_TILE_SIZE`), nearest
  resampling, **no `maxzoom` cap** (`lib/radar/render-config.ts`). Overzoom is
  preserved without blur interpolation.
- Consequence: at z ≤ 10 a 256 px tile covers ~55 km → ~220 m/px, which is
  coarser than the 250 m Level II gate. At z ≥ 11 the browser upscales the tile,
  so IEM-sourced products get visibly soft. Nearest resampling keeps the blocky
  edges crisp rather than blurred — the pixelation is *honest*, not smoothed
  away, which is the right call for meteorology but is exactly what reads as
  "pixelated" next to a basemap that is crisp at every zoom.
- `raster-fade-duration` is `0` everywhere, so tiles pop rather than fade in.
- **Derived products double their pixels.** `max_ref` and `ref_x` composite a
  512 × 512 canvas (`lib/max-reflectivity.ts:73-74`, `:137-138`) and then install
  it as a raster tile whose `tileSize` is 256
  (`components/RadarMap.tsx:1974-1976`). The same 512 px image is reused for
  every z/x/y and drawn at 256-px nominal scale → **2× pixel doubling, hard
  nearest**, and it is re-computed on every `updateRadar` tick.

## 1.5 Smoothing

**The smoothing control has no effect on radar rendering.**

- `app/page.tsx:304` stores `smoothing`, it is persisted (line 747), but it is
  **never passed to `RadarMap`** and no code reads it to change
  `raster-resampling` or any paint property.
- The only UI that toggles it is `components/FloatingProductPanel.tsx:571-580`
  ("Radar Smoothing" ON/OFF), and **`FloatingProductPanel` is not rendered
  anywhere** — it is dead UI, so the operator cannot even reach the control.
- `lib/radar/render-config.ts` picks `nearest` for radar and `linear` for
  satellite, statically, by product id — `smoothing` is not an input.

This is a P1: a persisted preference that changes nothing, reachable only from a
dead panel.

## 1.6 Opacity

- `radarOpacity` is applied as `raster-opacity` (default 0.88).
- **The control does not exist.** The state exists (`app/page.tsx:542`) and is
  persisted (`:706`), but no live surface renders a slider, so opacity is
  effectively a fixed 0.88 with a persisted value the operator can neither see
  nor change.
- Note the latent hazard: `radarOpacity` *is* in `updateRadar`'s dependency
  array, so wiring a slider today would re-fetch the frames API and re-request
  every visible tile on each step. The control must be wired as
  `setPaintProperty` only, not by re-running `updateRadar`.

## 1.6b Dead persisted controls (a family, not an isolated case)

Five persisted radar-presentation settings have **no UI anywhere in the live
app**, so the preference blob accumulates values the operator cannot see or
change:

| Control | State | Rendered anywhere? |
|---|---|---|
| Radar opacity | `radarOpacity` (`app/page.tsx:542`) | No |
| Smoothing | `smoothing` (`app/page.tsx:543`) | No — only the unmounted `FloatingProductPanel` |
| Playback speed | `app/page.tsx:487` | No |
| Playback direction | `app/page.tsx:488` | No |
| Loop pause | `app/page.tsx:489` | No |
| `gateFilter` | `app/page.tsx:541` | No — never even read |

Four more features are compiled but never rendered by any surface:
`components/PalColorTableModal.tsx`, `components/CustomPaletteModal.tsx`,
`components/SynchronizedQuadView.tsx`, and `lib/useLightning.ts` (a Blitzortung
WebSocket lightning feed).

## 1.7 Playback

Measured `loopAvailable` / `playbackSupport`:

| Product | `loopAvailable` | `playbackSupport` | Frames returned |
|---|---|---|---|
| ref | `false` | PARTIAL_ARCHIVE | 1 |
| srvel | `false` | PARTIAL_ARCHIVE | 1 |
| vel | `false` | LIVE_ONLY | 1 |
| super_res_ref | `false` | LIVE_ONLY | 1 |
| cc / zdr | `false` | LIVE_ONLY | 1 |
| composite_n0q | `null` | LIVE_ONLY | 0 |

**No product currently produces a usable frame loop.** `playbackSupport:
PARTIAL_ARCHIVE` still yields exactly one frame, so the play button and the
master timeline (120 s poll) cannot animate anything. The capability is honest
about this; the *workflow* is not, because the controls are still enabled.

Two related defects:
- **The master timeline always fetches `ref&tilt=0.5`** (`app/page.tsx`), so the
  "MASTER TIMELINE PROVENANCE" tooltip reports the **wrong product and tilt**
  for whatever the operator actually selected — it actively misinforms.
- The play/restart buttons are disabled with a correct `LIVE ONLY` tooltip, but
  the Expert/Quad headers still say `synced pan/zoom` when they could say
  `playback synced` — a chip that can never switch.

## 1.8 Tilts

**Live probe at stamp `202612090000`, z=9 near KLZK:**

| Code | HTTP | Opaque pixels |
|---|---|---|
| N0B | 200 | 37 722 |
| N0S (storm-relative) | 200 | 36 363 |
| N0U | **503** | 0 |
| N1B / N2B / N3B | **503** | 0 |
| N1U / N2U / N3U | **503** | 0 |

**Why higher tilts fail:** IEM RIDGE currently serves only the base tilts for
LZK. `/api/nexrad/frames` builds a URL for the requested tilt
(`verifiedTiltCodes.ref['0.9'] = 'N1B'` etc.) and returns `available: true`,
but the upstream returns `503 — Did not get image data back`. The capability
matrix advertises tilt support 0.5/0.9/1.3/1.8 for `ref`, `vel`, `super_res_ref`
and `super_res_vel`, so **the UI offers four tilts, three of which 503**.

Note this also varies over time: on 2026-12-07 N0U returned 200 while N1B–N3B
returned 503. So the failure is *upstream intermittency*, not a fixed code path —
which makes "advertise → 503" worse than a clean "unavailable", because the
operator cannot tell whether it is their selection or the site.

`super_res_ref`/`super_res_vel`/`phi` are Level II and do render at 0.9/1.3/1.8
(they select the nearest elevation cut), so the super-resolution path is
currently the *only* reliable multi-tilt path.

Note the tilt UI itself *does* pre-filter: `WeatherWiseRadarCard` renders only
the tilts in `getRadarCapability(product).tiltSupport`, so unsupported-for-capability
tilts are omitted. The failure is that the **matrix advertises tilts the upstream
does not serve**, so the UI is faithfully showing four options, three of which
503.

Two reproducible tilt defects:
- **Quad panes bypass the tilt reset.** Quad product changes go through
  `setQuadPanes` directly rather than `selectRadarProduct`, so no tilt reset
  happens; setting REF at 1.8° then switching a pane to SRV (0.5° only) leaves
  that pane on `DATA UNAVAILABLE`.
- **Cold start is unvalidated.** `loadUserPrefs` validates `tilt` only by regex
  and never cross-checks it against the persisted `product`, so a stored
  `{product:'srvel', tilt:'1.8'}` boots into a broken combination that surfaces
  only as the generic `Product "SRVEL" is unavailable.`

## 1.9 Color Tables

- `colorTable` (`nws`/`br`/`vel`/`cc`) is selectable in the radar card and in
  Settings → Palettes, but it is **never passed to `RadarMap`** and no raster is
  recolored client-side.
- IEM tiles carry baked-in colors; Level II tiles are colored in
  `lib/radar/level2-polar.ts`. Changing the table therefore changes **nothing**
  on the radar.
- The `.pal` importer is explicitly honest: *"custom palette mapping is not yet
  applied to raster tiles."*

## 1.10 Clutter Filters

There is **no clutter filter** anywhere in the display path: no ground-clutter
or anomalous-propagation suppression, no beam-blockage correction, and no
user-selectable reflectivity mask (the only dBZ cut in the renderer is
`reflectColor` dropping values below 5 dBZ, which is a color-scale floor, not a
clutter mask). The only genuine gate filtering is inside the storm-analysis
pipeline (NROT fit excludes within 8 miles, rejects outliers beyond 12 m/s from
the neighborhood median) — which is analysis, not display. For comparison, GR2A
operators expect at least a reflectivity clutter mask and an AP/beam-block
display.

## 1.11 Lightning Display

- Refresh cadence **120 s** with a 5-minute window (`components/RadarMap.tsx`
  ~1635). GLM updates roughly every 30 s upstream, so the display is up to
  2 minutes stale and can miss the initial strokes of a new cell.
- Each poll replaces the entire GeoJSON (`setData`), so density flashes on
  refresh rather than accumulating.
- Rendering is two circle layers (glow + dot) with fixed radius — no
  density/time-decay treatment, so a 5-minute flash count and a fresh strike
  look identical.

## 1.11b The reveal animation and the flash filter

`startReveal` (`components/RadarMap.tsx:669-719`) runs for
`FASTSCAN_REVEAL_MS = 6000` ms. Per reveal it:

- adds a **complete duplicate raster source** holding the previous scan's tile
  URL and re-downloads the whole previous tile set
  (`components/RadarMap.tsx:675-681`), plus a second full raster layer;
- sets the base radar layer's opacity to **0** at t = 0 and ramps it up over 6 s
  (`:695`, `:705`), so the radar is at its **least visible at the start of the
  reveal** — the moment a new scan has just arrived;
- runs ~360 GeoJSON re-tiles (the sweep wedge) and ~720 paint-property writes
  per 6 s cycle.

Separately, `radar-flash-active` applies an **infinite** `filter:
brightness(1.75) contrast(1.5) saturate(2) drop-shadow()` plus an opacity change
to the **entire map container** (`app/globals.css:172-185`). A compositor-only
`filter` plus `drop-shadow` on a full-viewport WebGL canvas is expensive, and
`0.72s ease-in-out infinite` is exactly the kind of motion the app's own
professional-UI contract bans elsewhere.

## 1.11c Default view and layer stack

`projectionMode: 'globe'` + `mapPitch: 60` are the defaults
(`app/page.tsx:300-301`), so an operator opening the app during severe weather
sees a tilted globe rather than a flat regional radar view — the single biggest
"feels different from WeatherWise" first impression.

## 1.12 XSEC

`app/api/radar/cross-section/route.ts` is meteorologically sound: 4/3-effective-
earth beam height, great-circle transect interpolation, per-sweep true
elevation, ≤ 300 km transect, 460 km range guard. `components/CrossSectionModal.tsx`
labels both axes and states the limits in `note`.

Why it still *feels* incorrect:

| Cause | Detail |
|---|---|
| Vertical axis is **beam height above radar level**, not AGL | Standard transect tools show height AGL/tilt; users read our axis as "wrong" |
| Sparse scatter, not a filled volume | Only ≤ 24 sweeps, nearest-radial sampling with a 1.1° azimuth tolerance, no interpolation — cells are visibly gappy |
| The wedge gaps read as data loss | Each point is an 8×8 px rect; missing cells appear as holes |
| No geo-reference on the plot | You cannot tell where along the transect you are, or which way is north |
| No time dimension | One volume; the modal gives no indication that the transect will change with the next scan |
| Interaction cost | Click A, click B, then a multi-second Level II download before anything appears |
| **Wrong moment for the selected product** | The route ignores `product` and `tilt` entirely — an XSEC on VEL, CC or KDP still returns **reflectivity** (`app/api/radar/cross-section/route.ts` accepts only `site`, `start`, `end`, `columns`) |
| **No selection feedback on the map** | After click A there is no marker, no preview line, no length/bearing readout — only a banner. If you click the wrong second point you start over with no way to correct it |
| **Late range rejection** | The 0.1–300 km and 460 km limits are enforced server-side, so a too-long transect only errors *after* you draw it |
| **One value per column per sweep** | Exactly one gate is sampled per column per sweep (nearest radial, 1.1° tolerance), so the plot is stripes rather than a field |
| **Auto-scaled vertical axis per transect** | `CrossSectionModal.tsx` scales the Y axis to each transect's own max, so two cross sections cannot be compared and a low-topped storm is inflated to a ≥5000 ft floor |

## 1.13 3D

- `mapPitch` is applied with `map.setPitch(0-75)` (default **60°**).
- There is **no terrain**, no vertical exaggeration, and no draped volume. The
  radar is a flat raster under a tilted camera.
- Combined with globe projection by default, the first paint is a steeply
  tilted globe with a flat raster — which reads as "3D is unreliable" because the
  tilt looks like a bug and wind barb/label overlays do not align with the
  tilted view.
- `crossSectionMode` is disabled in expert and quad modes (`app/page.tsx:1481`),
  so the one genuinely 3-D-capable feature is unavailable in the modes an
  advanced user would reach for.
- Additional verified 3D defects:
  - **`'3D Radar'` is unreachable.** It is declared in `ModeTab` types
    (`components/RadarMap.tsx:40`) but the tab list is hard-coded to
    `['Radar','Composite','Satellite','Outlooks','Models']` (`app/page.tsx:1861`).
  - **The map is destroyed and rebuilt on basemap change**
    (`components/RadarMap.tsx:815`), discarding camera and projection each time —
    a visible snap-back.
  - **The map opens at CONUS** `[-98.5795, 39.8283]` z4.4
    (`components/RadarMap.tsx:732`), not the selected site; the site fly-to only
    runs when range rings are on, and they default off.
  - **`RadarMap`'s own prop defaults contradict the page's**
    (`mercator`/pitch 0 at `components/RadarMap.tsx:427,430` vs
    `globe`/pitch 60 at `app/page.tsx:300-301`), so any other caller gets a flat
    map.
  - **Camera sync does not carry projection**, and it uses `jumpTo`
    (`lib/map-sync.ts`), which cancels a sibling's `flyTo`.
  - `map_terrain` and `map_elevation` are `UNAVAILABLE` in the platform
    capability matrix; the only real relief is a zoom-14 building extrusion.

## 1.14 Expert Mode

`renderPane(..., 'expert-main', ...)` registers every expert pane under the same
sync group, and `lib/map-sync.ts` genuinely synchronizes **camera** (center,
zoom, bearing, pitch) between them. So expert mode does sync the view.

What it does **not** do:

| Limitation | Consequence |
|---|---|
| Both radar panes use `productForMode(paneMode)` → the same global `product` | You cannot compare VEL vs ZDR vs SR-REF; both panes show the same product |
| Tilt is global (`setTilt`) | Both panes always show the same elevation cut |
| Radar site is global | You cannot compare two sites |
| Satellite selection is global | Both satellite panes show the same band |
| 2 panes (3 with Triple) | Quad View offers 4 independently-configured panes |
| No per-pane product in Expert | The product `<select>` is gated behind `onProductChange`, which Expert passes as `undefined` — Quad *does* pass it (limited to `ref/vel/srvel/cc/zdr/kdp`) |
| Fixed 1 px divider, no drag/resize | Not resizable; no drag-compare |
| No cross-pane overlay/blend/each-pane opacity | No "composite on top of base velocity" layered analysis |
| Sync is camera-only and uses `jumpTo` | Projection is not synced, and `jumpTo` cancels a sibling's `flyTo` |
| Header says "playback synced" | `loopAvailable` is hard-coded false, so that chip can never appear |

So expert mode is a **synchronized split view**, not a layered-analysis
surface. Quad View is actually the more capable multi-product tool today.

## 1.15 Customization

Radar-relevant controls live in at least six different places:

| Control | Where |
|---|---|
| Product + tilt | radar card drawer / FloatingProductPanel (dead) |
| Radar opacity, palette | radar card drawer |
| Smoothing | FloatingProductPanel (**dead**) |
| Auto radar | Settings → Layers |
| Playback speed/direction, loop pause | Settings (other section) |
| Palette import, .pal | Settings → Palettes |
| Projection/pitch | Settings + a dedicated key |

Local persistence is spread across **20+ separate keys** (`mesovortex_preferences_v1`,
`mesovortex_basemap_preference`, `mesovortex_projection_mode`,
`mesovortex_overlay_profiles_v1`, `mesovortex_workspace_panels_v1`,
`mesovortex_panel_state_v1`, `mesovortex_user_settings`,
`mesovortex_spotters_enabled`, `mesovortex_spotter_filters`,
`mesovortex_hsi_visible`, `mesovortex_hsi_history_v1`,
`mesovortex_forecaster_workspace_v1`, alert/audio keys, and more). **21 keys are
reachable from the running app**; four more are written only by dead code.
Settings ▸ Layers holds exactly 5 toggles, while six persisted radar settings
have no UI at all. There is no single "radar appearance" surface, and dead
panels contribute phantom controls.

---

# 2. Answers to the questions

### Why does radar feel slower?
Four compounding causes, all measured:
1. The Level II super-resolution path downloads the entire volume before the
   first tile (4.8–8.6 s cold, per site).
2. 10 s FastScan polling triggers a full frames fetch and tile re-request.
3. `radarOpacity` and `playbackIndex` are dependencies of `updateRadar`, so
   moving the slider rebuilds the radar.
4. The FastScan reveal does per-frame GeoJSON rebuilds for a wedge, plus a
   duplicate raster source for the previous tile.

### Why does radar feel more pixelated?
256 × 256 px tiles with no `maxzoom` cap. IEM Level III tiles are already
down-sampled to 1°/1 km, and at z ≥ 11 the browser upscales them. Nearest
resampling keeps the blocks crisp instead of interpolating them away, so the
pixelation is visible by design.

### Why do tiles appear visibly?
`raster-fade-duration` is `0` and `setTiles` drops and re-requests every
visible tile. Any opacity change, playback change, or 10 s poll cycle therefore
re-draws the whole radar layer. The reveal animation additionally duplicates the
previous tile as a second raster source.

### Why are higher tilts failing?
IEM RIDGE currently serves only base tilts for LZK (N1B/N2B/N3B and N1U/N2U/N3U
all return 503). The app resolves a URL for the requested tilt and reports
`available: true`, so the UI offers 4 tilts, 3 of which fail upstream. The Level
II path renders higher tilts correctly, which makes the legacy path the weakest
link.

### Why does XSEC feel incorrect?
The math is right, but the vertical axis is beam height above radar level (not
AGL), the plot is a sparse scatter rather than a filled volume, there is no
geo-reference, the elevation sampling has visible gaps, and the transect still
costs a multi-second Level II download before anything renders.

### Why does 3D appear unreliable?
The "3D" is only `setPitch` up to 75° over a **flat raster** with no terrain,
no vertical exaggeration, and no draped volume — under a globe projection by
default. It looks like a camera glitch rather than a 3-D view, and the one
genuine 3-D feature (XSEC) is disabled in expert/quad modes.

### Why is expert mode not supporting layered analysis?
Expert panes sync the **camera** (`lib/map-sync.ts` does this correctly) but
share **global product, tilt, site, and satellite selection**. You get two
synchronized copies of the same radar, not two different products for
comparison. Quad View is the more capable multi-product surface today.

### Why does customization feel disorganized?
Radar controls are split across the radar card drawer, a dead floating panel,
and three different Settings sections, with 20+ separate localStorage keys. One
persisted preference (`smoothing`) changes nothing at all, and its only control
lives in the dead panel.

---

# 3. Current workflow vs WeatherWise-style workflow

| Moment | MesoVortexWX today | WeatherWise-style workstation (GR2A/Supercell-Wx class) |
|---|---|---|
| Seeing the latest scan | Product switch or 10 s FastScan poll; super-resolution waits for a full volume download; reveal starts at radar opacity 0 for 6 s | Cached local Level II; tile-by-tile progressive reveal; previous scan stays visible until the new one arrives |
| First paint | Tilted globe at 60° pitch with ~14 default-on overlay layers | Flat regional radar view, minimal chrome |
| Changing product | Radar card drawer → product list; tilt resets to the product's first supported tilt | Product toolbar with a tilt row beside it; tilt and product are independent |
| Changing tilt | Selector, but three of four tilts 503 upstream with no pre-check | Tilt row greyed to tilts that actually have data |
| Comparing two products | Expert mode = two synchronized panes showing the **same** product | Link panes but keep per-pane product/tilt; GR2A uses one view per product with independent tilts |
| Animation | Play controls exist; **no product yields a frame loop** | Loop over archived tilts/scans with a real timeline |
| Pixel scale | 256 px tiles, no maxzoom, upscaled above z≈10; Max-Ref doubles a 512 px canvas into 256 px tiles | Native-resolution zoom with a crisp grid |
| Smoothing | Pref stored, **never applied**; the reference impl uses `smoothing ? 'linear' : 'nearest'` | Smoothing switch changes `raster-resampling` live |
| Color | Fixed baked-in palettes; user selection has no effect | Editable palettes that change the render immediately |
| Clutter | None | Clutter/AP/beam-block masks |
| Lightning | 120 s poll (Python subprocess per call), full replace, no decay | 30–60 s poll with time-decayed strokes |
| Panning | Station models redrawn O(stations) every camera frame | Cached, declustered, or canvas-backed draws |
| 3D | Tilted camera over a flat raster | Terrain + vertical exaggeration, draped volumes |
| XSEC | Beam-height-above-radar scatter | Terrain-corrected AGL, filled interpolation, map cross-hair |
| Motion | Infinite map-wide filter/flash while Flash Reflectivity is on | One-shot, localized, motion-preferring-reduced |
| Settings | ~6 locations, 20+ keys, one dead control | One appearance panel, one state file |

---

# 4. Triage

## P0 — Broken (a control or product fails, or claims something it does not do)

| # | Finding | Evidence | Impact |
|---|---|---|---|
| P0-1 | **Higher tilts fail upstream while reported available.** `ref`/`vel` advertise 0.5/0.9/1.3/1.8 but N1B–N3B and N1U–N3U return 503. | Live HTTP probes, 2026-12-09 | Operator cannot trust or use multi-tilt analysis; no pre-check, no degradation path |
| P0-2 | **Playback cannot play.** `loopAvailable: false` and 1 frame for every product, while play/timeline controls are enabled. | `/api/nexrad/frames` live results | The workstation's central "watch it evolve" affordance is a no-op |
| P0-3 | **Color table selection does nothing on radar.** `colorTable` never reaches the map; no client-side recoloring. | No `colorTable` in `components/RadarMap.tsx` | A visible preference silently lies |
| P0-4 | **Smoothing preference has no effect** and its only control lives in a panel that is never rendered. The reference implementation wires it as `smoothing ? 'linear' : 'nearest'`. | `smoothing` unused; `FloatingProductPanel` unimported | Dead persisted preference + dead UI; a documented capability regression |
| P0-5 | **Uncapped radar `maxzoom` + nearest resampling.** MapLibre requests radar tiles to z=22; tiles that do not exist 404 (`app/api/radar/tile/route.ts:112`) and are overzoomed with `nearest`. | No `maxzoom` in `lib/radar/render-config.ts`; `components/RadarMap.tsx:1979` | This is the primary cause of visible pixelation vs. WeatherWise, which caps satellite at native maxzoom |
| P0-6 | **Max-Ref / Ref-X double their pixels**: a 512 × 512 canvas is installed as a `tileSize: 256` raster reused for every z/x/y. | `lib/max-reflectivity.ts:73-74` → `components/RadarMap.tsx:1974-1976` | Derived products look 2× worse than their inputs, and are recomputed every 10 s tick |
| P0-7 | **The master timeline reports the wrong product and tilt.** It always fetches `ref&tilt=0.5`, so the provenance tooltip misinforms the operator about what is on screen. | `app/page.tsx` frames request is hard-coded | Misleading provenance during live severe work |
| P0-8 | **Six persisted radar-presentation settings have no UI at all** (opacity, smoothing, playback speed, playback direction, loop pause, gate filter). | `app/page.tsx:487-489, 541-543` | Preference blob accumulates invisible state; one of them (`smoothing`) is also fully unwired |

## P1 — Workflow problems (works, but makes live severe work slower or wrong-feeling)

| # | Finding | Impact |
|---|---|---|
| P1-1 | Super-resolution first-tile cost 4.8–8.6 s with no progressive loading indicator. | Radar "feels slower", especially right when a storm is on the screen |
| P1-2 | `radarOpacity` / `playbackIndex` in `updateRadar` deps — a latent hazard: wiring the missing opacity slider today would re-fetch frames and re-request all tiles per step. | Any fix for the dead opacity control must use `setPaintProperty` only |
| P1-3 | `setTiles` + `raster-fade-duration: 0` → every poll cycle re-draws all tiles. | "Tiles appear visibly" |
| P1-4 | Expert panes share product/tilt/site → cannot layer two products. | The advanced multi-pane tool cannot do the analysis it implies |
| P1-5 | Lightning: 120 s poll (Python subprocess each call), whole-collection replacement, no time decay. | Up to 2 min stale; new cells appear abrupt; server stall risk |
| P1-6 | No clutter filter, dBZ floor, or beam-block display on any product. | Busy clutter scenes during severe weather; no way to suppress it |
| P1-7 | 3D = tilted camera over a flat raster, no terrain/exaggeration; `'3D Radar'` tab unreachable; map destroyed/rebuilt on basemap change; opens at CONUS not the selected site; projection not synced across panes. | "3D appears unreliable" with no vertical truth |
| P1-8 | XSEC: always reflectivity regardless of selected product, one gate per column per sweep, above-radar axis, auto-scaled Y, no A/B markers, late 300 km rejection, no geo-reference. | "XSEC feels incorrect" |
| P1-9 | A fetch failure removes the radar layer **and source**; the prior product is not retained, and outgoing-scan tile errors surface through the same banner during a reveal. | One bad request blanks the radar mid-severe |
| P1-10 | No tilt pre-check from the capability/upstream data. | Users discover 503s by looking at a blank map |
| P1-11 | Reveal starts the base radar at opacity **0** for up to 6 s and adds a full second raster pyramid of the outgoing scan. | Worst contrast exactly when a new scan lands; double GPU tile memory |
| P1-12 | `radar-flash-active` applies an **infinite** map-wide `filter: brightness/contrast/saturate/drop-shadow` + opacity change. | Continuous full-viewport compositing cost; contradicts the app's own motion contract |
| P1-13 | Station models are redrawn O(stations) on every camera frame. | Pan/zoom is the dominant main-thread cost during severe weather |
| P1-14 | Default view is a **tilted globe** (60° pitch) with ~14 layers enabled by default. | Expensive first paint, unfamiliar severe-weather framing |
| P1-15 | Quad product changes bypass `selectRadarProduct` → no tilt reset → a pane can be left on an unsupported tilt and go `DATA UNAVAILABLE`. | Reproducible multi-pane breakage |
| P1-16 | Cold start does not cross-check the stored `product` against the stored `tilt`. | A saved preference combination can boot broken |

## P2 — Polish

| # | Finding |
|---|---|
| P2-1 | Radar controls split across ~6 surfaces with 20+ localStorage keys; consolidate into one radar appearance section. |
| P2-2 | No loading/progress affordance for radar tile or volume loading (only the FastScan banner). |
| P2-3 | Overzoom shows visibly upscaled tiles above z≈10 with no indication. |
| P2-4 | Default pitch 60° under globe projection makes the first read look like a glitch. |
| P2-5 | `Smoothing` label implies interpolation; radar intentionally uses nearest — either expose the trade-off or remove the word. |
| P2-6 | Master timeline polls every 120 s and can never animate; either make it reflect real frames or label it as a status view. |
| P2-7 | `sw`, `phi`, `qpe_3h` render Level II-style tiles but are absent from the `getRadarRasterRenderConfig` product list (harmless today because both branches return the same config, but the list is now a maintenance trap). |
| P2-8 | `components/PalColorTableModal.tsx`, `components/CustomPaletteModal.tsx` and `lib/useLightning.ts` are orphaned — three complete features that no surface renders. |
| P2-9 | `lib/radar/render-config.ts` documents the 256 px constraint but offers no higher-resolution option or a documented cap. |

---

# 5. What is working and should not be regressed

| Area | Why it is good |
|---|---|
| Honesty of the capability matrix | Every product's real status, limits, and reasons are recorded; the audit above is possible because of it |
| Level II meteorology | Beam-height and 4/3-earth math, great-circle transect sampling, per-sweep elevation — all correct |
| Rendering integrity | Nearest resampling with no maxzoom is a deliberate, correct choice for value tiles |
| Performance guards | `isPageVisible()` is applied consistently to every interval |
| Rotation engine, HSI dashboard, alert navigation | Deterministic and explainable, from Phases 18/18A/20 |
| FastScan verification | The reveal only runs when IEM provides a verified scan timestamp, and `LIVE ONLY` products are explicitly not animated |

---

# 6. Audit conclusion

The comfort gap is **not** a rendering-quality gap in the code that exists; it
is a gap between what the UI **advertises** (multi-tilt, playback, palette
switching, smoothing, 3D, layered expert panes) and what the pipeline
**delivers** (one base tilt that 503s, no loops, no recoloring, no smoothing, no
terrain, synchronized duplicates). Eight P0 items are either controls that
silently do nothing, provenance that misinforms, or display paths that visibly
degrade the image. The most valuable next steps, in order, are P0-1 (tilt
pre-check), P0-2 (honest playback state), P0-3/P0-4/P0-8 (remove or wire the dead
preferences), P0-5/P0-6 (fix the pixelation causes), P0-7 (fix the lying
provenance tooltip), then P1-1/P1-2/P1-3 to make the radar stop visibly
rebuilding itself, and P1-11/P1-12/P1-14 to fix the first impressions that
dominate the "uncomfortable" report.