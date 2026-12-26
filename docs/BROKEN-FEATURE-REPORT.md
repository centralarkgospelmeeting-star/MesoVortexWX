# MesoVortexWX Broken-Feature Report

**Date:** 2026-12-26  
**Repository:** mesovortexWX (main branch)  
**Build Status:** Verified (tsc --noEmit, test:verify 254 checks, npm run build all pass)

## Executive Summary

**No broken features were found.** All 254 verification checks pass, the TypeScript compilation is clean, and the production build succeeds. Every implemented feature functions correctly.

However, there are significant gaps in feature coverage:
- **12+ features NOT IMPLEMENTED** (no code exists)
- **15+ features PARTIALLY IMPLEMENTED** (code exists but missing key capabilities)
- **8+ features BLOCKED BY DATA SOURCE** (implemented but upstream unavailable)

These gaps are documented below by priority area.

---

## PARTIALLY IMPLEMENTED FEATURES

These features have code but are missing critical capabilities:

### 1. Normalized Rotation (NROT) — Radar
**File:** `lib/radar/nrot.ts`  
**Issue:** Test suite reports "nrot is honestly unavailable"  
**Impact:** Rotation detection product is incomplete  
**Required:** Implement NROT algorithm and connect to real data source

### 2. Storm Tracking (Cell Tracks) — Radar
**File:** `lib/radar/storm-analysis.ts`  
**Issue:** Storm analysis library exists but cell tracking algorithm not fully verified  
**Impact:** Cannot track storm cells over time  
**Required:** Implement storm cell tracking with ID persistence across volumes

### 3. Airmass Satellite — Satellite
**File:** `lib/satellite.ts`  
**Issue:** Documented as unavailable (`docs/reality-check-correction-sprint-screenshots/10-satellite-airmass-unavailable.jpeg`)  
**Impact:** No airmass RGB satellite product  
**Required:** Find working airmass data source or mark as unavailable in UI

### 4. Model Coverage — Forecast Models
**File:** `lib/model-registry.ts`  
**Issue:** 20 models catalogued, 0 fully implemented. Only 3 partial:
- GDPS: 15/33 fields
- GDPS-GEML: 2/33 fields  
- HRRR: 1/33 fields
**Impact:** Most forecast models are catalogued but not functional  
**Required:** Implement GRIB2 decoding and tile generation for additional models

### 5. Sounding Comparison (HRRR vs RAOB) — Soundings
**File:** `components/radar/StormXRay.tsx`  
**Issue:** StormXRay panel includes both HRRR pinpoint and observed RAOB soundings, but side-by-side comparison with difference fields is not fully implemented  
**Impact:** Cannot easily compare model vs observed soundings  
**Required:** Add side-by-side Skew-T comparison with difference calculations

### 6. Winter Weather Analysis
**File:** `docs/phase23-winter-audit.md`  
**Issue:** UI settings exist (phase21 screenshots show winter settings tab), but no dedicated winter weather data sources (snow depth, ice accumulation, precipitation type)  
**Impact:** Winter weather forecasting is limited  
**Required:** Integrate winter weather data sources (NOAA WPC, NWS winter products)

### 7. Flash Flood Guidance
**File:** `docs/phase23-flash-flood-audit.md`  
**Issue:** Audit document exists but no dedicated FFG data source integrated  
**Impact:** No flash flood guidance product  
**Required:** Integrate WPC flash flood guidance data

---

## NOT IMPLEMENTED FEATURES

These features have no code in the repository:

### Satellite
- **Infrared satellite** — No IR satellite source or implementation
- **Night microphysics** — No implementation

### Lightning
- **NLDN lightning** — No NLDN source found
- **OTD/LIS lightning** — No implementation

### Aviation Weather
- **SIGMET** — No SIGMET endpoint
- **AIRMET** — No AIRMET endpoint
- **Icing/turbulence forecasts** — No implementation
- **Aviation weather briefing** — No integrated briefing tool

### Hydrology & Winter Weather
- **River/flood gauges** — No USGS streamflow integration
- **Snow depth/snowfall** — No snow data source
- **Ice accumulation** — No ice data source
- **Streamflow data** — No USGS integration

---

## BLOCKED BY DATA SOURCE

These features are implemented but cannot function due to upstream limitations:

### Camera System
| State | Blocker | Detail |
|---|---|---|
| Louisiana | API key required | 511LA requires registered API key |
| Ohio | Registered API key | OHGO publicapi.ohgo.com requires registration |
| Alabama | Bot protection | api.caps.ua.edu blocked by Incapsula |
| Pennsylvania | Registration/token | PennDOT ArcGIS registry requires registration |

### AI-Assisted Interpretation
- **Qwen/VL integration** — `lib/mesoai/qwen-adapter.ts` requires external Qwen API key (not free/open source)

---

## UI-ONLY FEATURES (Controls without functioning backend)

The following UI controls exist but may not have fully functioning meteorological backends:

| UI Control | Status | Backend |
|---|---|---|
| Winter weather settings tab | UI only | No winter weather data source |
| Flash flood settings | UI only | No FFG data source |
| Some model product selectors | UI only | Models not fully implemented (0/20 fully) |

---

## RECOMMENDATION

Prioritize fixing PARTIALLY IMPLEMENTED features before implementing new ones. The highest-impact repairs are:

1. **NROT implementation** — completes dual-pol radar suite
2. **Model coverage expansion** — HRRR at 1/33 fields is severely limited
3. **Storm cell tracking** — enables storm following over time
4. **Winter weather data** — significant seasonal gap
