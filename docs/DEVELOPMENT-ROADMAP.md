# MesoVortexWX Development Roadmap

**Date:** 2026-12-26  
**Repository:** mesovortexWX (main branch)  
**Build Status:** Verified (tsc --noEmit, test:verify 254 checks, npm run build all pass)

## Prioritization Principles

1. **Repair before replace** — Fix partially implemented/broken features before creating new ones
2. **Verified data only** — No synthetic data; all camera/media must be real upstream
3. **No API keys publicly exposed** — All data sources must be keyless or use secure backend proxies
4. **Windows release verification separate** — Keep Linux development and Windows release tracks separate
5. **Manageable phases** — Do not implement hundreds of features in a single phase

---

## PHASE 1 — Repair Existing Features (Immediate)

**Goal:** Fix partially implemented features before adding new ones.

| # | Feature | Area | Effort | Dependencies |
|---|---------|------|--------|--------------|
| 1.1 | Implement NROT (Normalized Rotation) algorithm | Radar | Medium | `lib/radar/nrot.ts`, dual-pol data |
| 1.2 | Implement storm cell tracking with ID persistence | Radar | High | `lib/radar/storm-analysis.ts`, Level II volume data |
| 1.3 | Expand HRRR model field coverage (1/33 → more) | Models | High | `sharppy_service/hrrr_decoder.py`, NOAA S3 wrfprsf |
| 1.4 | Add GDPS/GDPS-GEML additional fields | Models | Medium | `lib/model-registry.ts`, WMS BBOX already fixed |
| 1.5 | Implement winter weather data sources (snow, ice, precip type) | Hydrology | Medium | NOAA WPC, NWS winter products |
| 1.6 | Implement flash flood guidance (FFG) data source | Hydrology | Medium | WPC FFG data |
| 1.7 | Add side-by-side sounding comparison (HRRR vs RAOB) | Soundings | Medium | `components/sounding/SkewTCanvas.tsx`, both data sources |

**Exit criteria:** All partially implemented features moved to WORKING AND VERIFIED. No regression in existing test suite.

---

## PHASE 2 — Advanced Radar Interrogation

**Goal:** Complete the radar interrogation suite.

| # | Feature | Area | Effort | Dependencies |
|---|---------|------|--------|--------------|
| 2.1 | Complete dual-pol product suite (CC, ZDR, KDP full implementation) | Radar | Medium | Dual-pol data sources verified |
| 2.2 | Implement storm attribute extraction (mesocyclone, tornado vortex signature) | Radar | High | Rotation detection, NROT from Phase 1 |
| 2.3 | Add radar volume rendering improvements (4D timeline refinement) | Radar | Medium | `components/radar/VolumetricRadar.tsx` |
| 2.4 | Implement radar echo top product | Radar | Low | Level II data already available |
| 2.5 | Add VIL (Vertically Integrated Liquid) product | Radar | Low | Dual-pol data, already in StormXRay |

**Exit criteria:** All radar products in capability matrix working with real data.

---

## PHASE 3 — Radar Cross-Sections and Storm Tracking

**Goal:** Complete cross-section and storm tracking capabilities.

| # | Feature | Area | Effort | Dependencies |
|---|---------|------|--------|--------------|
| 3.1 | Complete cross-section draw mode (multiple segments, curved paths) | Cross-sections | Medium | `components/CrossSectionModal.tsx` |
| 3.2 | Implement cross-section save/load | Cross-sections | Low | Local storage |
| 3.3 | Add storm track forecast (project cell movement) | Storm Tracking | High | Cell tracking from Phase 1, HRRR wind fields |
| 3.4 | Implement storm split/merge detection | Storm Tracking | Medium | Cell tracking from Phase 1 |
| 3.5 | Add hail size estimation from dual-pol | Storm Tracking | Medium | `components/radar/StormXRay.tsx` hail panel |

**Exit criteria:** Cross-sections fully functional with save/load; storm tracking with forecast projection.

---

## PHASE 4 — Advanced Satellite Products

**Goal:** Complete satellite product suite.

| # | Feature | Area | Effort | Dependencies |
|---|---------|------|--------|--------------|
| 4.1 | Implement Infrared satellite product | Satellite | Medium | NOAA GOES IR channel via GIBS |
| 4.2 | Implement Night Microphysics RGB | Satellite | Medium | NOAA GOES night microphysics via GIBS |
| 4.3 | Resolve Airmass satellite (find alternative source or mark unavailable) | Satellite | Low | Current source blocked |
| 4.4 | Add satellite imagery animation/looping controls | Satellite | Low | `lib/satellite/satellite-history.ts` |
| 4.5 | Implement satellite-derived products (cloud top height, etc.) | Satellite | High | Multi-channel GOES data |

**Exit criteria:** IR, Night Microphysics, and True Color/Visible/Water Vapor all working.

---

## PHASE 5 — Lightning Intelligence

