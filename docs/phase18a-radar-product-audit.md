# Phase 18A Radar Product Audit

## Scope

Every product named in the Phase 18A brief was traced from UI selection to
tile source, and its status was taken from the authoritative capability matrix
(`lib/radar/capability-matrix.ts`). Status values are `WORKING`, `PARTIAL`, or
`UNAVAILABLE`.

## Full audit

| # | Requested product | Catalog key | capId | Status | Source | Key limits |
|---|---|---|---|---|---|---|
| 1 | Reflectivity | `ref` | `ref` | **PARTIAL** | IEM RIDGE N0B/N1B/N2B/N3B | Legacy Level III raster; per-tilt archive verified only at some tilts; TDWR archive 0/90 |
| 2 | Velocity | `vel` | `vel` | **PARTIAL** | IEM RIDGE N0U/N1U/N2U/N3U | Archive 0/90 → `archiveSupport: NONE`, `playbackSupport: LIVE_ONLY` |
| 3 | Storm Relative Velocity | `srvel` | `srvel` | **PARTIAL** | IEM RIDGE N0S | Tilt 0.5° only; sparse archive (12/90) |
| 4 | Normalized Rotation | `norm_vel` | `nrot` | **UNAVAILABLE** | NONE | No verified NROT source; prior velocity-duplicate mapping disabled. The panel's NROT-style estimate (`storm_analysis`) is a separate, honest PARTIAL product |
| 5 | Correlation Coefficient | `cc` | `cc` | **WORKING** | NOAA NEXRAD Level II | Live only; per-tilt |
| 6 | Min Correlation Coefficient | `min_cc` | `min_cc` | **PARTIAL** | Derived from Level II volume | App-derived volume minimum RHOHV; not a vendor Level III product |
| 7 | ZDR | `zdr` | `zdr` | **WORKING** | NOAA NEXRAD Level II | Live only |
| 8 | KDP | `kdp` | `kdp` | **WORKING** | Derived from Level II PHI | 7-gate linear fit ÷ 2, masked RHO < 0.80; `playbackSupport: NONE` |
| 9 | Differential Phase | `phi` **(new)** | `phi` | **WORKING** | NOAA NEXRAD Level II | **Restored in Phase 18A** — previously only reachable indirectly through KDP |
| 10 | Hydrometeor Classification | `hhc` | `hhc` | **PARTIAL** | NOAA NCEP WMS (BDHC) | Live verified; 0.5°; archive not wired |
| 11 | Enhanced Echo Tops | `tops` | `tops` | **WORKING** | NOAA MRMS `EchoTop_18` | National grid, 18 dBZ tops; not per-site EET; playback NONE |
| 12 | VIL | `vil` | `vil` | **WORKING** | NOAA MRMS `VIL` | National grid, not per-site Level III VIL |
| 13 | 1h Accumulation | `qpe` | `qpe` | **WORKING** | NOAA MRMS `MultiSensor_QPE_01H_Pass1` | 3-hour staleness rule enforced |
| 14 | 3h Accumulation | `qpe_3h` **(new)** | `qpe_3h` | **WORKING** | NOAA MRMS `MultiSensor_QPE_03H_Pass1` | **Restored in Phase 18A** — a separate real grid, never a rescale of 1h |
| 15 | Storm Total Accumulation | `storm_total` **(new)** | `storm_total_qpe` | **UNAVAILABLE** | NONE | **No verified source.** MRMS 2D grib2 has no storm-total product (1h/3h/6h/12h/24h/72h verified; storm-total 403). The app does not estimate one |
| 16 | Composite Reflectivity | `comp_ref` | `composite_n0q` | **PARTIAL** | IEM national N0Q mosaic | Live only; no per-site tilt |
| 17 | Maximum Reflectivity | `max_ref` | `max_ref` | **PARTIAL** | Derived in the map from real REF frames | Client composited max dBZ; no independent endpoint |
| 18 | Super-Resolution Reflectivity | `super_res_ref` | `super_res_ref` | **WORKING** | NOAA NEXRAD Level II REFH gates | **Restored in Phase 18A** |
| 19 | Super-Resolution Velocity | `super_res_vel` | `super_res_vel` | **WORKING** | NOAA NEXRAD Level II VEL gates | **Restored in Phase 18A** |
| 20 | Spectrum Width (audited for context) | `sw` | `sw` | **WORKING** | NOAA NEXRAD Level II SW | Live only |
| 21 | Gate-to-Gate Shear (Phase 18) | `gate_to_gate_shear` | — | **WORKING** | Derived from Level II velocity | Live only |

## What was actually repaired

| Item | Before Phase 18A | After Phase 18A |
|---|---|---|
| Super-Resolution Reflectivity | `UNAVAILABLE`, `source.type: 'NONE'`, `UNVERIFIED` | **WORKING** — raw Level II REFH gates rendered per gate through `/api/radar/level2-tile?product=sr_ref` |
| Super-Resolution Velocity | `UNAVAILABLE`, `source.type: 'NONE'`, `UNVERIFIED` | **WORKING** — raw Level II radial velocity, folded to the per-radial Nyquist interval from the Level II RAD block, through `product=sr_vel` |
| Differential Phase | No product id; reachable only indirectly as KDP | **WORKING** — raw Level II PS in degrees, masked below 10° (clear air), through `product=phi` |
| 3h Accumulation | No product id, no grid | **WORKING** — `MultiSensor_QPE_03H_Pass1` through the existing verified grib2 pipeline |
| Storm Total Accumulation | Absent entirely | **UNAVAILABLE** with a stated reason; a catalog entry now exists so the gap is visible instead of silent |

