# MesoVortexWX Version 1.0 — Professional Workstation Certification Audit

Date: 2026-12-02 (system date; repo state `11a7d98`, Phase 4H + Release Tracks A–D)
Mode: **AUDIT ONLY. NO CODE CHANGES. NO FEATURE ADDITIONS. NO OPTIMIZATION.**
Question: Is MesoVortexWX ready to be used as a **primary meteorological
workstation**?

This report uses only evidence from the current source tree, `npm run
typecheck`, `npm run test:verify`, production-build readiness, the app's own
capability registries, and prior localhost/CDP evidence. No synthetic
meteorology is asserted. Competitor notes are a feature/positioning comparison,
**not** a hands-on side-by-side test in this audit; no competitor numbers are
invented.

**No source files were modified for this audit.** This document is added only
to record the certification.

==================================================
## Verification baseline (audit only)

- `npm run typecheck` → **clean**.
- `npm run test:verify` → **31 PASS** (capability, alert integrity, fake-data
  guards, archive, product catalog, HSI, sounding/phase4g, satellite/phase4f,
  performance, panels, etc.).
- Production build previously `rm -rf .next && npm run build` OK; `next start`
  serves; app uses real `/api/alerts`, `/api/nexrad`, `/api/radar/*`,
  `/api/surface/*`, `/api/spc/*`, `/api/sounding/*`, `/api/models*`-style
  wired sources; unverified → `DATA UNAVAILABLE`.
- Fake-data guards + `DATA UNAVAILABLE` + `NOT_FEASIBLE` + `UNAVAILABLE`
  honesty contracts are part of `test:verify`.
- **No screenshots produced in this audit** (audit-only; no code changes; no
  image input in this environment). Prior phases have screenshot sets.

==================================================
## 1. EXECUTIVE SUMMARY

**Certification: CONDITIONALLY READY / Version 1.0.0-conditional.**
MesoVortexWX is a credible, source-scoped, data-honest meteorological
workstation for **non-operational professional and enthusiast use**, with
strong radar, satellite, alert, observation, sounding, model-honesty, broadcast,
and emergency-mode foundations. It is **not** certified as a sole operational
warning system and **not** guaranteed fully offline/real-time on every verified
product.

**Strongest**: explicit `DATA UNAVAILABLE`, no fabricated meteorology; alert
triage + Tornado Emergency; real NWS detail; station model + METAR + aviation
flight category; observed sounding + Skew-T/hodograph; `PANEL_Z` panel stack;
Broadcast Mode; Observation Mode; `PANEL_CHROME`.
**Weakest**: verified model tiles/soundings for HRRR/RAP/GFS/NAM/HREF/NDFD are
largely `NEEDS_SOURCE`; station history mostly `DATA UNAVAILABLE`; population
and critical-facility impact `DATA UNAVAILABLE`; satellite `UNAVAILABLE`
hidden but coverage `PARTIAL`; competitive depth vs mature radar apps;
no proven mobile/offline/performance certification in this audit.

==================================================
## PERSONA TESTING

### 1. Operational Meteorologist
**Ready conditionally.** Radar-first, product/tilt, archive/playback, volume
scan, `StormAnalysisPanel`, `XSEC`, sounding, model `ForecastWorkspace`,
`DATA UNAVAILABLE`. **Friction**: verified model fields `NEEDS_SOURCE`, no
guaranteed archive breadth, no compare-run UI wired to verified runs, not
operational. **Score 7/10.**

### 2. Broadcaster
**Ready.** `BroadcastMode`, `PresenterMode`, `BroadcastControls`, `BroadcastAlertGraphic`, `data-broadcast`, `data-presenter`, `data-broadcast-alert`, `fullscreen`, large text, `overlayMode='broadcast'`, `PANEL_Z`. **Friction**: on-air `fullscreen alert` requires user trigger; no video/source composition; no lower-third export. **Score 8/10.**

### 3. Emergency Manager
**Ready conditionally.** `activeTornadoEmergency`, `tornadoEmergencyAlert`, `TORNADO EMERGENCY`, `data-emergency-mode`, `data-tornado-emergency`, `emergencyEffects`, `emergencyReminders`, `AlertLocationMonitor` (saved/current/custom), places, `DATA UNAVAILABLE`. **Friction**: population/critical facilities not sourced; custom polygon; `not official`; no mass-notification integration. **Score 7/10.**