**Goal:** Complete lightning analysis capabilities.

| # | Feature | Area | Effort | Dependencies |
|---|---------|------|--------|--------------|
| 5.1 | Add lightning jump alerts (rapid flash rate increase) | Lightning | Medium | GLM data already available |
| 5.2 | Implement lightning density clustering | Lightning | Medium | `lib/lightning/glm-metrics.ts` |
| 5.3 | Add lightning-related severe weather correlation | Lightning | Medium | GLM + radar correlation |
| 5.4 | Integrate NLDN lightning (if keyless source found) | Lightning | High | NLDN data source TBD |
| 5.5 | Implement lightning NOAA (LIS/OTD) historical data | Lightning | High | Historical lightning source TBD |

**Exit criteria:** GLM real-time lightning with jump alerts and density clustering working.

---

## PHASE 6 — Sounding Comparison and Analysis

**Goal:** Complete sounding analysis suite.

| # | Feature | Area | Effort | Dependencies |
|---|---------|------|--------|--------------|
| 6.1 | Complete side-by-side sounding comparison (HRRR vs RAOB) | Soundings | Medium | Phase 1.7, both data sources verified |
| 6.2 | Add sounding parameter climatology (normal vs current) | Soundings | Medium | Historical RAOB data |
| 6.3 | Implement sounding-based severe weather indices (K-index, Showalter, etc.) | Soundings | Medium | `lib/sounding/analysis.ts` |
| 6.4 | Add sounding profile export (Skew-T image, text, BUFR) | Soundings | Low | `components/sounding/SkewTCanvas.tsx` |
| 6.5 | Implement ensemble sounding comparison | Soundings | High | GEFS/ensemble data source |

**Exit criteria:** Full sounding comparison with difference fields and export capability.

---

## PHASE 7 — Forecast Model Improvements

**Goal:** Expand model coverage from 0/20 fully implemented to core models working.

| # | Feature | Area | Effort | Dependencies |
|---|---------|------|--------|--------------|
| 7.1 | Complete HRRR implementation (1/33 → all fields) | Models | High | `sharppy_service/hrrr_decoder.py`, NOAA S3 |
| 7.2 | Complete GDPS implementation (15/33 → all fields) | Models | High | WMS BBOX fixed (Phase 37D) |
| 7.3 | Complete GDPS-GEML implementation (2/33 → all fields) | Models | Medium | WMS BBOX fixed |
| 7.4 | Add GFS model integration | Models | High | NOAA NOMADS/GFS data |
| 7.5 | Add NAM model integration | Models | High | NOAA NOMADS/NAM data |
| 7.6 | Implement model ensemble comparison | Models | High | Multiple model sources |

**Exit criteria:** HRRR, GDPS, GDPS-GEML, GFS, NAM all fully implemented with real data.

---

## PHASE 8 — Severe-Weather Analysis

**Goal:** Complete severe weather analysis capabilities.

| # | Feature | Area | Effort | Dependencies |
|---|---------|------|--------|--------------|
| 8.1 | Complete winter weather data integration | Severe | Medium | Phase 1.5 |
| 8.2 | Complete flash flood guidance integration | Severe | Medium | Phase 1.6 |
| 8.3 | Add tornado probability index | Severe | Medium | Rotation detection, NROT, shear data |
| 8.4 | Add hail probability index | Severe | Medium | Dual-pol data, MESH/SHI from StormXRay |
| 8.5 | Add wind damage potential index | Severe | Medium | Velocity data, surface observations |

**Exit criteria:** Winter weather, FFG, and all severe indices working with real data.

---

## PHASE 9 — Aviation Weather

**Goal:** Complete aviation weather suite.

| # | Feature | Area | Effort | Dependencies |
|---|---------|------|--------|--------------|
| 9.1 | Integrate SIGMET data source | Aviation | Medium | NOAA aviation weather (keyless preferred) |
| 9.2 | Integrate AIRMET data source | Aviation | Medium | NOAA aviation weather |
| 9.3 | Add icing/turbulence forecasts | Aviation | High | NOAA aviation weather models |
| 9.4 | Implement aviation weather briefing tool | Aviation | High | METAR, TAF, SIGMET, AIRMET integration |
| 9.5 | Add flight route weather analysis | Aviation | High | Great-circle route + weather interpolation |

**Exit criteria:** METAR, TAF, PIREP, AirSigMet, AFD, SIGMET, AIRMET all working.

---

## PHASE 10 — Hydrology and Winter Weather

**Goal:** Complete hydrology and winter weather capabilities.

| # | Feature | Area | Effort | Dependencies |
|---|---------|------|--------|--------------|
| 10.1 | Integrate USGS streamflow/river gauge data | Hydrology | High | USGS API (keyless) |
| 10.2 | Add snow depth/snowfall products | Winter | Medium | NOAA snow analysis |
| 10.3 | Add ice accumulation products | Winter | Medium | NOAA ice analysis |
| 10.4 | Implement precipitation type (rain/snow/sleet/freezing rain) | Winter | Medium | Model data + surface observations |
| 10.5 | Add flood watch/warning integration | Hydrology | Low | NWS alerts already available |

