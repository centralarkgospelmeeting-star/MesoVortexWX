# Phase 24 — Model Integration Matrix

Counted from `lib/model-registry.ts` on 2026-12-10 (20 model entries, 33 fields
each). "Ready" = `READY_NOW` field with a verified source.

| Model | Category | Fields | Ready | Needs source | Restricted | Sounding/profile support |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| GDPS-GEML | Global | 33 | 2 | 31 | 0 | none wired |
| GDPS | Global | 33 | 15 | 18 | 0 | none wired |
| HRRR | Convective | 33 | **1** | 32 | 0 | none wired (this is the convective gap) |
| RAP | Convective | 33 | **0** | 33 | 0 | none wired |
| GFS | Global | 33 | **0** | 33 | 0 | **yes** — public pressure-level profile (Phase 24) |
| RRFS | Convective | 33 | 0 | 33 | 0 | none wired |
| ECMWF IFS | Global | 33 | 0 | 0 | 33 | **yes** (profile allow-list) |
| NAM 3km | Regional | 33 | 0 | 33 | 0 | none wired |
| NAM 12km | Regional | 33 | 0 | 33 | 0 | none wired |
| HREF | Ensemble | 33 | 0 | 33 | 0 | none |
| GEFS | Ensemble | 33 | 0 | 33 | 0 | none |
| REFS | Ensemble | 33 | 0 | 33 | 0 | none |
| EPS / ECMWF ens | Ensemble | 33 | 0 | 0 | 33 | none |
| ICON | Regional | 33 | 0 | 33 | 0 | **yes** (profile allow-list) |
| GEM/RDPS-HRDPS | Regional | 33 | 0 | 33 | 0 | **yes** (GEM profile allow-list) |
| NDFD | Regional | 33 | 0 | 33 | 0 | none |
| CAMs (NCEP/NSSL) | Convective | 33 | 0 | 33 | 0 | none |
| AI models | AI | 33 | 0 | 33 | 0 | none |
| UKMET | Global | 1 | 0 | 1 | 0 | none |
| ARPEGE | Global | 1 | 0 | 1 | 0 | none |

## Reading

1. **Map-field parity is thin for the convective models.** HRRR has 1 of 33
   fields wired, RAP 0 of 33, NAM 0 of 33. The registry is honest about it
   (`NEEDS_SOURCE` with reasons), so nothing is presented as available when it
   is not — but a forecaster asking "show me HRRR 3 km reflectivity" cannot be
   served from this registry today.
2. **Profile support is new and global-only.** `gfs_seamless`, `icon_seamless`,
   `gem_global`, `ecmwf_ifs04` are wired into `/api/sounding/forecast`. No
   convective-scale profile is wired, and the panel defaults to GFS.
3. **Satellite and radar are unaffected** by this matrix; Phase 24 did not touch
   them.

## Honest classification

| Use | Class |
| --- | --- |
| Observed sounding (RAOB) for any CONUS point | **WORKING** |
| Global-model forecast profile at any point | **WORKING** (24 levels; low-level indices caveated) |
| Convective-model (HRRR/RAP/NAM) profile | **UNAVAILABLE** |
| Convective-model map fields | **UNAVAILABLE** (1/33 for HRRR, 0/33 for RAP/NAM) |
| Global-model map fields (GDPS) | **PARTIAL** (15/33) |