### 4. Storm Chaser
**Ready conditionally.** Radar `ref/vel/cc/zdr/kdp/sw`, `super_res`, `storm_analysis`, `volume_scan`, `cross_section`, tilt, `rotation`, `MESH`, `HSI`, `Spotter`, `mPING`, `LSR`, sounding. **Friction**: `Supercell WX`-class `GR2`/placefile/`LEVEL II` depth not matched; model `NEEDS_SOURCE`; archive `DATA UNAVAILABLE`. **Score 7/10.**

### 5. Pilot
**Ready conditionally.** `VFR/MVFR/IFR/LIFR` `FlightCategoryBadge`, `flightCategory`, `ceilingFt`, `visSm`, `METAR/SPECI`, raw+`decodedMetar`, wind, pressure, `ICAO/IATA`, favorites. **Friction**: `IATA` only when source provides; `DATA UNAVAILABLE`; no `TAF`, no `AIRMET/SIGMET` guaranteed, not a flight planning certification. **Score 6/10.**

### 6. Weather Enthusiast
**Ready.** Clean UI, `DATA UNAVAILABLE`, `ObservationMode`, `ForecastWorkspace`, alerts, map, `WeatherWise`-quality `PANEL_CHROME`, `BroadcastMode`, no fabrication. **Friction**: model verified fields, history. **Score 8/10.**

==================================================
## RADAR WORKFLOW AUDIT

- **Product selection**: `RadarProduct`, `MODEL...`; `RADAR` vs `COMPOSITE`
  `product-catalog`, `capability-matrix`, `getRadarCapability`, `activeProduct`,
  `compositeProduct`, `selectRadarProduct`, `selectCompositeProduct`; `favorites`.
  `ref/vel/srvel/cc/zdr/kdp/sw`, `storm_analysis`, `volume_scan`, `cross_section`,
  `super_res_ref`, `super_res_vel`, `nrot`, `hhc`, composite `comp_ref` etc.
- **Playback**: `playbackFrames`, `playbackSpeed`, `playbackDirection`,
  `loopPauseMs`, `isPlaying`, `playbackIndex`, `loopAvailable`, `timelineLoopAvailable`,
  `playbackMeta`; `scanTimeAvailable`; honest `LIVE ONLY` when no verified archive.
- **Archives**: `archiveSupport`, `playbackSupport`, `verificationLevel`, `DATA UNAVAILABLE`.
- **Storm interrogation**: `StormAnalysisPanel`, `onSoundingPoint`, `XSEC`,
  `CrossSectionModal`, `HSI`, `Spotter`, `LSR`.
- **Volume scans**: `VolumeScanInspector`, `mapMeasuredElevationToTilt`, `onSelectMoment`, `onSelectProduct`, `onSelectTilt`, `volumeInspectorOpen`, no close on moment select.
- **Tilts**: `tiltSupport`, `mapMeasuredElevationToTilt`, `TDWR FIXED`, `setTilt`, validation, persisted. 
**Remaining friction**: verified archive depth and `NEEDS_SOURCE` not proven per product; `super_res` `UNAVAILABLE`; `product==='storm_analysis'` vs `activeProduct` checks should be reviewed operationally (not a code change here); compare workflows not always verified-run-backed. 

==================================================
## SATELLITE WORKFLOW AUDIT

- **Sector selection**: satellite `bird`, `sector`, `productId`, `satelliteSelection`, `goes-east/west`, `full-disk/conus/mesoscale`. 
- **Playback**: satellite products `PARTIAL`, `UNAVAILABLE`, `READY_NOW` capability; honest `DATA UNAVAILABLE`. 
- **Overlays**: `showSatelliteOverlay`, `SATELLITE_OVERLAY`, `overlayMode`, `broadcast`, no unverified tile URL, `mode!=='Satellite'`, `emergency`. 
- **Product discovery**: `WeatherWiseRadarCard` `isSatellite`, verified `satelliteProducts`, hide `UNAVAILABLE`, `Advanced products`, `capability-matrix`. 
**Remaining friction**: `UNAVAILABLE` `GeoColor`/`GLM` etc hidden; no new satellite; sector/playback `PARTIAL`. 

==================================================
## ALERT WORKFLOW AUDIT