Nothing was claimed as available without a verified source, and no product was
estimated, substituted, or synthesized to fill a gap.

## Why Level II *is* the super-resolution feed

NEXRAD transmits super-resolution data in Level II: 0.5° azimuth sampling and
250 m range-gate spacing. Legacy Level III (N0B / N0U) is the down-sampled
1° / 1 km product the IEM RIDGE raster serves. Decoding and rendering the raw
Level II gates therefore *is* the verified super-resolution product — which is
why the preferred defaults change to it.

| | Legacy default | Phase 18A default |
|---|---|---|
| Reflectivity | IEM N0B raster (1°, 1 km) | Level II REFH gates (0.5°, 250 m) |
| Velocity | IEM N0U raster | Level II VEL gates |

## Correlation Coefficient / Min Correlation Coefficient investigation

| Question | Answer |
|---|---|
| Source | `cc`: real Level II RHO moment, per tilt, via `/api/radar/level2-tile?product=cc`. `min_cc`: the app samples every elevation cut of the same Level II volume and takes the minimum valid RHOHV per map point, with a 4/3-earth beam-range correction |
| Renderer | `level2RgbaTile()` in `lib/radar/level2-polar.ts`. `cc` uses `ccColor()`; `min_cc` uses `volumeMinimumCcTile()` + `minCcColor()` |
| Availability | `cc` WORKING (live, per tilt, 0.5–1.8°). `min_cc` PARTIAL — it is an app-derived product, not a vendor Level III minimum-CC product, so it is labeled as such and `dataHonesty` records that it does not claim equivalence |
| Masking | `cc` suppresses values outside 0.5–1.05. `min_cc` suppresses outside 0.2–1.05 and applies the beam-range correction |
| Verified live | `cc` tile returned 24 518 opaque pixels at z=8 near KLZK; `min_cc` returned 30 851 |

## Product Status Matrix

```
WORKING            cc, zdr, kdp, phi, sw, gate_to_gate_shear, super_res_ref,
                   super_res_vel, qpe, qpe_3h, tops, vil, vil_density, mesh,
                   hail_detection, azshear, rotation_tracks, precip_rate,
                   rain_mix_snow
PARTIAL            ref, vel, srvel, max_ref, min_cc, hhc, composite_n0q,
                   storm_analysis, cross_section, volume_scan, tilt_selection
UNAVAILABLE        nrot, storm_total_qpe, gate_filter
RESTRICTED         (none)
```

## Preferred defaults (Phase 18A)

| Setting | Value | Rationale |
|---|---|---|
| Default radar product | `super_res_ref` | Verified Level II super-resolution reflectivity |
| Favorites strip | `super_res_ref`, `super_res_vel`, `srvel`, `cc` | Super-resolution first; the legacy `ref` / `vel` base products are deliberately not prioritized |
| Composite default | `comp_ref` | unchanged national N0Q mosaic |
| Default tilt | `0.5` | unchanged |

The defaults are enforced by tests:
- `scripts/test-product-catalog.mjs` — super-resolution must be WORKING with
  `superResolutionSupport: 'YES'`, a Level II source, and `realData: true`;
  a product with no verified source (`storm_total_qpe`) must stay UNAVAILABLE.
- `scripts/test-legend-integrity.mjs` — Radar must start from
  `super_res_ref`, and the legacy `product: 'ref'` default must not return.
- `scripts/test-radar-render-config.mjs` — unchanged; the render config still
  never alters capability availability.

## Live verification evidence

| Check | Result |
|---|---|
| `/api/nexrad/frames?product=super_res_ref` | `available: true`, tile template `/api/radar/level2-tile?site=KLZK&product=sr_ref&tilt=0.5…` |
| `/api/nexrad/frames?product=super_res_vel` | `available: true`, template `product=sr_vel` |
| `/api/nexrad/frames?product=phi` | `available: true`, template `product=phi` |
| `/api/nexrad/frames?product=qpe_3h` | `available: true`, template `/api/radar/mrms-tile?product=qpe_3h` |
| SR reflectivity tile (z=8, x=62, y=101) | HTTP 200, 2404 opaque pixels, 7 dBZ colors |
| SR velocity tile | HTTP 200, 10 838 opaque pixels, 532 colors (green inbound / yellow outbound) |
| Differential phase tile | HTTP 200, 17 811 opaque pixels |
| MRMS `MultiSensor_QPE_03H_Pass1` upstream | HTTP 200 on `https://mrms.ncep.noaa.gov/2D/…` |
| MRMS storm-total products | HTTP 403 — no source, hence UNAVAILABLE |

Known issue found and fixed during live verification: super-resolution velocity
initially rendered zero pixels because the per-radial Nyquist fallback produced a
`NaN` alpha. `velocityColor()` now derives a valid scale when the RAD block
omits Nyquist, and `radialNyquist()` never returns a non-positive value.