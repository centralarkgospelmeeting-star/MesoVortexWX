# MesoVortexWX Architecture Improvements — Phase 42C

**Date:** 2026-12-24  
**Repository:** https://github.com/centralarkgospelmeeting-star/MesoVortexWX  
**Branch:** main  
**Latest Commit:** 21980e9  

---

## 1. Architecture Overview

### 1.1 Current Architecture

```
┌─────────────────────────────────────────────────────────────────┐
│                    Client (Next.js 14 + React 18)               │
│  RadarMap (MapLibre GL) ◄──► API Routes ◄──► Upstream Providers │
│  WeatherWiseRadarCard                                               │
│  AtmosphericAnalysisPanel                                           │
│  StormXRay                                                          │
│  SkewTCanvas / Hodograph3D                                          │
└─────────────────────────────────────────────────────────────────┘
                              │
                              ▼
                    ┌─────────────────────────┐
                    │   SHARPpy Python Service│
                    │   - HRRR GRIB2 decode   │
                    │   - Sounding analysis   │
                    └─────────────────────────┘
                              │
                              ▼
                    ┌─────────────────────────┐
                    │   Electron Desktop      │
                    │   (Next.js + Python)    │
                    └─────────────────────────┘
```

### 1.2 Key Architectural Decisions

1. **Data Honesty First** — Missing data shown as "DATA UNAVAILABLE", never fabricated
2. **Build-time Identification** — Build ID, commit, time injected at build time
3. **Service Worker** — Build-aware cache invalidation
4. **Resilience Module** — Per-host backoff, stale-while-revalidate, request dedup
5. **Single-Page Application** — `app/page.tsx` is main entry (~257KB)

---

## 2. Identified Architectural Issues

### 2.1 Duplicate Electron Entry Points (P0)

Two Electron main processes exist:

| Entry Point | File | Module System | Port | Referenced By |
|---|---|---|---|---|
| A | `desktop/main.cjs` | CommonJS | 3217 | `package.json` `"main"` |
| B | `electron/main.js` | ESM | 3000 | `electron-builder.json` files list |

Both spawn Next.js standalone + Python service + BrowserWindow. Both implement single-instance lock, window-open denial, external navigation blocking.

**Root cause:** Parallel development tracks (`desktop/` Phase 40C and `electron/` Phase 40B) never consolidated.

**Recommended correction:** Remove `electron/main.js` and `electron/preload.js`. Keep `desktop/` as single entry point. Update `electron-builder.json` to reference `desktop/` files. Unify port (3217 or configurable via env).

**Complexity:** Medium | **Regression risk:** Medium

### 2.2 Duplicate Cache/Resilience Logic (P0)

`lib/cameras/proxy-cache.ts` (~400 lines) and `lib/recovery/resilience.ts` (~450 lines) both implement:

- In-memory Map cache with TTL
- Stale-while-revalidate
- Request deduplication (inflight Map)
- Per-host 429 exponential backoff
- Cache-before-fetch
- Pruning by size/age

~80% of core caching logic is duplicated.

**Recommended correction:** Consolidate into a single shared cache module. `proxy-cache.ts` handles binary/image/text; `resilience.ts` handles parsed JSON. Extract common cache core into `lib/cache/` shared by both.

**Complexity:** Medium | **Regression risk:** Medium

### 2.3 Monolithic `page.tsx` (P1)

`app/page.tsx` is ~257KB and handles:
- State management for all workspaces
- Pane orchestration
- API orchestration for radar, satellite, cameras, soundings, alerts, models
- Event handling for map interactions

**Recommended correction:** Extract workspace-specific state and logic into custom hooks (`useRadarState`, `useSoundingState`, `useCameraState`, etc.). Do not rewrite — extract incrementally.

**Complexity:** High | **Regression risk:** High

### 2.4 Model Registry Coverage Gap (P2)

`lib/model-registry.ts` catalogs 350+ fields across ~12 models, but only ~3 fields have verified rendering pipelines (GDPS temp/wind/pressure/etc., GDPS-GEML temp/wind, HRRR reflectivity). All other fields are NEEDS_SOURCE.

**Recommended correction:** Continue adding verified WMS/tile sources incrementally. Do not fabricate unverified fields.

**Complexity:** High | **Regression risk:** Low

### 2.5 Permissive Image Policy (P2)

`next.config.mjs` sets `images.remotePatterns: [{ protocol: 'https', hostname: '**' }]` — allows any remote image via Next.js Image component.

**Recommended correction:** Restrict to verified camera/model/satellite hosts only.

**Complexity:** Low | **Regression risk:** Low

---

## 3. Architecture Not Recommended for Change

| Area | Current State | Recommendation | Rationale |
|---|---|---|---|
| Service worker | Build-aware, API bypass | Keep | Working correctly, no need to change |
| Hydration watchdog | Inline, 6s probe | Keep | Solves real problem (stale SW shell) |
| SHARPpy service | Python FastAPI, built-in calcs | Keep | No pip-installable SHARPpy alternative |
| Camera proxy cache | TTL/SWR/dedup/429 backoff | Keep | Well-designed, working |
| Resilience module | TTL/SWR/dedup/429 backoff | Keep | Well-designed, working (but see duplicate #2) |
| Data honesty | "DATA UNAVAILABLE" | Keep | Core principle, working |

---

## 4. Recommended Improvements (Priority Order)

| Priority | ID | Improvement | Files | Complexity | Regression Risk |
|---|---|---|---|---|---|
| P0 | ARCH-01 | Consolidate Electron entry points | `desktop/main.cjs`, `electron/main.js`, `electron-builder.json`, `package.json` | Medium | Medium |
| P0 | ARCH-02 | Consolidate cache/resilience logic | `lib/cameras/proxy-cache.ts`, `lib/recovery/resilience.ts` | Medium | Medium |
| P1 | ARCH-03 | Extract `page.tsx` state into hooks | `app/page.tsx`, `components/*` | High | High |
| P2 | ARCH-04 | Restrict Next.js image hosts | `next.config.mjs` | Low | Low |
| P2 | ARCH-05 | Add SW caching for radar tiles | `public/service-worker.template.js` | Low | Low |
| P3 | ARCH-06 | Remove duplicate preload scripts | `desktop/preload.cjs`, `electron/preload.js` | Low | Low |

---

## 5. Conclusion

The current architecture is sound but has **three concrete duplication issues** (Electron entry points, preload scripts, cache/resilience logic) and **one monolithic file** (`page.tsx`). No new architectural frameworks are needed — the improvements are consolidation and extraction of existing code.