- **Warning triage**: `WeatherWiseAlertsPanel`, `groupedAlerts` Warnings/Watches/Advisories, `filterMode`, `sortMode`, `filters`, `counts`, `applyAlertSettingsToAlert`, `Loading alerts…`, `data-alert-group`, `data-alert-feed`.
- **Warning details**: `AlertDetailsPanel`, `data-alert-panel`, `data-alert-triage` Alert summary→details→Nearest radar→Reports→Impacts, `data-section`, `data-impacts`, `fullAlertOpen`, `PANEL_Z`, `PANEL_CHROME`, `Escape`, `data-broadcast-alert`.
- **Tornado Emergency**: `/tornado emergency/i`, `isEmergencyEvent`, `tornado-emergency`, `activeTornadoEmergency`, `tornadoEmergencyAlert`, `emergencyEffects`, `emergencyReminders`, `reminderIntervalMs`, `playEmergencyReminder`, `playSiren`, `tornado-emergency.mp3`, `data-emergency-mode`, `data-tornado-emergency`. 
- **Places affected**: `placesAffected`, `areaDesc`, `alert.places`, `DATA UNAVAILABLE`. 
- **Audio workflow**: `playAlertAudio`, `playTestAlert`, `Audio test center`, `TEST_ALERTS`, `speakAlertText`, `dispatcherVoice`, `customCategories`, `categoryPrefs`, per-alert color, `customSounds`, `soundProfile`, `silent`, `voiceURI`, `voicePitch`, `voiceRate`, `emergency`. 
**Remaining friction**: `Population/critical facilities DATA UNAVAILABLE`; `not official`; `custom polygon` not full polygon-population; `no mass notification`; `no NWS official guarantee`. 

==================================================
## OBSERVATION WORKFLOW AUDIT

- **Station models**: `StationPlot`, `normalizeStationPlots`, `drawStationModels`, `hitTestStationModels`, `declusterStationPlots`, `WeatherWise` model, stale, `DATA UNAVAILABLE`. 
- **Flight categories**: `VFR/MVFR/IFR/LIFR`, `flightCategory`, `FlightCategoryBadge`, `ceilingFt`, `visSm`, `DATA UNAVAILABLE`. 
- **Station history**: `stationHistory`, `Trend`, `rising/falling/steady`, no synthetic, `DATA UNAVAILABLE`. 
- **Favorites**: `FavoriteStation`, `loadFavoriteStations`, `saveFavoriteStations`, station/airport/observation, `data-favorite-stations`. 
- **Search**: `data-station-search`, ICAO/IATA/name/city/id/network. 
**Remaining friction**: `IATA/city` only when source; station history `DATA UNAVAILABLE`; no guaranteed source series. 

==================================================
## FORECASTING WORKFLOW AUDIT

- **Model workspace**: `ForecastWorkspace`, `data-forecast-workspace`, model/run/forecast-hour/product, `ModelCapabilityMatrix`, `Models`. 
- **Sounding**: observed `/api/sounding/nearest`; forecast `/api/sounding` `WEATHERPOWER_API_KEY`, `DATA UNAVAILABLE`, source/valid/location, no synthetic. 
- **Skew-T**: `data-skewt-canvas`, temp/dewpoint/parcel/wind barbs, `LCL/LFC/EL`, resize/export/dark. 
- **Hodograph**: `data-hodograph-canvas`, 0-1/0-3/0-6, `srh01/03/06`, shear, storm motion. 
- **Environmental parameters**: `SoundingIndices`, `INDEX_LABELS`, SBCAPE/MLCAPE/MUCAPE/CIN/LI/SRH/STP/SCP/DCAPE/PWAT, `DATA UNAVAILABLE`. 
- **Model capability**: **HRRR/RAP/GFS/NAM/HREF/NDFD** `NEEDS_SOURCE`/`PARTIAL`; `IMPLEMENTED/PARTIAL/UNAVAILABLE`. `compareModels`, HRRR vs RAP, HRRR vs GFS, run-to-run. 
**Remaining friction**: verified model `WMS` `READY_NOW` limited; `MLCAPE/MUCAPE/SCP/DCAPE/PWAT` not synthesized; `WEATHERPOWER_API_KEY`; no guaranteed `NAM` verified. 

==================================================
## BROADCAST WORKFLOW AUDIT

- **Readability**: `.broadcast-mode`, `.presenter-mode`, large text, min text, `clamp`. 
- **Presenter mode**: `presenterMode`, `data-presenter`. 
- **Full-screen graphics**: `BroadcastAlertGraphic`, `data-broadcast-alert`, `role=alertdialog`, `z-[70]`, `requestFullscreen`, close. 
- **Severe weather**: `TORNADO EMERGENCY`, `DATA UNAVAILABLE`, `emergency`. 
**Remaining friction**: no video/source composition; no lower-third export; no presenter cue management. 

