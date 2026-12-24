# MesoVortexWX Phase 42C Action Plan — Prioritized Fixes

**Date:** 2026-12-24  
**Repository:** https://github.com/centralarkgospelmeeting-star/MesoVortexWX  
**Branch:** main  
**Latest Commit:** 21980e9  

---

## 1. Prioritization Framework

| Priority | Definition |
|---|---|
| **P0** | Application crashes, data corruption, scientific errors, critical feature failures |
| **P1** | Significant performance problems, broken workflows, major missing functionality |
| **P2** | Interface problems, code duplication, minor performance improvements |
| **P3** | Cosmetic issues and optional refinements |

---

## 2. P0 — Critical (Do First)

### P0-1: Consolidate Duplicate Electron Entry Points

**Finding:** Two Electron main processes exist — `desktop/main.cjs` (CJS, port 3217) and `electron/main.js` (ESM, port 3000). Both spawn Next.js + Python + BrowserWindow. Duplicate preload scripts also exist.

**Affected files:**
- `desktop/main.cjs` (active, referenced by `package.json`)
- `electron/main.js` (duplicate, referenced by `electron-builder.json`)
- `desktop/preload.cjs` (active)
- `electron/preload.js` (duplicate)
- `electron-builder.json` (references `electron/` files)
- `package.json` (`"main"` field points to `desktop/main.cjs`)

**Recommended correction:**
1. Remove `electron/main.js` and `electron/preload.js`
2. Update `electron-builder.json` `files` array to reference `desktop/` instead of `electron/`
3. Unify port (use 3217 consistently, or make PORT configurable via env var)
4. Verify `desktop/main.cjs` remains the single entry point

**Complexity:** Medium  
**Regression risk:** Medium  
**Verification:** `npx tsc --noEmit`, `npm run build`, `npm run test:verify`

---

### P0-2: Fix Phase 25 Test Unit Mismatch

**Finding:** `scripts/test-phase25-trust-validation.mjs` line 81 asserts `r.ppEnd === r.lcl` but `r.lcl` is height in meters (AGL) while `r.ppEnd` is a pressure-based value. Different physical units — test is incorrect, not the implementation.

**Affected files:**
- `scripts/test-phase25-trust-validation.mjs`

**Recommended correction:** Fix the test to compare `r.lcl` against a height-based reference, or compute a pressure-based LCL and compare against `ppEnd`. Do not increase tolerances. Do not remove the assertion.

**Complexity:** Low  
**Regression risk:** Low  
**Verification:** `node scripts/test-phase25-trust-validation.mjs` passes

---

### P0-3: Consolidate Duplicate Cache/Resilience Logic

**Finding:** `lib/cameras/proxy-cache.ts` (~400 lines) and `lib/recovery/resilience.ts` (~450 lines) both implement TTL cache, stale-while-revalidate, request deduplication, per-host 429 backoff, cache-before-fetch, and pruning. ~80% duplicated.

**Affected files:**
- `lib/cameras/proxy-cache.ts`
- `lib/recovery/resilience.ts`
- All callers of both modules

**Recommended correction:** Extract common cache core into a shared module (e.g., `lib/cache/base.ts`). Have `proxy-cache.ts` and `resilience.ts` use the shared core with their respective type specializations (binary/text vs parsed JSON).

**Complexity:** Medium  
**Regression risk:** Medium  
**Verification:** `npx tsc --noEmit`, `npm run build`, `npm run test:verify`

---

## 3. P1 — Significant Performance / Workflow

### P1-1: Extract `page.tsx` State into Custom Hooks

**Finding:** `app/page.tsx` is ~257KB and handles all workspace state, pane orchestration, and API orchestration. High cognitive load, many rerender triggers.

**Affected files:** `app/page.tsx`

**Recommended correction:** Extract workspace-specific state and logic into custom hooks incrementally:
- `useRadarState()` — radar site, product, tilt, playback
- `useSoundingState()` — sounding site, levels, parameters
- `useCameraState()` — camera inventory, filtering, classification
- `useSatelliteState()` — bird, sector, product, animation

Do not rewrite — extract incrementally to preserve behavior.

**Complexity:** High  
**Regression risk:** High  
**Verification:** `npx tsc --noEmit`, `npm run build`, `npm run test:verify`, manual UI testing

---

### P1-2: Optimize Level II Radar Decode Performance

**Finding:** Level II GRIB2 decode takes ~6.2 seconds per scan (0.42s listing + 0.52s download + 5.27s decode). Already worker-threaded (main thread responsive), but decode time is still high.

**Affected files:** `lib/radar/level2-worker.ts`

**Recommended correction:**
1. Profile decode to identify hottest code paths
2. Consider caching decoded volumes by scan timestamp
3. Evaluate whether partial decode (first N sweeps) is sufficient for initial render

**Complexity:** Medium  
**Regression risk:** Low  
**Verification:** Measure decode time before/after, `npm run test:verify`

---

### P1-3: Reduce Camera Inventory Cold-Start Time

**Finding:** Camera inventory fetches 14 states in parallel with 25s timeout per state. Cold start can be slow if multiple states are slow.

**Affected files:** `app/api/cameras/regional/route.ts`

**Recommended correction:**
1. Reduce per-state timeout from 25s to 10-15s
2. Implement progressive loading (return available states immediately, add slow states as they complete)
3. Consider staggered fetching instead of all 14 at once

**Complexity:** Medium  
**Regression risk:** Low  
**Verification:** Measure inventory fetch time before/after

---

