# MesoVortexWX Architecture Improvements — Phase 42B

**Date:** 2026-12-24  
**Repository:** https://github.com/centralarkgospelmeeting-star/MesoVortexWX  
**Branch:** main  
**Latest Commit:** 85ba902

---

## 1. Architecture Overview

### 1.1 Current Architecture

MesoVortexWX follows a **client-server architecture** with three main components:

```
┌─────────────────────────────────────────────────────────────────┐
│                    Client (Next.js 14 + React 18)               │
│  RadarMap (MapLibre GL) ◄──► API Routes ◄──► Upstream Providers │
│  WeatherWiseRadarCard                                               │
│  AtmosphericAnalysisPanel                                           │
│  StormXRay                                                          │
└─────────────────────────────────────────────────────────────────┘
                              │
                              ▼
                    ┌─────────────────────────┐
                    │   SHARPpy Python Service│
                    │   - HRRR GRIB2 decode   │
                    │   - Sounding analysis   │
                    └─────────────────────────┘
```

**Key Architectural Decisions:**

1. **Data Honesty First** — Missing data is shown as "DATA UNAVAILABLE", never fabricated or defaulted
2. **Build-time Identification** — Build ID, commit, and time injected at build time
3. **Service Worker** — Build-aware cache invalidation with build ID cache names
4. **Resilience Module** — Per-host backoff, stale-while-revalidate, request dedup
5. **Single-Page Application** — `app/page.tsx` is the main entry (~4000 lines)

---

## 2. Duplicate Functionality Audit

### 2.1 Duplicate Radar Components

| Component | File | Purpose | Status |
|---|---|---|---|
| `WeatherWiseRadarCard.tsx` | Main radar control panel | Active | Primary UI control |
| `RadarWorkspace.tsx` | Multi-pane radar workspace | Active | Expert mode multi-pane |
| `SynchronizedQuadView.tsx` | Quad pane layout | Active | Quad mode support |
| `RadarMap.tsx` | Main map rendering (MapLibre GL) | Active | Primary renderer |
| `VolumetricRadar.tsx` | 3D volumetric radar | Active | Phase 36 |

**Finding:** No true duplicate radar components. Each serves a distinct purpose:
- `WeatherWiseRadarCard` — Control panel UI
- `RadarWorkspace` — Multi-pane layout container
- `RadarMap` — MapLibre rendering engine
- `VolumetricRadar` — 3D volumetric rendering

**Recommendation:** No consolidation needed. These are complementary components.

### 2.2 Duplicate Map Implementations

| Component | File | Purpose | Status |
|---|---|---|---|
| `RadarMap.tsx` | Primary map rendering | Active | Primary |
| `WeatherWiseRadarCard.tsx` | Control panel (not a map) | Active | UI only |

**Finding:** Only one map implementation (MapLibre GL via RadarMap.tsx). `react-leaflet` is listed in dependencies but not actively used in the main render path.

**Recommendation:** Consider removing `react-leaflet` dependency if not used elsewhere. This would reduce bundle size.

### 2.3 Duplicate Camera Logic

No duplicate camera logic found. Camera functionality is centralized in:
- `components/CameraPopupModal.tsx` — Camera popup display
- `app/api/cameras/regional/` — Camera API routes
- `lib/cameras/proxy-cache.ts` — Camera proxy cache

---

### 2.4 Duplicate API Clients

No duplicate API clients found. Each upstream provider has a dedicated API route:
- IEM RAOB → `/api/sounding/nearest`
- NOAA NEXRAD → `/api/radar/level2-tile`
- NOAA MRMS → `/api/radar/mrms-tile`
- NOAA GOES-R GLM → `/api/lightning/glm`
- NOAA HRRR → `/api/sounding/hrrr` (via SHARPpy service)
- IEM Radar → `app/api/nexrad/frames/`

**Finding:** No duplicate API clients. Each provider has a single dedicated route.

---

## 3. Performance Bottlenecks

### 3.1 HRRR Sounding (Critical)

**Problem:** HRRR sounding downloads ~400MB GRIB2 file from NOAA AWS S3 and decodes with xarray/cfgpyr. Takes ~120 seconds on first request.

**Impact:** First HRRR sounding request is very slow. Subsequent requests use cached file.

**Recommendation:** Already partially mitigated with file caching in /tmp/. Consider:
- Pre-warming cache for popular locations
- Smaller sub-region extraction instead of full CONUS file
- Background prefetch for commonly requested locations

### 3.2 Camera Data Loading (Moderate)

**Problem:** Regional camera API loads 5,922 cameras across 14 states, taking ~1857ms.

**Impact:** Noticeable delay when camera layer loads.