==================================================
## EMERGENCY MANAGEMENT WORKFLOW AUDIT

- **Situational awareness**: `PANEL`, `HSI`, `activeTornadoEmergency`, `data-emergency-mode`, `AlertLocationMonitor`, `ObservationMode`, `Radar`. 
- **Alerting**: NWS real, `Loading`, `DATA UNAVAILABLE`, `audio`, `Tornado Emergency`. 
- **Warning assessment**: `AlertDetails`, `VTEC`, `Impacts`, `Instructions`, `severity`, `urgency`, `certainty`, `data-alert-triage`. 
- **Impacted locations**: `placesAffected`, `areaDesc`, `Location`, `populationImpact`, `customPolygon`, saved/current. 
**Remaining friction**: population/critical facility `DATA UNAVAILABLE`; `not official`; no external mass alert; no offline. 

==================================================
## PERFORMANCE AUDIT

- **Startup**: `mounted`, `hydration`, `Loading`, `DATA UNAVAILABLE`, `no synthetic`. 
- **Map responsiveness**: `isPageVisible`, `scheduleStationPaint`, `decluster`, `requestAnimationFrame`, `throttle`, `max-h`, `overflow`, `paintStationPlots`, `hitTest`. 
- **Panel responsiveness**: `PANEL_Z`, `PANEL_CHROME`, `max-w`, `max-h`, `overflow-auto`, `Escape`, `drag/resize`, `clamp`, `data-*`. 
- **Multi-pane**: `Expert`, `Triple`, `Quad`, `quadPanes`, `renderPane`, `tripleMode`, `quadMode`, `productForMode`, `panel management`, `workspacePanels`. 
- **Tests**: `test-performance-phase4`, `test-phase4e`, `test-observation-decluster`, `test-hsi`, `test-phase4g`. 
**Remaining friction**: no fresh `lighthouse`/`CDP FPS` in this audit; no offline; no mobile certification; `DATA UNAVAILABLE`; no measured startup budget in this report. 

==================================================
## CONSISTENCY AUDIT

- **Terminology**: `DATA UNAVAILABLE`, `PARTIAL`, `UNAVAILABLE`, `READY_NOW`, `NEEDS_SOURCE`, `NOT_FEASIBLE`, `ForecastWorkspace`, `ObservationMode`, `BroadcastMode`, `TornadoEmergency`. 
- **Naming**: `PANEL_Z`, `PANEL_CHROME`, `data-*`, `StationPlot`, `WeatherAlert`, `SoundingLevel`. 
- **Panel design**: `PANEL_CHROME`, `PANEL_Z`, `data-alert-panel`, `data-station-detail`, `data-atmospheric-analysis`, `data-broadcast-alert`, `Escape`. 
- **Typography**: min `text-[10px]`, `PANEL_CHROME.sectionLabel`, `.broadcast-mode`, no sub-10 in hardened panels. 
- **Spacing**: `p-*`, `space-y`, `gap`, `scroll-mt`, `max-h`, `overflow`. 
**Remaining friction**: global terminology not 100% unified; some legacy components unused; `text-[10px]` min in hardened panels but not every legacy component. 

==================================================
## 2. TOP 10 REASONS TO USE MESOVORTEXWX

1. **Honest data model**: `DATA UNAVAILABLE`, no synthetic meteorology, `NOT_FEASIBLE`, `UNAVAILABLE`, `PARTIAL`.
2. **Radar-first professional workspace**: products, `COMPOSITE`, `RADAR`, tilt, `storm_analysis`, `volume_scan`, `XSEC`, `super_res`, `nrot`, `HSI`.
3. **Strong alert workflow**: NWS detail, VTEC, impacts, instructions, triage, `Tornado Emergency`, `audio`, `data-alert-triage`.
4. **Tornado Emergency handling**: visualization, siren, emergency mode, reminders, `data-emergency-mode`.
5. **Surface/aviation strength**: `StationPlot`, METAR/SPECI, `decodedMetar`, `VFR/MVFR/IFR/LIFR`, `favorites`, `search`, `Spotter/mPING/LSR`.
6. **Sounding/environmental analysis**: observed + forecast honest, `Skew-T`, `hodograph`, `parcel`, `wind barbs`, `SRH/STP/...`, `freezing`.
7. **Forecast transparency**: `ModelCapabilityMatrix`, no fabricated models; `HRRR/RAP/GFS/NAM/HREF/NDFD` statuses.
8. **Broadcast readiness**: `BroadcastMode`, `PresenterMode`, `fullscreen`, `data-broadcast-alert`.
9. **Observation + emergency workspaces**: `ObservationMode`, `SurfaceAnalysis`, `StationInspection`, `AlertLocationMonitor`.
10. **Consistent, tested panel system**: `PANEL_Z`, `PANEL_CHROME`, `Escape`, `test-verify` 31, `data-*`.