### P1-4: Add Service Worker Caching for Radar Tiles

**Finding:** Service worker bypasses all `/api/*` requests, including radar tile endpoints. Every radar tile re-fetch hits upstream.

**Affected files:** `public/service-worker.template.js`, `scripts/generate-service-worker.mjs`

**Recommended correction:** Add selective caching for radar tile endpoints (e.g., `/api/radar/tile/*`, `/api/models/tile/*`) with appropriate TTL. Do NOT cache all `/api/*` — only tile endpoints that are idempotent and cacheable.

**Complexity:** Low  
**Regression risk:** Low  
**Verification:** `npm run build`, verify SW serves cached tiles offline

---

## 4. P2 — Interface / Duplication / Minor Performance

### P2-1: Remove Duplicate Electron Preload Scripts

**Finding:** `desktop/preload.cjs` and `electron/preload.js` expose the same `mesovortex` API surface.

**Affected files:** `desktop/preload.cjs`, `electron/preload.js`

**Recommended correction:** Remove `electron/preload.js` (keep `desktop/preload.cjs` as the single preload).

**Complexity:** Low  
**Regression risk:** Low

---

### P2-2: Restrict Next.js Image Host Allowlist

**Finding:** `next.config.mjs` sets `images.remotePatterns: [{ protocol: 'https', hostname: '**' }]` — allows any remote image.

**Affected files:** `next.config.mjs`

**Recommended correction:** Restrict to verified camera, model, and satellite hosts only.

**Complexity:** Low  
**Regression risk:** Low

---

### P2-3: Add Camera-to-Weather-Observation Linkage

**Finding:** No camera provider publishes weather sensor data. Nearest METAR/mesonet station could be associated by proximity.

**Affected files:** `app/api/cameras/regional/route.ts`, `lib/surface/`

**Recommended correction:**
1. Add nearest-station lookup (haversine) to camera features
2. Classify as COLOCATED / NEARBY / NONE
3. Display observation summary in camera popup with provenance

**Complexity:** Medium  
**Regression risk:** Low

---

### P2-4: Add Automated TS↔Python Scientific Cross-Validation

**Finding:** Scientific calculations exist in both TypeScript (`lib/sounding/analysis.ts`) and Python (`sharppy_service/app.py`) but no automated test compares them.

**Affected files:** `sharppy_service/validate_hrrr.py` (manual only)

**Recommended correction:** Create automated test that runs both implementations on the same RAOB sample and compares within documented tolerances.

**Complexity:** Medium  
**Regression risk:** Low

---

## 5. P3 — Cosmetic / Optional

### P3-1: Remove Unused Logo Files

**Finding:** `public/logo.png` (2.7MB) and `public/"make a logo.png"` (2.7MB) are duplicates. `icon.ico` (432KB) also exists.

**Affected files:** `public/logo.png`, `public/"make a logo.png"`, `icon.ico`

**Recommended correction:** Remove duplicate logo files. Keep one optimized version.

**Complexity:** Low  
**Regression risk:** Low

---

### P3-2: Document 125 m/°C LCL Approximation

**Finding:** LCL uses simplified `125 × (T−Td)` approximation. More accurate formulas exist.

**Affected files:** `lib/sounding/analysis.ts`

**Recommended correction:** Add comment documenting the approximation and its limitations.

**Complexity:** Low  
**Regression risk:** Low

---

## 6. Implementation Order

| Order | Priority | ID | Task | Est. Complexity |
|---|---|---|---|---|
| 1 | P0 | P0-2 | Fix Phase 25 test unit mismatch | Low |
| 2 | P0 | P0-1 | Consolidate Electron entry points | Medium |
| 3 | P0 | P0-3 | Consolidate cache/resilience logic | Medium |
| 4 | P1 | P1-4 | Add SW caching for radar tiles | Low |
| 5 | P1 | P1-3 | Reduce camera inventory cold-start time | Medium |
| 6 | P1 | P1-2 | Optimize Level II decode | Medium |
| 7 | P1 | P1-1 | Extract `page.tsx` into hooks | High |
| 8 | P2 | P2-1 | Remove duplicate preload scripts | Low |
| 9 | P2 | P2-2 | Restrict image host allowlist | Low |
| 10 | P2 | P2-4 | Add TS↔Python cross-validation | Medium |
| 11 | P2 | P2-3 | Add camera-to-observation linkage | Medium |
| 12 | P3 | P3-1 | Remove duplicate logo files | Low |
| 13 | P3 | P3-2 | Document LCL approximation | Low |

---

## 7. Verification Checklist (Per Task)

For every change:
- [ ] `npx tsc --noEmit` passes
- [ ] `npm run build` passes (after `rm -rf .next` if chunk errors)
- [ ] `npm run test:verify` passes (except pre-existing Phase 25 failure, until P0-2 is fixed)
- [ ] No new API keys or secrets exposed
- [ ] No working features removed
- [ ] Git history preserved
- [ ] Working tree committed and pushed

---

## 8. Definition of Done

Phase 42C is complete when:
1. All P0 items are implemented, verified, and committed
2. All P1 items are implemented or have a documented deferral rationale
3. `docs/FULL-REPOSITORY-AUDIT.md` reflects final state
4. `npm run test:verify` passes (all tests, including Phase 25 after fix)
5. `npx tsc --noEmit` passes
6. `npm run build` passes
7. Changes committed and pushed to `origin/main`
8. Dev server left running on :3000

**Note:** Windows executable verification cannot be claimed without running the executable on Windows. No Windows CI environment is available.
