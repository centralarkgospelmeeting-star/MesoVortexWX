# Release Track E — Global Weather & Tropical Operations

Date: 2026-12-02
Mission: expand beyond North America-focused operations. **No fabricated
products. No synthetic coverage.** `DATA UNAVAILABLE`. Region-dependent verified
sources; global workflow preserved.

Verification: `npm run typecheck`, `npm run test:verify` 31 PASS,
`rm -rf .next && npm run build`. 

==================================================
## 1. GLOBAL SATELLITE AUDIT + Capability Matrix

**Inventory**: `SatelliteBird` `goes-east`, `goes-west`, `himawari`,
`meteosat`. `SATELLITE_CAPABILITY_MATRIX`. `lib/global-capability-matrix.ts`
`GLOBAL_CAPABILITY_MATRIX`. `WORKING/PARTIAL/UNAVAILABLE/RESTRICTED`. 

- **GOES East**: `goes_east` `PARTIAL`; IEM GOES-East TMS; real; not all
  products/sectors verified.
- **GOES West**: `goes_west` `PARTIAL`; IEM GOES-West TMS.
- **Himawari**: `himawari` `PARTIAL`; `SatelliteBird`; `asia-pacific`;
  `fulldisk`; `goes_himawari_ch02`. `Asia/Pacific`. 
- **Meteosat**: `meteosat` `PARTIAL` `TESTED_LIVE`; `europe-africa`;
  `meteosat-fes`; EUMETSAT WMS; no ABI aliasing; no new satellite. 

**Global Capability Matrix** includes satellite + Canada + international +
tropical + global workflow. `GLOBAL_CAPABILITY_MATRIX`. 

==================================================
## 2. TROPICAL OPERATIONS

**Tropical Workspace** `components/tropical/TropicalWorkspace.tsx`
`data-tropical-workspace`, `openPanel==='Tropics'`, `TropicalMode`,
`Open Tropical Mode`, `setShowHurricanes`, `setOpenPanel('Tropics')`.
Supports **Tropical cyclones**, **Hurricanes**, **Typhoons**, **Cyclones**.
Verified sources only. `No placeholder storms`. `No synthetic tracks`.
`DATA UNAVAILABLE`.

**Display** (only when verified):
- `position` **Current position**
- `forecastPoints`, `forecastTrack`, `forecastCone` **Track / forecast position**
- `intensity`, `maxWindKt`, `pressureMb`, `movement`, `normalizeIntensity`
  **Intensity**
- `watchesWarnings`, `windRadii`, `watchWarning`, `advisory` **Watches / warnings**
  `advisoryNumber/date/headline/url/source`; `NHC`, `CPHC`, `JTWC`.
- **Sources**: `/api/tropical/cyclones` NHC/CPHC `NHC_CURRENT`, `MAPSERVER`,
  `SLOTS`, `queryLayer`, `watchWarning`, `track`, `cone`, `windRadii`,
  `forecastPoints`; `/api/tropical/jtwc` JTWC RSS; `/api/nhc/outlooks`.
- `RadarMap` `showHurricanes`, `updateHurricanes`, `HURRICANE_*`, `openStormPopup`,
  `ACTIVE TROPICAL CYCLONE`, `Official advisory`, `hurricaneStatus`.
- **No synthetic storms**; `Unavailable`; `DATA UNAVAILABLE`. 

==================================================
## 3. HIMAWARI

`himawari` `PARTIAL`. Add support **where available**; no fabrication.
- **Visible**: `visible`/`ch02`, IEM `goes_himawari_ch02`, verified limited
  static low-detail full-disk. 
- **Infrared**: `UNAVAILABLE` unless verified; `DATA UNAVAILABLE`. 
- **Water vapor**: `UNAVAILABLE`; `DATA UNAVAILABLE`. 
- **GeoColor**: `UNAVAILABLE` (`geocolor` `UNAVAILABLE`; no verified XYZ
  GeoColor); not faked. 
