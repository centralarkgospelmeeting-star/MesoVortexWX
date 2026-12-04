# Phase 14 Model Restoration Report

## Scope

Audited and restored model functionality for:

- HRRR
- RAP
- GFS
- NAM 3km
- GDPS

Requested fields:

- Temperature
- Dewpoint
- Wind
- Precipitation
- MSLP
- CAPE
- CIN
- Absolute Vorticity
- Composite Reflectivity

Verified sources only. No synthetic meteorology. No placeholders. No new model families.

## Root Causes Found

1. **GDPS deterministic fields were unwired.**
   - Current GeoMet capabilities expose verified `GDPS_15km_*` layers, but `lib/model-registry.ts` carried many GDPS fields as `NEEDS_SOURCE`.

2. **Model rendering was hardcoded to MSC GeoMet.**
   - `RadarMap` built only the ECCC GeoMet WMS URL.
   - It could not render verified XYZ/TMS products such as IEM HRRR reflectivity.

3. **HRRR simulated reflectivity had no product wiring.**
   - No verified HRRR map-tile product was registered even though Iowa Environmental Mesonet publishes HRRR composite-reflectivity TMS tiles.

4. **RAP/GFS/NAM map renderers were absent, not merely missing product names.**
   - NOMADS provides GRIB2, but a GRIB2 download endpoint is not a verified map renderer.
   - Current NOMADS release notes list the North American Model as deprecated.
   - No fabricated GRIB renderer or synthetic values were created.

5. **Model status was computed but not displayed.**
   - `RadarMap` maintained `modelStatus` but never surfaced it in the DOM, so users could not distinguish verified rendering from `DATA UNAVAILABLE`.

## Changes

- `lib/model-registry.ts`
  - Added `wmsBaseUrl` and `tileUrlTemplate` support.
  - Wired verified GDPS deterministic fields to current GeoMet WMS layers.
  - Wired HRRR composite reflectivity to the verified IEM HRRR TMS product.
  - Updated HRRR source/provider provenance to the IEM verified renderer.
  - Kept unavailable model fields explicitly `NEEDS_SOURCE` with honest notes.

- `lib/model-capability-matrix.ts`
  - Capability calculation now considers verified field count.
  - `NEEDS_SOURCE` with zero verified fields is `UNAVAILABLE`, not misleadingly `PARTIAL`.
  - Models with verified fields but incomplete field sets remain `PARTIAL`.

- `components/RadarMap.tsx`
  - Renders both verified WMS layers and verified tile templates.
  - Supports per-field `wmsBaseUrl`.
  - Adds a map model status overlay with source, run, forecast hour, availability, and `DATA UNAVAILABLE`.
  - Displays honest run provenance for the HRRR TMS layer: latest run forecast minute F0000.

- `scripts/test-phase14-model-restoration.mjs`
  - New regression contract included in `npm run test:verify`.

## Capability Matrix

| Model | Status | Verified fields | Total fields | Classification meaning |
|---|---:|---:|---:|---|
| GDPS | **PARTIAL** | 15 | 33 | Verified GeoMet GDPS fields are WORKING; remaining fields are honest `DATA UNAVAILABLE` until verified. |
| HRRR | **PARTIAL** | 1 | 33 | HRRR composite reflectivity is WORKING from verified IEM TMS; other requested fields remain `DATA UNAVAILABLE`. |
| RAP | **UNAVAILABLE** | 0 | 33 | No verified map-tile/WMS renderer was found for the requested fields. |
| GFS | **UNAVAILABLE** | 0 | 33 | No verified map-tile/WMS renderer was found for the requested fields. |
| NAM 3km | **UNAVAILABLE** | 0 | 33 | No verified map-tile/WMS renderer was found; NAM is deprecated at NOMADS in current release notes. |

### Field-level status