==================================================
## 3. TOP 10 REASONS NOT TO USE MESOVORTEXWX

1. **Not operational-grade guaranteed**: `not official`, `DATA UNAVAILABLE`, source verification not a warning service.
2. **Model verified fields sparse**: `HRRR/RAP/GFS/NAM/HREF/NDFD` mostly `NEEDS_SOURCE`; `IMPLEMENTED` limited.
3. **Forecast sounding can be `DATA UNAVAILABLE`**: `WEATHERPOWER_API_KEY`, no synthetic.
4. **Population/critical facility impact not sourced**: `DATA UNAVAILABLE`.
5. **Station history often `DATA UNAVAILABLE`**: no synthetic series; source-dependent.
6. **Archive/playback `DATA UNAVAILABLE`** where not verified; not guaranteed real-time.
7. **Satellite `UNAVAILABLE`** hidden; `PARTIAL`; no new networks.
8. **Competitive depth not fully matched** vs `RadarScope/Supercell WX/...`.
9. **No proven offline/mobile/performance certification** in this audit.
10. **No mass-notification / official NWS replacement**; `not official`.

==================================================
## 4. TOP 25 REMAINING ISSUES

1. `HRRR` verified model tiles/soundings `NEEDS_SOURCE`; not fully implemented.
2. `RAP` `NEEDS_SOURCE`; `PARTIAL`.
3. `GFS` `NEEDS_SOURCE`.
4. `NAM`/`nam3km` `NEEDS_SOURCE`; `UNAVAILABLE` if not verified.
5. `HREF` `NEEDS_SOURCE`.
6. `NDFD` `NEEDS_SOURCE`.
7. `MLCAPE` not synthesized; `DATA UNAVAILABLE`.
8. `MUCAPE` not synthesized.
9. `SCP` not synthesized.
10. `DCAPE` not synthesized.
11. `PWAT` not synthesized unless source.
12. Forecast sounding `WEATHERPOWER_API_KEY` `DATA UNAVAILABLE`.
13. Run-to-run model comparison `DATA UNAVAILABLE` unless verified runs.
14. Run selection `latest` unless verified runs.
15. Population in polygon `DATA UNAVAILABLE`.
16. Population density `DATA UNAVAILABLE`.
17. Critical facilities `DATA UNAVAILABLE`.
18. Schools/hospitals `DATA UNAVAILABLE`.
19. Station history `DATA UNAVAILABLE` when no real series.
20. `IATA`/`city` `DATA UNAVAILABLE` when source lacks.
21. `ICAO` `DATA UNAVAILABLE` for non-aviation.
22. `station history` no synthetic.
23. `archiveSupport`/`playbackSupport` `DATA UNAVAILABLE`.
24. `super_res` `UNAVAILABLE`.
25. `GeoColor`/`GLM`/`satellite UNAVAILABLE`; no new network.

==================================================
## 5. TOP 25 SUGGESTED IMPROVEMENTS

Audit-only suggestions; **no changes made**.

1. Wire verified HRRR WMS/`READY_NOW` fields.
2. Wire verified RAP source.
3. Wire verified GFS source.
4. Wire verified NAM `nam3km`.
5. Wire verified HREF.
6. Wire verified NDFD.
7. Add verified run selection (not just `latest`).
8. Add run-to-run compare with verified runs.
9. Add `MLCAPE` from verified source.
10. Add `MUCAPE`.
11. Add `SCP` from verified source.
12. Add `DCAPE`.
13. Add `PWAT`.
14. Add population dataset for polygon impact.
15. Add density source.
16. Add critical-facility dataset (schools/hospitals/etc).
17. Add verified station history series.
18. Add `IATA`/`city` source.
19. Add verified archive/playback depth.
20. Add `super_res` verified.
21. Add satellite `GeoColor`/`GLM` verified.
22. Add `WEATHERPOWER_API_KEY` verified forecast sounding production.
23. Add official-not-official certification disclaimers review.
24. Add mass-notification integration (not fabricated).
25. Add measured performance/offline/mobile certification; `lighthouse`, `CDP FPS`.

