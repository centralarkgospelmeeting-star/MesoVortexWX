# Satellite Capability Audit

Date: 2026-12-03
Mode: **Audit only. No fixes. No new sources. No fabricated functionality.**
Verified against source + `lib/satellite.ts`, `lib/satellite/capability-
matrix.ts`, `lib/global-capability-matrix.ts`, `app/api/lightning/glm`,
`lib/lightning/glm-metrics.ts`, `RadarMap`, `npm run test:verify` **31 PASS**.
Live probes noted; app-level status not assumed. 

**Output**: `WORKING`, `PARTIAL`, `BROKEN`, `UNAVAILABLE`.

- **WORKING**: implemented & verified app-level (with limits). 
- **PARTIAL**: implemented but not all products/sectors/frames/archive verified. 
- **BROKEN**: app-wired but currently failing. 
- **UNAVAILABLE**: not implemented/verified; `DATA UNAVAILABLE`. 

==================================================
## GOES EAST (`goes-east`, `goes_east`, `GOES-East`, `North America`)

| Capability | Status | Evidence |
|------------|--------|----------|
| **GeoColor** | **UNAVAILABLE** | `geocolor` `available:false`; `UNAVAILABLE`; no verified XYZ; `NOAA STAR static` not XYZ; `GeoColor` not wired. Live `goes_east_conus_geocolor` probe not app-supported (no PNG). No fabrication. |
| **True Color** | **UNAVAILABLE** | `GeoColor` true color day/multispectral IR night unavailable; `geocolor` `UNAVAILABLE`. (A separate IEM `true_color` tile may respond, but MesoVortexWX does not wire/verify it.) |
| **Visible** | **PARTIAL** | `visible`/`ch02`, `ch02`, IEM `goes_east_conus_ch02`, `ch02`, `goes_east...ch02`, verified known-content probes, daytime nature; not all sectors/times. Live `ch02` 200. |
| **Clean IR** | **PARTIAL** | `ir`, `ch13`, `Clean Longwave IR`; `infrared`; `goes_east...ch13`. |
| **Longwave IR** | **PARTIAL** | `ir`,`ch13`,`ch14`,`ch15`,`ch16`; `longwave`. `ch13` 10.3, `ch14` 11.2, `ch15` 12.3, `ch16` 13.3. |
| **Shortwave IR** | **PARTIAL** | `ch07`, `Shortwave IR 3.9µm`, `ch11` cloud-top phase; live `ch07` 200. |
| **Upper WV** | **PARTIAL** | `wv-upper`/`ch08`, `water_vapor`,`wv_upper`,`ch08`. |
| **Mid WV** | **PARTIAL** | `wv-mid`/`ch09`, `wv_mid`,`ch09`. |
| **Lower WV** | **PARTIAL** | `wv-lower`/`ch10`, `wv_lower`,`ch10`. |

**GOES East overall `PARTIAL`.** `sector_conus`, `sector_fulldisk`,
`puertorico`, `mesoscale` `PARTIAL`; `no archive/playback`; `GeoColor/GLM`
`UNAVAILABLE`. `not official`. 

==================================================
## LIGHTNING (`GLM`, `NOAA GOES-R GLM`, `/api/lightning/glm`, `glm_lightning`)

| Capability | Status | Evidence |
|------------|--------|----------|
| **GLM flashes** | **UNAVAILABLE** (currently) | `glm_lightning` `UNAVAILABLE`; `/api/lightning/glm` `available:false`, `DATA UNAVAILABLE - GLM parser/runtime not available`; `PY=/tmp/opencode/glm-venv/bin/python` absent; no `glm.py` runtime; no flash invented. `glm-metrics` can derive **only from real flashes**. |
| **GLM density** | **UNAVAILABLE** | `glm_lightning` `UNAVAILABLE`; `deriveGlmMetrics` `flashCount`,`flashesPerMinute`,`occupiedCells01Deg` **app-derived, not official GOES Flash Extent Density**; no source when `available:false`. `DATA UNAVAILABLE`. |
| **GLM extent density** | **UNAVAILABLE** | `not official GOES Flash Extent Density (FED)`; `cannot tell cloud-to-ground vs intracloud`; `no lightning tracks`; `extentLatKm/LonKm` app-derived only; `glm_lightning` `UNAVAILABLE`. |

**BROKEN?** No fabricated break; runtime/source absent → `UNAVAILABLE`. No
fix. 

==================================================
## FIRE (`fire`, `fire_smoke`, `fire-temperature`)