| Requested field | GDPS | HRRR | RAP | GFS | NAM 3km |
|---|---|---|---|---|---|
| Temperature | **WORKING** | UNAVAILABLE | UNAVAILABLE | UNAVAILABLE | UNAVAILABLE |
| Dewpoint | **WORKING** | UNAVAILABLE | UNAVAILABLE | UNAVAILABLE | UNAVAILABLE |
| Wind | **WORKING** | UNAVAILABLE | UNAVAILABLE | UNAVAILABLE | UNAVAILABLE |
| Precipitation | **WORKING** | UNAVAILABLE | UNAVAILABLE | UNAVAILABLE | UNAVAILABLE |
| MSLP | **WORKING** | UNAVAILABLE | UNAVAILABLE | UNAVAILABLE | UNAVAILABLE |
| CAPE | **WORKING** | UNAVAILABLE | UNAVAILABLE | UNAVAILABLE | UNAVAILABLE |
| CIN | **WORKING** | UNAVAILABLE | UNAVAILABLE | UNAVAILABLE | UNAVAILABLE |
| Absolute Vorticity | **WORKING** | UNAVAILABLE | UNAVAILABLE | UNAVAILABLE | UNAVAILABLE |
| Composite Reflectivity | UNAVAILABLE | **WORKING** | UNAVAILABLE | UNAVAILABLE | UNAVAILABLE |

GDPS notes:

- Verified GDPS fields include surface-based, mixed-layer, and most-unstable CAPE/CIN variants where GeoMet publishes them.
- Absolute vorticity is verified as the GeoMet 500-mb GDPS product, not all vertical levels.
- GDPS composite reflectivity is not published as a verified GeoMet layer in the current capabilities, so it remains `DATA UNAVAILABLE`.

HRRR notes:

- HRRR composite reflectivity uses the verified IEM `hrrr::REFD-F0000-0` product.
- This is the latest-run forecast minute 0000 map tile product. Forecast-hour selection for that layer is not claimed.
- Other HRRR fields remain `DATA UNAVAILABLE` until a verified map renderer is found.

## Screenshots

Before:

- `docs/phase14-model-screenshots/phase14-before-models-default-gdps-geml-temp.jpeg`

After:

- `docs/phase14-model-screenshots/phase14-after-gdps-mslp.jpeg`
- `docs/phase14-model-screenshots/phase14-after-hrrr-composite-reflectivity.jpeg`
- `docs/phase14-model-screenshots/phase14-after-rap-temp-data-unavailable.jpeg`

## Verification

### Upstream verification

GeoMet WMS `GetMap` probes returned HTTP 200 `image/png` for:

- `GDPS_15km_AirTemp_2m`
- `GDPS_15km_DewPoint_2m`
- `GDPS_15km_Winds_10m`
- `GDPS_15km_Precip-Accum1h`
- `GDPS_15km_Pressure_MSL`
- `GDPS_15km_CAPE`
- `GDPS_15km_CIN`
- `GDPS_15km_AbsoluteVorticity_500mb`
- `GDPS-GEML_25km_AirTemp_2m`
- `GDPS-GEML_25km_Winds_10m`

IEM HRRR composite-reflectivity TMS probes returned HTTP 200 `image/png` at multiple zoom levels:

- `https://mesonet.agron.iastate.edu/cache/tile.py/1.0.0/hrrr::REFD-F0000-0/{z}/{x}/{y}.png`

### Localhost verification

- GDPS MSLP: map status `ready` · `Available (verified WMS)`.
- HRRR composite reflectivity: map status `ready` · `Available (verified map tiles)`.
- RAP temperature: map status `unavailable` · `DATA UNAVAILABLE` with honest note.

### Automated verification

- `npm run typecheck`: PASS
- `npm run test:verify`: PASS
- `node scripts/test-phase14-model-restoration.mjs`: PASS

## Honesty Notes

- No synthetic HRRR/RAP/GFS/NAM/GDPS meteorology was added.
- RAP/GFS/NAM remain unavailable for map products rather than showing placeholder fields.
- NAM deprecation at NOMADS was recorded as an availability issue, not hidden as a rendering defect.
- Missing services produce explicit `DATA UNAVAILABLE` states on the map.