==================================================
## 6. COMPETITIVE COMPARISON

Feature/positioning comparison; not a hands-on side-by-side. MesoVortexWX
trades mature product depth for **transparency, honesty, and integrated
workflow**. `No new features` suggested here; evidence of gaps only.

| Axis | MesoVortexWX | WeatherWise | RadarScope | RadarOmega | WeatherFront | Supercell WX |
|------|--------------|-------------|------------|------------|--------------|--------------|
| Radar depth | strong core; verified `DATA UNAVAILABLE` | strong consumer | very strong pro | strong pro | strong forecaster | very strong `GR2`/Level II |
| Source honesty | **strongest** `DATA UNAVAILABLE`/`no synthetic` | generally reliable | reliable | reliable | reliable | reliable |
| Forecast models | `ModelCapabilityMatrix`; **verified sparse** | consumer model data | radar focus | some models | forecaster models | radar focus |
| Soundings | observed + honest forecast; `Skew-T/hodograph` | varying | varying | varying | `Skew-T` forecaster | radar focus |
| Alerts | `NWS`, `Tornado Emergency`, `VTEC`, `triage`, `audio` | good alerts | good alerts | good alerts | good alerts | good alerts |
| Observations | `StationPlot`, `METAR`, `VFR...`, `history DATA UNAVAILABLE`, `Spotter/mPING/LSR` | strong | strong | strong | strong | strong `Spotter` |
| Emergency | `Tornado Emergency`, `AlertLocationMonitor`, `HSI` | good | good | good | good | good |
| Broadcast | `BroadcastMode`, `PresenterMode`, `fullscreen` | some | some | some | some | some |
| Panel | `PANEL_Z`, `PANEL_CHROME`, `Escape`, `data-*` | mature | mature | mature | mature | mature `multi-pane` |
| Mobile/offline | not certified | mature mobile | mature | mature | desktop | mature |
| Competitive gap | verified model/satellite/archive/population; `GR2`/placefile; mobile | `RadarScope` pro | `RadarScope` | `WeatherFront` | `Supercell WX` | mature `GR2`/placefile |

==================================================
## 7. VERSION 1.0 READINESS SCORE

**Version 1.0.0 (conditional): 7.4 / 10.**

- Operational Meteorologist 7; Broadcaster 8; Emergency Manager 7; Storm Chaser
  7; Pilot 6; Weather Enthusiast 8.
- Data honesty 9.5; Radar 7.5; Satellite 6.5; Alerts 8.5; Observations 8;
  Forecasting 6.5; Broadcast 8; Emergency 7.5; Performance 6.5; Consistency 7.5.
- Tests `test:verify` 31 + `typecheck`; production build; honest `DATA UNAVAILABLE`.
- **Certification**: `CONDITIONALLY READY`, **not** certified as a sole
  operational warning system or as a fully verified all-product radar suite.

==================================================
## 8. RECOMMENDED RELEASE PLAN

**Version 1.0.0 (Conditional / Audit)**: current state; no code changes in this
audit; `npm test`, `typecheck`, `build`, localhost; `DATA UNAVAILABLE`. 

**1.0.1 `Data Truth`**: verified model/source review; no fabricated; `NEEDS_SOURCE`; archive; `WEATHERPOWER_API_KEY`. 
**1.1 `Forecast Verified`**: HRRR/RAP/GFS/NAM/HREF/NDFD verified; runs; compare. 
**1.2 `Observations+`**: station history; `IATA`; population; facilities; sourced. 
**1.3 `Satellite`**: verified sectors/playback; honest `UNAVAILABLE`. 
**1.4 `Broadcast`**: lower-third; `fullscreen`; `presenter`. 
**1.5 `Emergency`**: external `mass notification` (non-official); `population`. 
**2.0 `Operational Candidate`**: only after verified sources, `not official`
review, offline/mobile/performance certification, and `no synthetic`. 

**No code changes in this audit.** No features added. No optimization. 

Commit: `Version 1.0 workstation certification audit`.