| Capability | Status | Evidence |
|------------|--------|----------|
| **Fire detection** | **UNAVAILABLE** | `fire_smoke` `UNAVAILABLE`; `fire-temperature` `available:false`; no verified XYZ; no `Fire Temperature RGB`. |
| **Hotspots** | **UNAVAILABLE** | `fire-temperature` `Fire/hotspot identification` but `available:false`; `fire_smoke` `UNAVAILABLE`. No hotspot layer. |
| **Thermal anomalies** | **UNAVAILABLE** | no verified satellite thermal anomaly source; no synthetic. `fire_smoke` `UNAVAILABLE`. |

==================================================
## SATELLITE LOOPS / `sat_history`

| Capability | Status | Evidence |
|------------|--------|----------|
| **Playback** | **UNAVAILABLE** | `sat_history` `UNAVAILABLE`; `RadarMap` `archiveAvailable=false`; `satellite archive/playback not verified`; `no satellite archive pipeline`; `not rapid scan`. `UNAVAILABLE`. |
| **Frame counts** | **UNAVAILABLE** | no satellite frame source; `DATA UNAVAILABLE`; not assumed. |
| **Timelines** | **UNAVAILABLE** | no satellite timeline; `no satellite archive`. |
| **Animation controls** | **UNAVAILABLE** | `sat_history` `UNAVAILABLE`; `satellitePlayback` no verified; `sat_smoothing` `UNAVAILABLE`. |

**Satellite loops `UNAVAILABLE`.** 

==================================================
## EVERY SATELLITE CAPABILITY (inventory)

### Platforms
- **GOES-East** `PARTIAL`; **GOES-West** `PARTIAL`.
- **Himawari** `PARTIAL` only `visible/ch02` legacy full-disk; IR/WV/GeoColor `UNAVAILABLE`.
- **Meteosat** `PARTIAL` `TESTED_LIVE`, `msg_fes:vis006/ir108/wv062`, `meteosat-fes`, `EUMETSAT`, no `GeoColor`, no `GOES ABI`, no archive.
- **VIIRS** `UNAVAILABLE`.
- **GOES ABI Channels** `PARTIAL`; **Visible/IR/WV** `PARTIAL`; **GeoColor** `UNAVAILABLE`.
- **sector_conus/fulldisk/mesoscale** `PARTIAL`; `meteosat-fes` `PARTIAL`; `no moving sector fixed probe`.
- **rapid_scan** `UNAVAILABLE`. **sat_history** `UNAVAILABLE`.
- **North America / Europe-Africa / Asia-Pacific** satellite groups `PARTIAL`; unknown `UNAVAILABLE`.

### Products in `SATELLITE_PRODUCTS`
- **WORKING/PARTIAL only where `available:true` + verified**; `DATA UNAVAILABLE` otherwise. 
- `visible`, `ir`, `wv-upper/mid/lower`, `ch01`–`ch16`, `ch02`,`ch07`,`ch08`,`ch09`,`ch10`,`ch11`,`ch13`,`ch14`,`ch15`,`ch16` `PARTIAL`.
- `geocolor`, `airmass`, `sandwich`, `day-cloud-phase`, `fire-temperature`,
  `dust`, `fire_smoke`, `fire-temperature`, `cloud_phase`, `day_night`,
  `glm_lightning`, `enhanced_ir`, `airmass_rgb`, `dust_rgb`, `fire_smoke`,
  `cloud_phase`, `day_night`, `rapid_scan`, `sat_history` `UNAVAILABLE`.
- `Meteosat` only `visible/ir/wv-upper`; `Himawari` only `visible/ch02`. 

### `SATELLITE_CAPABILITY_MATRIX`
- `goes_east`,`goes_west` `PARTIAL`; `himawari` `PARTIAL`; `meteosat` `PARTIAL`; `viirs` `UNAVAILABLE`.
- `abi_channels`,`visible`,`infrared`,`water_vapor`,`wv_upper`,`wv_mid`,`wv_lower` `PARTIAL`.
- `enhanced_ir`,`geocolor`,`airmass_rgb`,`dust_rgb`,`fire_smoke`,`cloud_phase`,`day_night`,`glm_lightning` `UNAVAILABLE`.
- `sector_conus`,`sector_fulldisk`,`sector_meteosat_fes`,`sector_mesoscale` `PARTIAL`; `rapid_scan` `UNAVAILABLE`.
- `sat_history`,`sat_smoothing`,`sat_custom_color`,`sat_cross_section`,`sat_3d`,`sat_radar_compare`,`sat_atmo_overlays` `UNAVAILABLE`.
- `WORKING` vs `PARTIAL` preserved; no `RESTRICTED` satellite currently except schema. 

==================================================
## NO FIXES

No code changes. No feature additions. No new satellite. `DATA UNAVAILABLE`. 
`test-verify` 31. 