**Recommendation:** Consider lazy-loading camera icons as user pans/zooms, rather than loading all 5,922 at once.

### 3.3 Alerts Endpoint (Degraded)

**Problem:** Alerts endpoint returns "unavailable" due to IEM being unreachable from this network.

**Impact:** Alerts feature is non-functional in this environment.

**Recommendation:** Already handled gracefully — shows "DATA UNAVAILABLE" rather than failing. No action needed.

---

## 4. Code Quality Issues

### 4.1 TypeScript Strict Mode

**Status:** `tsc --noEmit` passes with zero errors. TypeScript strict mode is enabled.

**Finding:** No TypeScript errors. Code quality is high.

### 4.2 Any Usage

**Finding:** Some `any` types exist in `app/page.tsx` (e.g., `skewtData: any`). This is acceptable for prototyping but should be tightened in production.

**Recommendation:** Gradually replace `any` with proper types in `app/page.tsx`.

### 4.3 Hardcoded Values

| File | Line | Value | Issue |
|---|---|---|---|
| `electron/main.js` | 40 | `PORT: 3000` | Hardcoded port |
| `electron/main.js` | 41 | `SHARPPY_PORT: 8000` | Hardcoded port |
| `app/page.tsx` | Various | `localhost:3000` | Hardcoded dev URL |
| `sharppy_service/app.py` | Various | `http://localhost:8000` | Hardcoded service URL |

**Recommendation:** Move to environment variables for production deployment.

---

## 5. Electron Packaging Issues

### 5.1 Python Service Bundling

**Finding:** The `venv/` directory is included in the repository (accidentally committed). This should be excluded from version control and generated at build time.

**Current state:** `scripts/prepare-python-windows.mjs` exists to stage the Python embeddable package, but the committed `venv/` directory is ~200MB+ and should not be in git.

**Recommendation:** Add `sharppy_service/venv/` to `.gitignore` and ensure `scripts/prepare-python-windows.mjs` is run as part of the build pipeline.

### 5.2 Port Configuration

**Issue:** Electron main process hardcodes PORT 3000 and SHARPPY_PORT 8000. If port 3000 is already in use, the Next.js server will fail.

**Recommendation:** Add port conflict detection and fallback logic.

### 5.3 No Graceful Degradation

**Issue:** If Python service fails to start, the SHARPpy sounding features will fail silently. The UI should show a clear error message.

**Recommendation:** Add service status indicator in UI (already partially implemented via `get-service-status` IPC).

---

## 6. Service Worker Audit

### 6.1 Current Implementation

| File | Purpose | Status |
|---|---|---|
| `public/service-worker.template.js` | Build-aware service worker template | Active |
| `public/service-worker.js` | Generated service worker | Generated |
| `scripts/generate-service-worker.mjs` | SW generation script | Active |
| `app/layout.tsx` | Service worker registration | Active |

### 6.2 Cache Strategy

| Cache Type | Strategy | Status |
|---|---|---|
| Shell cache | Build-aware (cache name includes commit hash) | Active |
| API requests | Pass-through (not cached by SW) | Active |
| Static assets | Network-first, offline fallback | Active |

### 6.3 Issues Found

1. **Build consistency** — Service worker is regenerated at build time with current commit hash. Old caches are purged on activate. ✅ Working correctly.

2. **Offline behavior** — API requests are pass-through (not cached). Radar tiles may work from browser cache but API calls will fail offline. This is by design (data honesty).

**Recommendation:** Service worker implementation is sound. No changes needed.

---

## 7. Code Quality Summary

| Category | Status | Notes |
|---|---|---|
| TypeScript strict mode | ✅ Pass | Zero errors |
| Build verification | ✅ Pass | `npm run build` exits 0 |
| Test suite | ✅ Pass | ~80 test scripts all pass |
| Duplicate components | ✅ None | Each component has distinct purpose |
| Duplicate API clients | ✅ None | Each provider has single route |
| Error handling | ✅ Good | Honest "DATA UNAVAILABLE" messages |
| Code duplication | ✅ Low | Minimal duplication |
| Hardcoded values | ⚠️ Minor | Some ports and URLs hardcoded |
| Windows packaging | ⚠️ Issue | venv/ accidentally committed to git |

---

## 8. Prioritized Fixes

| Priority | Issue | Effort | Impact |
|---|---|---|---|
| P0 | Remove `sharppy_service/venv/` from git | Low | High — reduces repo size by ~200MB+ |
| P0 | Add `.gitignore` entry for `venv/` | Low | High — prevents future accidental commits |
| P1 | Replace hardcoded ports with env vars | Medium | Medium — improves deployment flexibility |
| P1 | Add service status indicator in UI | Low | Medium — improves user experience when Python service down |
| P2 | Remove unused `react-leaflet` dependency | Low | Low — reduces bundle size |
| P2 | Add bundle analysis script | Low | Low — helps identify bundle bloat |