Other Himawari channels/sectors `UNAVAILABLE`. 

==================================================
## 4. METEOSAT

`meteosat` `PARTIAL`. EUMETSAT `view.eumetsat.int/geoserver/wms`, `MSG SEVIRI`,
`msg_fes`, full Earth disk, `EPSG:3857`, live `GetMap`. 
- **Visible**: `visible` `msg_fes:vis006` `VIS006`. 
- **Infrared**: `ir` `msg_fes:ir108` `IR108`. 
- **Water vapor**: `wv-upper` `msg_fes:wv062` `WV062`; only verified WV6.2;
  no `wv-mid/lower` Meteosat aliasing. 
- `GeoColor` `UNAVAILABLE`; no ABI aliasing; no new network; no GLM. 

==================================================
## 5. CANADA AUDIT

- **Environment Canada radar**: `canada-eccc`, ECCC/MSC GeoMet,
  `RADAR_1KM_RRAI`, `Radar-Rain_14colors`, `PARTIAL`, `VERIFIED`, national
  1km composite, `COMPOSITE_SOURCES`. Not Canadian site-radar products. 
- **Canadian warnings**: `NOT_IMPLEMENTED` / `DATA UNAVAILABLE`; `Canadian
  warnings and forecast zones are not implemented`; not NWS. 
- **Canadian products**: `ECCC/MSC GeoMet`, `GDPS-GEML` `READY_NOW` verified
  `temp/wind` + `ECCC Open Government Licence`; `GDPS`, `Canadian GEM/RDPS/
  HRDPS`, `gdps-geml`, `nam3km`; `NEEDS_SOURCE` `PARTIAL`. 
`lib/data-sources.ts`, `lib/model-registry.ts`, `lib/radar/composite-sources.ts`.

==================================================
## 6. INTERNATIONAL ALERTS

**Availability matrix** `GLOBAL_CAPABILITY_MATRIX`. 
- **United States**: NWS `/api/alerts`, `/api/warnings`, `normalizeNwsCollection`,
  `alertsToFeatureCollection`, `DATA UNAVAILABLE`. `WORKING`. 
- **Canada**: `ECCC` warnings `NOT_IMPLEMENTED`. 
- **Global/non-US alerts**: `NOT_IMPLEMENTED`; no synthetic international
  alerts; region-dependent. 
- **Tropical warnings**: JTWC `PARTIAL`, NHC/CPHC `watchesWarnings`, `windRadii`.
- **No official non-US alert replacement**; `not official`. 

==================================================
## 7. GLOBAL WORKFLOW

Radar + satellite + alert workflow preserved across supported regions.
`Radar`, `Satellite`, `Alerts`, `Composite`, `Models`, `Observations`,
`Sounding`, `Tropics`, `PANEL_Z`, `PANEL_CHROME`, `openPanel`, `tab`,
`overlayMode`. `showSatelliteOverlay`, `showWarnings`, `showHurricanes`.
`Satellite` `regional groups` `North America`, `Europe/Africa`, `Asia/Pacific`.
`DATA UNAVAILABLE`. No new weather system; no fabricated products. 

## OUTPUT

1. **Global Capability Report**: `GLOBAL_CAPABILITY_MATRIX`, satellite matrix,
   global workflow. 2. **Tropical Operations Report**: `TropicalWorkspace`,
   NHC/CPHC/JTWC, current/track/forecast/intensity/watches. 3. **International
   Support Report**: non-US `NOT_IMPLEMENTED`, `PARTIAL`, `UNAVAILABLE`.
4. **Canada Report**: ECCC radar composite, warnings not implemented, Canadian
   models. 5. **Verification**: `typecheck`, `test:verify` 31, `build`, 
   `no fabricated products`, `no synthetic coverage`, `DATA UNAVAILABLE`.

Commit: `Release Track E: global weather and tropical operations`.
