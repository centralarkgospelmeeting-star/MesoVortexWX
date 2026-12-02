# Release Track D — Forecast Models, Soundings, Environmental Analysis

Date: 2026-12-01
Mission: forecasting + environmental analysis using verified model/observational
sources. **No fabricated meteorology. No placeholder values. No synthetic
severe-weather parameters.** `DATA UNAVAILABLE`. `NOT_FEASIBLE`/`UNAVAILABLE`
where no verified source.

NOTE: The user's Release Track D message ends at "After implementation: Use"
and provides no explicit commit string; committed as
`Release Track D: forecast models, soundings, and environmental analysis`.

Evidence: production build + `next start`, CDP 1440×900. Screenshots
`docs/release-track-d-forecast-models-soundings-environmental-analysis-screenshots/`.

==================================================
## 1. Model audit + Model Capability Matrix

Existing `lib/model-registry.ts` `MODEL_CATALOG` `ModelStatus`
`READY_NOW|NEEDS_SOURCE|RESTRICTED|NOT_FEASIBLE`. 

New `lib/model-capability-matrix.ts` `modelCapabilityMatrix()`,
`releaseTrackDModelMatrix()`; `ModelCapability` `IMPLEMENTED|PARTIAL|UNAVAILABLE`.
`RELEASE_TRACK_D_MODELS` = **hrrr**, **rap**, **gfs**, **nam3km**, **href**,
**ndfd**; requested **NAM** = NAM 3km (`nam3km`). `IMPLEMENTED`→`PARTIAL` if
not all fields `READY_NOW`; `READY_NOW`→`IMPLEMENTED`; `NEEDS_SOURCE`/
`RESTRICTED`→`PARTIAL`; `NOT_FEASIBLE`/missing→`UNAVAILABLE`. 

**HRRR**: present `hrrr` NOAA/NCEP `NEEDS_SOURCE`; fields mostly `NEEDS_SOURCE`;
no verified WMS field wired → `PARTIAL`. **RAP**: `rap` `NEEDS_SOURCE`.
**GFS**: `gfs` `NEEDS_SOURCE`. **NAM**: `nam3km` `NEEDS_SOURCE`. **HREF**:
`href` `NEEDS_SOURCE`. **NDFD**: `ndfd` `NEEDS_SOURCE`. (GDPS-GEML has limited
`READY_NOW` verified WMS; not in Release Track D list.) No fabrication; 
`DATA UNAVAILABLE`.

==================================================
## 2. Forecast Workspace

`components/model/ForecastWorkspace.tsx` `data-forecast-workspace` in `Models`.
- **Model selection** (`modelId`, `onSelectModel`, search)
- **Run selection** (`modelRun`, `setModelRun`, `latest`; verified runs only,
  `DATA UNAVAILABLE`; `RadarMap.modelRun`)
- **Forecast hour selection** (`modelForecastHour`, F000/F001/...; `RadarMap`)
- **Product selection** (`modelField`, `activeModelField`; was `Field`, labeled
  Product selection)
- **Model Capability Matrix** `data-model-capability-matrix`.
`modelRun` + `modelForecastHour` passed to `RadarMap`. `getModelById`. `Models`
tab. 

==================================================
## 3. Soundings

`components/sounding/AtmosphericAnalysisPanel.tsx`, `lib/sounding/analysis.ts`.
- **Observed soundings**: `kind='observed'`, `/api/sounding/nearest`
  (IEM RAOB observed), `parseSoundingLevels`.
- **Forecast soundings**: `kind='forecast'`, `/api/sounding`
  (WeatherPower `WEATHERPOWER_API_KEY`, `DATA UNAVAILABLE`/`503` if not
  configured); no fabricated forecast sounding. `data-sounding-toggle`.
- **Source**: `data-sounding-source`, real `source`. **Valid time**:
  `data-sounding-valid`, `validAt`/`observedAt`. **Location**:
  `data-sounding-location`, lat/lon. **Never fabricate soundings.** `error` +
  `DATA UNAVAILABLE`. 

==================================================
## 4. Skew-T

Professional Skew-T/Log-P. Real levels. `data-skewt-canvas`. 
**Temperature** red, **dewpoint** green, **parcel path** dashed `#fbbf24`
(dry adiabatic below real LCL, moist above; `LCL`,`LFC`,`EL`), **wind barbs**
on right. `pressureMb`,`heightM`,`tempC`,`dewC`,`windDirDeg`,`windSpdKt`.
`minP=200/maxP=1000`. **Resize**: `data-analysis-resize`, `size`;
**export**: `exportPng` (`canvas.toDataURL`, includes real-only note);
**dark theme** (`#050a12/#071426/#0b1220`). No synthetic. 