**Exit criteria:** Streamflow, snow, ice, and precipitation type all working.

---

## PHASE 11 — AI-Assisted Meteorological Interpretation

**Goal:** Expand AI capabilities without exposing API keys.

| # | Feature | Area | Effort | Dependencies |
|---|---------|------|--------|--------------|
| 11.1 | Implement local AI inference (no external API key) | AI | High | `lib/mesoai/qwen-adapter.ts` needs local model |
| 11.2 | Add AI-based severe weather detection | AI | Medium | `lib/mesoai/detection-engine.ts` |
| 11.3 | Implement AI weather summary generation | AI | Medium | `components/WeatherAssistant.tsx` |
| 11.4 | Add AI-based forecast interpretation | AI | Medium | Model data + AI summary |
| 11.5 | Implement AI storm identification | AI | High | Radar data + ML model |

**Exit criteria:** AI features working without exposing API keys publicly. Local inference preferred.

---

## PHASE 12 — Camera System Expansion

**Goal:** Add remaining state camera coverage.

| # | Feature | Area | Effort | Dependencies |
|---|---------|------|--------|--------------|
| 12.1 | Resolve Louisiana cameras (find keyless source) | Cameras | High | 511LA requires API key — blocked |
| 12.2 | Resolve Ohio cameras (find keyless source) | Cameras | High | OHGO requires API key — blocked |
| 12.3 | Resolve Alabama cameras (find alternative source) | Cameras | High | Incapsula bot protection — blocked |
| 12.4 | Resolve Pennsylvania cameras (find keyless source) | Cameras | High | PennDOT requires token — blocked |
| 12.5 | Add Canadian provincial cameras | Cameras | Medium | Environment Canada (if keyless) |

**Exit criteria:** Maximum possible camera coverage with available keyless sources.

---

## PHASE 13 — Windows Release Verification (Separate Track)

**Goal:** Verify Windows installer builds and runs correctly.

| # | Feature | Area | Effort | Dependencies |
|---|---------|------|--------|--------------|
| 13.1 | Fix Windows CI pipeline (electron-rebuild python3 path) | Windows | Low | `.github/workflows/windows-installer.yml` |
| 13.2 | Verify SHARPpy service runs in packaged Windows app | Windows | Medium | `desktop/main.cjs`, Python service startup |
| 13.3 | Test Windows installer on actual Windows hardware | Windows | High | Windows VM or physical machine |
| 13.4 | Verify camera HLS playback in Electron on Windows | Windows | Medium | hls.js in Electron/Chromium |
| 13.5 | Publish Windows installer as draft release | Windows | Low | `electron-builder --win nsis` |

**Exit criteria:** Windows installer builds, installs, and runs correctly. SHARPpy service embedded. Camera video works.

**Note:** This phase runs separately from Linux development. Do not block Linux features on Windows verification.

---

## RESOURCE ESTIMATES

| Phase | Estimated Effort | Prerequisites |
|---|---|---|
| Phase 1 (Repair) | 2-3 weeks | None |
| Phase 2 (Radar) | 1-2 weeks | Phase 1 |
| Phase 3 (Cross-sections/Tracking) | 2-3 weeks | Phase 1, 2 |
| Phase 4 (Satellite) | 1-2 weeks | None |
| Phase 5 (Lightning) | 1-2 weeks | None |
| Phase 6 (Soundings) | 1-2 weeks | Phase 1 |
| Phase 7 (Models) | 3-4 weeks | Phase 1 |
| Phase 8 (Severe) | 2-3 weeks | Phase 1 |
| Phase 9 (Aviation) | 3-4 weeks | None |
| Phase 10 (Hydrology/Winter) | 3-4 weeks | Phase 1 |
| Phase 11 (AI) | 4-6 weeks | Phase 1 |
| Phase 12 (Cameras) | 2-4 weeks | None |
| Phase 13 (Windows) | 2-3 weeks | Separate track |

**Total estimated effort:** ~26-38 weeks (approximately 6-9 months)

---

## RECOMMENDED NEXT IMPLEMENTATION PHASE

**Phase 1 — Repair Existing Features**

Rationale:
1. All existing tests pass — no regressions to worry about
2. Partially implemented features are the biggest gaps (NROT, model coverage, storm tracking)
3. Fixing these provides immediate value to users without requiring new data sources
4. Lowest risk — building on existing verified code
5. Prepares the foundation for Phases 2-7

**Immediate next steps:**
1. Implement NROT algorithm in `lib/radar/nrot.ts`
2. Expand HRRR decoder field coverage in `sharppy_service/hrrr_decoder.py`
3. Implement storm cell tracking in `lib/radar/storm-analysis.ts`
4. Add winter weather data sources
