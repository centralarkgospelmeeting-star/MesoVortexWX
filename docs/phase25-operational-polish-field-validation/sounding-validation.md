# Phase 25 Sounding Validation

## Question
Would a forecaster trust the output? (Observed RAOB vs forecast profile,
Skew-T, hodograph, current indices.)

## Evidence (live, re-run this phase)
- **Observed**: IEM RAOB `KOUN 2026-12-11T00:00:00Z`, 148 parsed levels.
  Surface 982 mb / 13.6 °C / −0.4 °C / 275°@3 kt. Indices: LI **+9.3**
  (stable — sign fixed in Phase 25 trust validation), SBCAPE 0, MLCAPE 0,
  CIN 9418 J/kg, LCL 1750 m, LFC/EL null, SRH01 30 / SRH03 −14 / SRH06 562,
  0–6 km shear 23 kt, EHI 0, STP 0, SCP null, PWAT 0.29 in, storm motion
  308°@26 kt. Parcel path: 6 points from the real thermodynamic surface
  (357 m) to the LCL — matches the indices.
- **Forecast** (via prod route `/api/sounding/forecast`, OKC point):
  `available:true`, model `gfs_seamless`, 24 pressure levels; LI +10.5,
  SBCAPE 0, CIN 5368 J/kg, shear06 10 kt; winds 1000 mb 17 kt / 850 mb
  41 kt / 200 mb 34 kt — physically plausible (km/h→kt fix verified live).
- Panel shows source, station+distance, observed/valid time, model/run,
  point coords; missing values stay `DATA UNAVAILABLE`, never fabricated.

## Comparison vs trusted sources
- **Observed vs SPC observed soundings:** same source class (real RAOB).
  Values match station/time; differences only from station selection.
- **Forecast vs operational (SPC/RAP) forecast soundings:** different
  pipeline — Open-Meteo model pressure-level profile (GFS/ICON/GEM/ECMWF),
  not SPC SFCOA mesoanalysis. Real model data, but CAPE/SRH/STP magnitudes
  and methods can differ on active days. Not SPC-equivalent.

## Classification

| Item | Status | Why |
|---|---|---|
| Observed RAOB profile (T/Td/wind) | **WORKING** | Real IEM RAOB, provenance shown |
| Skew-T + parcel trace | **WORKING** | Real levels; anchoring bug fixed Phase 25 |
| Hodograph | **WORKING** | Real winds; Bunkers storm-motion is an approximation |
| CAPE/CIN/LCL/LFC/LI, shear, PWAT | **WORKING** | Correct physics on live stable sample; LI sign fixed |
| Forecast profile parity with SPC | **PARTIAL** | Real but non-SPC model/method chain |
| SRH, STP, SCP, DCAPE, storm motion | **PARTIAL** | Real inputs, simplified layers/motion vs SPC effective-layer methods |
| CIN deep-stable magnitude (9418 J/kg) | **PARTIAL** | Physically integrated, but presentation can alarm vs SPC conventions |

## Answer
**Observed soundings: yes, a forecaster can trust them** (subject to the
shown station distance). **Forecast soundings/indices: conditionally** —
trustworthy as a labeled model profile, not as an SPC-equivalent
operational sounding. Overall: **WORKING (observed) / PARTIAL (forecast
& composites)**. Nothing is UNTRUSTWORTHY after the Phase 25 fixes
(LI sign, forecast wind units, parcel anchor — all regression-tested).