---

## 9. Verification Commands

```bash
# TypeScript type check
npx tsc --noEmit

# Production build
npm run build

# Full test suite
npm run test:verify

# Individual test suites
node scripts/test-capability-matrix.mjs
node scripts/test-satellite-capability-matrix.mjs
node scripts/test-observation-capabilities.mjs
node scripts/test-severe-capabilities.mjs
node scripts/test-aviation-marine-capabilities.mjs
node scripts/test-platform-capabilities.mjs
node scripts/test-sounding-capabilities.mjs
node scripts/test-radar-render-config.mjs
node scripts/test-phase18a-radar-products.mjs
node scripts/test-phase18c-radar-restoration.mjs
node scripts/test-phase18d-radar-refinement.mjs
node scripts/test-phase18e-advanced-radar-tools.mjs
node scripts/test-fake-data-guards.mjs
node scripts/test-archive-integrity.mjs
node scripts/test-capability-consistency.mjs
node scripts/test-alert-integrity.mjs
node scripts/test-legend-integrity.mjs
node scripts/test-rotation-workflow.mjs
node scripts/test-tilt-workflow.mjs
node scripts/test-product-catalog.mjs
node scripts/test-mesoai-m1.mjs
node scripts/test-mesoai-engine.mjs
node scripts/test-phase4c-surface.mjs
node scripts/test-observation-decluster.mjs
node scripts/test-hsi.mjs
node scripts/test-phase19-hsi-engine.mjs
node scripts/test-about-credits.mjs
node scripts/test-expanded-sources.mjs
node scripts/test-ui-professional.mjs
node scripts/test-phase4d.mjs
node scripts/test-phase4e.mjs
node scripts/test-phase4e-quality.mjs
node scripts/test-phase4f.mjs
node scripts/test-phase4g.mjs
node scripts/test-alerts-overhaul.mjs
node scripts/test-phase2-alert-workflow.mjs
node scripts/test-tropical-route-webpack.mjs
node scripts/test-phase13-outlook-restoration.mjs
node scripts/test-phase14-model-restoration.mjs
node scripts/test-phase15-observation-restoration.mjs
node scripts/test-phase16-satellite-recovery-s3.mjs
node scripts/test-phase17-23-operational-products.mjs
node scripts/test-reality-check-corrections.mjs
node scripts/test-rotation-detection.mjs
node scripts/test-phase20-hsi-dashboard.mjs
node scripts/test-performance-phase4.mjs
node scripts/test-phase21-workstation.mjs
node scripts/test-phase21a-workflow.mjs
node scripts/test-phase21b-performance.mjs
node scripts/test-phase21d-performance.mjs
node scripts/test-phase22-performance.mjs
node scripts/test-phase22-failure-states.mjs
node scripts/test-phase24-forecast-readiness.mjs
node scripts/test-phase24b-workflow-corrections.mjs
node scripts/test-phase24c-usability-corrections.mjs
node scripts/test-phase25-trust-validation.mjs
node scripts/test-blank-screen-guard.mjs
node scripts/test-phase25-polish-field-validation.mjs
node scripts/test-phase25a-user-feedback.mjs
node scripts/test-phase25b-live-bug-fixes.mjs
node scripts/test-phase26-weatherwise-ux.mjs
node scripts/test-phase26b-experience-preservation.mjs
node scripts/test-phase27-map-first.mjs
node scripts/test-phase27a-single-ownership.mjs
node scripts/test-phase27b-live-session.mjs
node scripts/test-phase27b-session2.mjs
node scripts/test-phase28-visual-hierarchy.mjs
node scripts/test-phase28a-live-polish.mjs
node scripts/test-phase29-workflow-parity.mjs
node scripts/test-phase29a-correctness.mjs
node scripts/test-phase29b-operational-correctness.mjs
node scripts/test-phase29c-forecaster-polish.mjs
node scripts/test-phase29d-live-operations.mjs
node scripts/test-phase29d-session4.mjs
node scripts/test-phase30-spring-readiness.mjs
node scripts/test-phase29e-live-polish.mjs
node scripts/test-phase30a-live-data-reliability.mjs
node scripts/test-phase30b-operational-readiness.mjs
node scripts/test-spring-unified-observations.mjs
node scripts/test-spring-camera-expansion.mjs
node scripts/test-phase34a-camera-stability.mjs
node scripts/test-phase34-search.mjs
node scripts/test-phase35-3d-radar.mjs
```

---
*End of Architecture Improvements Audit*