==================================================
## 5. Hodographs

`data-hodograph-canvas`. **0–1 km**, **0–3 km**, **0–6 km**
(`data-hodograph-km`). Real winds. `srh01`, `srh03`, `srh06`. **SRH**.
**Shear** `shear06`. **Storm motion** `stormMotion` (Bunkers right-mover from
real winds; `DATA UNAVAILABLE` if missing). `windAt` interpolation. No
synthetic. 

==================================================
## 6. Environmental parameters

`SoundingIndices`, `computeEnvironmentalIndices`. `INDEX_LABELS`. Where real
data exists: **SBCAPE** `sbcape`, **MLCAPE** `mlcape`, **MUCAPE** `mucape`,
**CIN** `cin`, **LI** `li`, **SRH** `srh01/03/06`, **STP** `stp`, **SCP**
`scp`, **DCAPE** `dcape`, **PWAT** `pwat`. `DATA UNAVAILABLE` when null. 
`MLCAPE/MUCAPE/SCP/DCAPE/PWAT` not synthesized; source-provided derived fields
not invented. `SBCAPE`/`CIN`/`LI`/`SRH`/`STP` computed only from real levels
(app `computeEnvironmentalIndices`; no placeholder). `LCL/LFC/EL/freezing/
WBZ`. `no synthetic severe-weather parameters`. 

==================================================
## 7. Point analysis

Click map location → `onSoundingPoint` → `analysisPoint`. Opens
`data-atmospheric-analysis`. `toolMode='sounding'`. `setToolMode('none')`.
**Atmospheric Analysis**: `lat/lon`, sounding, `kind`, source/valid/location,
**severe parameters** `INDEX_LABELS`, **freezing level** `freezingLevelM`
(+`WBZ`,`LCL`,`LFC`,`EL`), **profile information** `SoundingLevel`. 

==================================================
## 8. Model comparison

`lib/model-comparison.ts`. **HRRR vs RAP**, **HRRR vs GFS**,
**run-to-run** (`runToRun` same model `runA/runB`). `MODEL_COMPARISONS`.
`data-model-comparison`. Verified sources only; `runToRunAvailable`; missing
`DATA UNAVAILABLE`. No fabricated comparison. 

==================================================
## 9. Workstation integration

**Radar**, **Satellite**, **Alerts**, **Observations**, **Sounding** coexist.
`RadarMap`, `alertsOpen`, `openPanel==='Surface'`, `analysisPoint`, `tab`. 
**Panel management** preserved: `PANEL_Z`, `PANEL_CHROME`, mutual exclusion,
`Escape`, `openPanel`, `alertsOpen`, `mesoaiOpen`, `selectedAlertId`. Sounding
`z-40`, separate; `PANEL_Z.rail`. `ForecastWorkspace` inside `openPanel`.
`Models` + `Surface` + `Satellite`. No new weather system. 

==================================================
## 10. Certification review

**Strengths**: source-scoped; `Model Capability Matrix`; no fabricated
meteorology; `DATA UNAVAILABLE`; `NOT_FEASIBLE`; real soundings; Skew-T +
parcel + barbs; hodograph 0-1/3/6; SRH; model comparison; point analysis;
panel integration; run/hour/field selection. **Weaknesses**: HRRR/RAP/GFS/NAM/
HREF/NDFD map tiles largely `NEEDS_SOURCE` (not wired verified WMS); run
selection `latest` unless verified; forecast sounding `DATA UNAVAILABLE`
without `WEATHERPOWER_API_KEY`; `MLCAPE/MUCAPE/SCP/DCAPE/PWAT` not invented;
historical model comparison `DATA UNAVAILABLE`. 

**Certification**: use localhost; `test-phase4g`, `test-phase4f`, `test-*`,
`npm run test:verify`; `typecheck`; build; CDP. No synthetic severe-weather.

## Verification
`typecheck`; `test:verify` 31 PASS; `rm -rf .next && npm run build`; `next
start`; CDP `data-forecast-workspace`, `data-model-capability-matrix`,
`data-model-comparison`, `data-atmospheric-analysis`, `data-skewt-canvas`,
`data-hodograph-canvas`, `data-sounding-*`. No image input. 

## Screenshots
`docs/release-track-d-forecast-models-soundings-environmental-analysis-screenshots/`
1. `01-forecast-workspace-model-matrix.png` 2. `02-sounding.png`

## Changed
`lib/model-capability-matrix.ts`, `lib/model-comparison.ts` (new);
`lib/sounding/analysis.ts`; `components/model/ForecastWorkspace.tsx` (new);
`components/sounding/AtmosphericAnalysisPanel.tsx`; `app/page.tsx`.
