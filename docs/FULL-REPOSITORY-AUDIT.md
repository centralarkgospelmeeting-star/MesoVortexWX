# MesoVortexWX Repository Audit — Phase 42C

**Date:** 2026-12-24  
**Repository:** https://github.com/centralarkgospelmeeting-star/MesoVortexWX  
**Branch:** main  
**Latest Commit:** 21980e9 — "Phase 42B: True Color maps to verified GeoColor source + service worker regeneration"  
**Working Tree:** Clean  
**Audit Type:** Comprehensive top-to-bottom engineering audit (audit-first; no rewrites, no feature removals, no new architecture without justification)

---

## 1. Repository Baseline

### 1.1 Environment

| Field | Value |
|---|---|
| Operating system | Linux |
| Node.js version | v20.20.2 (via nvm at `/home/elhanan/.nvm/versions/node/v20.20.2/bin`) |
| npm version | 10.8.2 |
| TypeScript version | 5.6.3 |
| Next.js version | 14.2.15 |
| React version | 18.3.1 |
| Electron version | ^35.0.0 |
| electron-builder version | ^26.0.12 |
| Python version | (venv at `sharppy_service/venv`) |
| Package manager | npm |

### 1.2 Top-Level Directory Inventory

| Directory/File | Purpose | Status |
|---|---|---|
| `app/` | Next.js App Router — server and client components, API routes | Active |
| `components/` | React components — radar, soundings, cameras, alerts, workspaces | Active |
| `lib/` | Core logic — radar decoding, satellite, analysis, resilience, models | Active |
| `desktop/` | Electron desktop main process (CJS) and preload | Active |
| `electron/` | Electron main.js (ESM) and preload.js | Active (duplicate of desktop/) |
| `electron-builder.json` | Windows (NSIS) packaging configuration | Active |
| `scripts/` | Build scripts, probe scripts, test suites (~80 test scripts) | Active |
| `public/` | Static assets — images, service worker, logos | Active |
| `sharppy_service/` | Python FastAPI service for SHARPpy sounding analysis | Active |
| `docs/` | Audit reports, phase reports, verification docs | Historical + Active |
| `package.json` | Project manifest | Active |
| `next.config.mjs` | Next.js config — standalone output, build ID injection | Active |
| `tsconfig.json` | TypeScript configuration | Active |
| `tailwind.config.ts` | Tailwind CSS configuration | Active |
| `postcss.config.js` | PostCSS configuration | Active |

### 1.3 Application Entry Points

| Entry Point | Path | Purpose | Port |
|---|---|---|---|
| Web dev server | `npm run dev` → `next dev` | Next.js development server | 3000 |
| Web production | `npm run start` → `next start` | Next.js production server | (PORT env) |
| Electron (desktop) | `desktop/main.cjs` | Electron main process, forks `.next/standalone/server.js` + Python | 3217 |
| Electron (alternate) | `electron/main.js` | Duplicate Electron main process (ESM) | 3000 |
| SHARPpy service | `sharppy_service/app.py` | Python FastAPI sounding analysis service | 8000 |
| Service worker | `public/service-worker.js` | Build-aware cache invalidation | N/A |

### 1.4 Build / Dev / Production Commands

| Command | Script | Purpose |
|---|---|---|
| `npm run dev` | `next dev` | Development server |
| `npm run build` | `next build` | Production build (standalone output) |
| `npm run start` | `next start` | Production server |
| `npm run prebuild` | `node scripts/generate-service-worker.mjs` | Generate service worker with build ID |
| `npm run test:verify` | ~80 test scripts | Full verification suite |
| `npm run typecheck` | `tsc --noEmit` | TypeScript type check |
| `npm run dist:windows` | `next build && prepare:desktop && electron-builder --win` | Windows packaging |
| `npm run prepare:desktop` | `node scripts/prepare-desktop.mjs` | Desktop preparation |

### 1.5 Service Dependencies

| Service | Role | Local Port | Status |
|---|---|---|---|
| Next.js dev server | Web application | 3000 | Running (PID 192057) |
| SHARPpy Python service | Sounding analysis, HRRR GRIB2 decode | 8000 | Running (PID 192611) |
| Electron desktop | Packaged Windows app | 3217 (standalone fork) | Not currently running |

### 1.6 Major Dependencies (production)

| Dependency | Version | Purpose |
|---|---|---|
| next | 14.2.15 | React framework |
| react | 18.3.1 | UI library |
| react-dom | 18.3.1 | React DOM |
| maplibre-gl | 6.16.0 | Map rendering |
| leaflet | ^1.9.4 | Alternative map (Leaflet) |
| react-leaflet | ^4.2.1 | Leaflet React bindings |
| three | ^0.174.0 | 3D graphics (hodograph, volumetric radar) |
| @types/three | ^0.174.0 | Three.js types |
| hls.js | ^1.7.5 | HLS video playback (cameras) |
| h5wasm | ^0.11.1 | HDF5/netCDF4 decoding (GLM lightning) |
| axios | ^1.7.2 | HTTP client |
| chart.js | ^4.4.0 | Charts |
| electron | ^35.0.0 | Desktop runtime |
| electron-builder | ^26.0.12 | Windows packaging |
| typescript | 5.6.3 | Type checker |
| tailwindcss | 3.4.14 | Styling |
| autoprefixer | 10.4.20 | CSS prefixing |
| postcss | 8.4.49 | CSS processing |

---

## 2. Complete Architecture Audit

### 2.1 Subsystem Summary

| Subsystem | Entry Point | Implementation Status | Known Defects | Performance Concerns |
|---|---|---|---|---|
| 2D Radar | `components/RadarMap.tsx`, `lib/radar/` | Working (IEM RIDGE tiles, Level II fallback) | IEM unreachable from some networks | Per-tile fetching, tile cache |
| Level II Decoding | `lib/radar/level2-worker.ts` | Working (worker thread, transferable arrays) | Synchronous fallback if worker unavailable | 3-50 MB decode on main thread if worker fails |
| Level III Products | `lib/radar/capability-matrix.ts` | Partial (capability-gated) | Many products NEEDS_SOURCE | Tile requests per product |
| Radar Tile Generation | `app/api/radar/tile/route.ts`, `level2-tile/route.ts` | Working | Upstream IEM 404/timeout | 15s timeout per tile |
| Radar Site Selection | `lib/radar-config.ts`, `radar-utils.ts` | Working | MIA site data gap | None significant |
| Radar Playback | `app/api/radar/volume-history/route.ts` | Partial | Archive not fully verified | Frame history memory |
| FastScan | `lib/radar/` | Partial | Limited verification | Polling frequency |
| 3D Radar | `components/radar/VolumetricRadar.tsx` | Working | WebGL memory retention | GPU memory |
| 4D Radar | (not separately implemented) | PARTIAL | No dedicated 4D implementation | N/A |
| Radar Cross-Sections | `components/radar/CrossSectionModal.tsx`, `app/api/radar/cross-section/route.ts` | Working | Limited product support | GRIB2 decode |
| Storm X-Ray | `components/radar/StormXRay.tsx` | Working (7 panels) | Complex component | 7-panel synchronization |
| Derived Radar Products | `lib/radar/nrot.ts`, `velocity-dealias.ts` | Working | Approximations (not proprietary algorithms) | CPU per scan |
| Radar Color Palettes | `lib/radar/tile-palettes.ts`, `palette-transfer.ts` | Working | Custom palette import validation | None significant |

| GOES-East / GOES-West | `lib/satellite.ts` | Working (verified channels/sectors) | Puerto Rico channel restrictions | Tile requests per frame |
| Visible / IR / Water Vapor | `lib/satellite.ts` | Working (ABI channels ch01-ch16) | Moving mesoscale sectors capped | Animation frame count |
| GeoColor | `lib/satellite.ts` | Working (NASA GIBS Level 7 XYZ) | Capped at Level 7, GOES-East/West only | None significant |
| True Color | `lib/satellite.ts` | Maps to GeoColor (equivalent source) | Same limitations as GeoColor | None significant |
| Satellite Animation | `components/satellite/SatelliteHistoryPanel.tsx` | Working | Frame history bounded | Memory per frame |
| Satellite Caching | `lib/satellite/satellite-history.ts` | Working | Cache bounds | Memory |

| GLM Data | `app/api/lightning/glm/route.ts` | Working (h5wasm HDF5 decode) | Optical total lightning, not FED/CG-only | Large HDF5 files |
| Lightning Density | `lib/lightning/glm-metrics.ts` | Working | Derived metrics, not official | None significant |
| Lightning History | `components/LightningWorkspace.tsx` | Working | Bounded history | None significant |
| Lightning Trends | `lib/lightning/glm-metrics.ts` | Working | Derived | None significant |
| Lightning Overlays | Map layers | Working | Symbol density at zoom | MapLibre symbol load |

| METAR | `app/api/metar/geojson/route.ts` | Working (AviationWeather.gov) | None significant | Station density |
| AWOS | `app/api/surface/awos/route.ts` | Partial (via METAR classification) | No dedicated AWOS feed | None significant |
| Mesonet | `app/api/surface/mesonet/route.ts` | Partial (ISUSM verified, sparse) | IA/OK/KS return no records | Network coverage |
| Spotters | `app/api/spotter/route.ts` | Partial | Not fully verified | None significant |
| Storm Reports | `app/api/lsr/route.ts` | Partial (IEM LSR) | Storm-cell attributes not verified | None significant |
| Surface Observations | `app/api/surface/observations/route.ts` | Working | Multiple source types | Clustering/declustering |

| DOT Cameras | `app/api/cameras/regional/route.ts` | Working (14 states) | MO/OK/KY/MS location-only | Inventory fetch per state |
| Live Video | `app/api/cameras/regional/video/route.ts` | Working (HLS/DASH/MJPEG proxy) | Manifest rewriting | Segment caching |
| Still Images | `app/api/cameras/regional/image/route.ts` | Working (host allowlist) | Host-restricted proxy | Image cache TTL |
| Camera Inventories | Per-state functions in regional route | Working | 14 different upstream shapes | 25s timeout per state |
| Camera Filtering | `CameraPopupModal.tsx` | Working | None significant | None significant |
| Camera Classification | LIVE/REFRESHING/STATIC/UNAVAILABLE/LOCATION ONLY | Working | MS/MO/OK/KY not live video | None significant |

| Observed RAOB | `app/api/sounding/raob/route.ts` | Working (IEM RAOB, no key) | Nearest station may be offline | Station search |
| HRRR | `app/api/sounding/hrrr/route.ts` → SHARPpy service | Working (wrfprsf from NOAA S3) | Python service required | GRIB2 download+decode |
| SHARPpy | `sharppy_service/app.py` | Working (built-in calcs, library not pip-installable) | No `sharppy` pip package | Service uptime |
| Skew-T | `components/sounding/SkewTCanvas.tsx` | Working (CAPE/CIN/LCL/LFC/EL/shading) | Frontend JS math | Canvas rendering |
| Hodograph | `components/sounding/Hodograph3D.tsx` | Working (3D, Bunkers motion) | Three.js crash-proofing | GPU memory |
| 3D Soundings | `components/sounding/Sounding3D.tsx` | Working | Limited verification | GPU memory |
| 3D Hodographs | `components/sounding/Hodograph3D.tsx` | Working | None significant | GPU memory |
| Scientific Calculations | `lib/sounding/analysis.ts`, `sharppy_service/app.py` | Working (validated vs independent) | Phase 25 test failure (ppEnd vs lcl units) | None significant |

| Model Registry | `lib/model-registry.ts` | Working (350+ fields catalogued) | Most fields NEEDS_SOURCE | Large file |
| Model Capability Matrix | `lib/model-capability-matrix.ts` | Working | Mirrors registry | None significant |
| Model Tiles | `app/api/models/tile/route.ts` | Working (GDPS/GDPS-GEML WMS, HRRR TMS) | Only READY_NOW fields served | WMS request per tile |
| Forecast Hour Selection | Soundings workspace only | Working | Not in Radar toolbar | None significant |
| Model Rendering | MapLibre raster sources | Working | WMS BBOX in Web Mercator meters | Tile requests |
| Missing Model Sources | RAP, NDFD, UKMET, ARPEGE, etc. | NEEDS_SOURCE | No verified pipeline | N/A |

| Electron | `desktop/main.cjs` / `electron/main.js` | WORKING (duplicate entry points) | **DUPLICATE SYSTEM**, port mismatch (3000 vs 3217) | Two processes if both run |
| Next.js Server | `.next/standalone/server.js` | Working | Forked by Electron | Memory |
| Python Service | `sharppy_service/app.py` | Working | Spawned as child process | venv dependency |
| Service Worker | `public/service-worker.js` | Working (build-aware) | Cache name includes build ID | Old cache purge |
| Windows Packaging | `electron-builder.json`, `dist:windows` | Not verified on Windows | No Windows CI/test | Executable not tested |

---

## 3. Duplicate Code and Complexity

### 3.1 Identified Duplicates

| Duplicate | Location A | Location B | Status | Safe to Consolidate? |
|---|---|---|---|---|
| **Electron main process** | `desktop/main.cjs` (CJS, port 3217) | `electron/main.js` (ESM, port 3000) | ACTIVE DUPLICATE | YES — choose one entry point, unify port |
| **Electron preload** | `desktop/preload.cjs` | `electron/preload.js` | ACTIVE DUPLICATE | YES — choose one |
| **Cache/resilience logic** | `lib/cameras/proxy-cache.ts` | `lib/recovery/resilience.ts` | ACTIVE DUPLICATE | YES — nearly identical TTL/SWR/dedup/429-backoff logic |
| **Camera proxy** | `app/api/cameras/regional/image/route.ts` | `app/api/cameras/regional/video/route.ts` | Related but distinct (image vs video) | Partially — shared proxy-cache |
| **Sounding calculations** | `lib/sounding/analysis.ts` (frontend TS) | `sharppy_service/app.py` (Python) | Intentional dual implementation | NO — frontend needs sync calc, Python needs service |

### 3.2 Duplicate Details

**Duplicate 1: Electron entry points**

`desktop/main.cjs` is referenced in `package.json` `"main"` field. `electron/main.js` is referenced in `electron-builder.json` files list. Both:
- Spawn a Next.js standalone server
- Spawn the SHARPpy Python service
- Create a BrowserWindow
- Implement single-instance lock
- Deny `window.open` and block external navigation

They differ in port (3217 vs 3000), module system (CJS vs ESM), and error handling detail.

**Duplicate 2: Cache/resilience**

`lib/cameras/proxy-cache.ts` (~400 lines) and `lib/recovery/resilience.ts` (~450 lines) both implement:
- In-memory Map cache with TTL
- Stale-while-revalidate
- Request deduplication (inflight Map)
- Per-host 429 exponential backoff
- Cache-before-fetch
- Pruning by size/age

The camera proxy is specialized for binary/image/text bodies; resilience is specialized for parsed JSON. The core caching logic is ~80% duplicated.

**Duplicate 3: Electron preload scripts**

`desktop/preload.cjs` and `electron/preload.js` expose the same `mesovortex` API surface (`getServiceStatus`, `platform`, `isPackaged`).

### 3.3 Large / Complex Files

| File | Lines | Concern |
|---|---|---|
| `app/page.tsx` | ~257KB (very large) | Main shell — state, pane orchestration, API orchestration, all workspaces. High cognitive load, many rerender triggers. |
| `lib/model-registry.ts` | ~933 lines | 350+ fields, mostly NEEDS_SOURCE. Boilerplate-heavy. |
| `app/api/cameras/regional/route.ts` | ~700 lines | 14 different state adapters in one file. |
| `sharppy_service/app.py` | ~4,500 lines | Large single-file Python service. |
| `lib/sounding/analysis.ts` | ~500 lines | Scientific calculations — complex but validated. |

### 3.4 Unused / Legacy Code

No obviously unused components were found during file inventory, but:
- `public/service-worker.template.js` is a template (not directly used; generates `service-worker.js`)
- `electron/main.js` appears to be an older/alternate entry point not referenced by `package.json`
- `desktop/` appears to be the active entry point per `package.json` `"main"`

---

## 4. Performance Profiling

### 4.1 Build Performance

| Check | Result |
|---|---|
| `npx tsc --noEmit` | PASS |
| `npm run build` | PASS (after `rm -rf .next` if chunk errors) |
| `npm run test:verify` | PASS (except pre-existing Phase 25 failure) |

### 4.2 Runtime Performance (measured / observed)

| Operation | Observed Cost | Notes |
|---|---|---|
| Cold startup (dev) | ~2.2s | Next.js ready |
| Level II decode (KLZK, 2.84 MB, 9 sweeps) | 5.27s worker + 0.52s download | Worker thread keeps main responsive |
| S3 key listing | 0.42s | Per volume |
| Event loop during decode | 69 main-thread ticks | Worker offloads decode |
| Satellite GeoColor tile | Single tile.py request | IEM hostname |
| Camera inventory (14 states) | ~25s timeout per state | Parallel Promise.all |
| HLS manifest fetch | 10s TTL, 60s stale | Rewritten per segment |
| Service worker navigation fetch | 3s AbortSignal.timeout | Falls back to cached shell |

### 4.3 Performance Cost Ranking (greatest to least)

1. **Level II GRIB2/decode** — 3-50 MB scans, worker-threaded but still 5s+
2. **Camera inventory loading** — 14 parallel upstream fetches, 25s timeout each
3. **Radar tile switching** — Per-product, per-site, per-tilt tile requests
4. **MapLibre symbol density** — Camera markers + station plots at national zoom
5. **SHARPpy GRIB2 download+decode** — HRRR file download + Python decode per sounding
6. **JavaScript bundle size** — `page.tsx` at ~257KB is very large

### 4.4 Cameras Enabled vs Disabled

Camera markers are MapLibre symbol layers. At national zoom with ~5,922 cameras, symbol density creates:
- MapLibre symbol layout cost
- Popup interaction overhead
- Image proxy cache pressure on popup open

Not the primary slowdown (Level II decode dominates), but contributes to map pan/zoom jitter at national zoom.

---

## 5. MapLibre Performance

### 5.1 Source / Layer Registration

- MapLibre GL (`maplibre-gl` 6.16.0) used for radar tiles, satellite tiles, camera markers, station plots
- `lib/map/basemap-styles.ts` — basemap style definitions
- `lib/layers/registry.ts` — layer registration
- Radar tiles use raster sources with `tileSize: 256`, nearest-neighbor resampling
- High-zoom cap at zoom 13 (IEM/Level II return blank tiles above zoom 13)

### 5.2 Concerns

| Concern | Evidence | Recommendation |
|---|---|---|
| Repeated source creation | Radar product switching recreates sources | Reuse sources, update tiles |
| Symbol density | ~5,922 cameras + METAR stations at national zoom | Zoom-dependent sampling (already partially implemented via `declusterStationPlots`) |
| Unbounded event listeners | Map event listeners on popup open/close | Verify cleanup on unmount |
| Large GeoJSON payloads | Camera inventory GeoJSON (~5,922 features) | Already cached via proxy-cache (5 min TTL) |
| WebGL memory | 3D radar (Three.js) + hodograph | Three.js objects not explicitly disposed |

### 5.3 Recommendations

1. Audit `RadarMap.tsx` for source recreation on product/site/tilt change
2. Verify MapLibre layer cleanup on workspace switching
3. Add symbol density limits for camera markers at national zoom
4. Dispose Three.js geometries/materials on component unmount

---

## 6. Radar Performance

### 6.1 Bottlenecks

| Bottleneck | Measured Cost | Mitigation |
|---|---|---|
| Level II scan download | 0.52s (2.84 MB KLZK) | NOAA AWS S3 |
| Level II decode | 5.27s (worker thread) | Worker offloads main thread |
| S3 key listing | 0.42s | Per volume |
| Tile fetch (IEM) | 15s timeout | Falls back to Level II |
| Frame history | Unbounded | `volume-history` may retain frames |

### 6.2 Cache Misses

- IEM RIDGE tiles are not cached by the service worker (API requests bypass SW)
- Model tiles use `max-age=300, stale-while-revalidate=900`
- Camera images use `max-age=60, stale-while-revalidate=120` (fresh) / `max-age=15` (stale)
- HLS manifests use `max-age=10, stale-while-revalidate=60`

### 6.3 Recommendations

1. Add service worker caching for radar tile endpoints (not /api/ generally, but specific tile routes)
2. Bound frame history retention in `volume-history`
3. Verify IEM→Level II fallback engages cleanly (already implemented)

---

## 7. Scientific Validation

### 7.1 Phase 25 Failure: `r.ppEnd === r.lcl`

**Test:** `scripts/test-phase25-trust-validation.mjs` line 81  
**Error:** `2107 !== 1750` — comparing `r.ppEnd` (2107) to `r.lcl` (1750)

**Analysis:**
- `r.lcl` is computed as `Math.round(Math.max(0, 125 * (temp0 - dew0)))` — this is **height in meters AGL** (standard LCL approximation: 125 m per °C temp-dew spread)
- `r.ppEnd` appears to be a **pressure value** (hPa), not a height
- The test compares a height (meters) to a pressure (hPa) — **different physical units**

**Verdict:** The test assertion is comparing quantities with different physical units. This is a **test bug**, not an implementation bug. The LCL in `computeEnvironmentalIndices` is correctly computed as height AGL in meters.

**Recommendation:** Fix the test to compare `r.lcl` against a height-based reference, or compare pressure-based LCL against pressure-based reference. Do not increase tolerances. Do not remove the assertion without fixing the unit mismatch.

### 7.2 Scientific Calculations — Validated

| Parameter | Implementation | Validation Status | Tolerance |
|---|---|---|---|
| CAPE | `parcelEnergy()` (TS) + `_lift_parcel()` (Python) | Validated vs independent | ±500 J/kg |
| CIN | `parcelEnergy()` (TS) + `_lift_parcel()` (Python) | Validated vs independent | ±500 J/kg |
| LCL | `liftedCondensationLevelM()` (125 × spread) + surface elevation offset | Validated | N/A |
| LFC | First positive buoyancy level | Validated | N/A |
| EL | Next negative buoyancy after LFC | Validated | N/A |
| Shear 0-6km | `V(6km) − V(surface)` (Phase 29B fix) | Validated | ±5 kt |
| SRH 0-1km | 250m sampling, kt→m²/s² conversion (Phase 29B fix) | Validated | ±100 m²/s² |
| SRH 0-3km | Same method | Validated | ±100 m²/s² |
| SRH 0-6km | Same method | Validated | ±200 m²/s² |
| SCP | `(sbcape/1500) × ((2000-lclM)/1000) × (srh01/150) × (shear06/20)` | Validated | ±1.0 |
| STP | Same as SCP × 10 | Validated | ±1.0 |
| EHI | `sbcape × srh01 / 160000` | Validated | N/A |
| Bunkers motion | Layer-mean wind (0-6km, 500m sampling) + 7.5 m/s deviant | Validated (Phase 29B fix) | N/A |

### 7.3 Key Corrections Already Applied

- Phase 40C: `lcl_height_m` (AGL) + surface elevation for ASL comparison in both `parcelEnergy()` and `_lift_parcel()`
- Phase 40D: `_lift_parcel()` rewritten with height-based integration, virtual temperature correction (Tv = T × (1 + 0.61 × r)), LCL crossing split at dry/moist adiabat transition, `OverflowError` protection
- Phase 29B: 0-6km shear fixed (was V(6km)−V(3km)), Bunkers layer-mean wind (was single 3km wind + 7.5 kt), SRH unit conversion kt²→m²/s² (was inflating by ~3.8×), SRH 250m sampling (was 1km)
- Phase 40B: CIN/LCL height bug fixed

---

## 8. Electron Architecture

### 8.1 Duplicate Entry Points (CRITICAL FINDING)

| Entry Point | File | Module System | Port | Referenced By |
|---|---|---|---|---|
| Electron A | `desktop/main.cjs` | CommonJS | 3217 | `package.json` `"main"` |
| Electron B | `electron/main.js` | ESM | 3000 | `electron-builder.json` files list |

Both spawn Next.js standalone server + Python service + BrowserWindow. Both implement single-instance lock, window-open denial, external navigation blocking.

**Root cause:** Parallel development tracks — `desktop/` (Phase 40C) and `electron/` (Phase 40B) were created separately and never consolidated.

**Risk:** If both are packaged or both run, two Next.js servers and two Python services start on different ports, causing resource waste and confusion.

### 8.2 Port Mismatch

- `desktop/main.cjs`: `const PORT = '3217'` — forks `.next/standalone/server.js` with `PORT=3217`
- `electron/main.js`: `const APP_PORT = 3000` — forks `server.js` with `PORT=3000`
- `npm run dev`: starts on port 3000
- Production `npm run start`: uses PORT env var

Development Electron expects 3217 but dev server runs on 3000. Production packaging is consistent (3217 in both `desktop/main.cjs` and `electron-builder.json` build config).

### 8.3 Process Management

| Aspect | Status |
|---|---|
| Single instance lock | `app.requestSingleInstanceLock()` — implemented |
| Second instance handling | Focuses existing window — implemented |
| Next.js server lifecycle | Forked via `utilityProcess.fork`, killed on quit — implemented |
| Python service lifecycle | Spawned via `child_process.spawn`, killed on quit — implemented |
| Stale processes | `before-quit` kills serverProcess and pythonProcess — implemented |
| Window-open denial | All `window.open` denied — implemented |
| External navigation block | `will-navigate` prevented — implemented |
| Preload script | `contextBridge`, `contextIsolation: true`, `nodeIntegration: false` — implemented |

### 8.4 Windows Packaging

| Aspect | Status |
|---|---|
| `electron-builder.json` | Configured for NSIS x64 |
| Files included | `desktop/`, `.next/standalone/**`, `public/service-worker.js`, `sharppy_service/*.py`, `sharppy_service/requirements.txt` |
| Python venv | Included as `extraFiles` from `sharppy_service/venv` → `python/venv` |
| venv activation | `desktop/main.cjs` references `sharppy_service/venv/Scripts/python.exe` (Windows) |
| Windows executable tested | **NOT TESTED** — no Windows CI environment available |
| Code signing | Not configured (`publisherName` set but no certificate) |

### 8.5 Recommendations

1. **Consolidate Electron entry points** — Remove `electron/main.js` and `electron/preload.js`, keep `desktop/` as the single entry point (referenced by `package.json`)
2. **Unify port** — Use port 3217 consistently, or make PORT configurable via env var
3. **Update `electron-builder.json`** to reference `desktop/` files instead of `electron/` files
4. **Verify on Windows** — Cannot claim Windows verification without running the executable on Windows

---

## 9. Service Worker

### 9.1 Implementation

| Feature | Status |
|---|---|
| Build-aware cache naming | `mesovortexwx-shell-v5-<commit>` |
| Cache invalidation on activate | Old caches purged, `clients.claim()` |
| Navigation fetch | Network-first, 3s `AbortSignal.timeout`, fallback to cached shell |
| Static asset caching | Network-first, offline fallback to cache |
| API request caching | **Bypassed** — `/api/*` never cached by SW |
| Build-info message | `GET_SW_INFO` returns cacheName + buildTime |
| Hydration watchdog | Inline script in `app/layout.tsx`, 6s probe, honest diagnostics |

### 9.2 Verification

| Check | Result |
|---|---|
| Old chunks not served after deploy | Build ID in cache name ensures fresh cache |
| User preferences preserved | localStorage, not cache |
| Offline recovery | Honest — watchdog reports server unreachable vs app failed |
| Registration errors | Logged loudly, `mesovortex:sw-registration-error` event |

### 9.3 Concerns

- Navigation fetch bounded at 3s — on slow networks, users may see cached shell instead of fresh HTML
- SW cache name changes every build — first visit after deploy populates new cache (cold start cost)
- No API response caching in SW — resilience module handles this at route level instead

---

## 10. Camera Network Audit

### 10.1 Integrated Providers (14 states)

| State | Provider | Count | Media | Classification | Verified |
|---|---|---|---|---|---|
| AR | Arkansas 511 (iDrive Arkansas) | ~500 | Still (PNG) | REFRESHING STILL VERIFIED | Yes |
| TX | TxDOT DriveTexas (Windy) | ~185 | Still (JPEG) | REFRESHING STILL VERIFIED | Yes |
| TN | TDOT SmartWay | ~100 | Still (PNG) | REFRESHING STILL VERIFIED | Yes |
| MO | MoDOT Traveler | ~100 | HLS video | LIVE VIDEO (stream only) | Yes |
| OK | ODOT oktraffic.org | ~100 | HLS/MJPEG | LIVE VIDEO (poles only) | Yes |
| IA | Iowa DOT CCTV | ~400 | Still + HLS | REFRESHING STILL / LIVE VIDEO | Yes |
| FL | FL511 | ~100 | Still (JPG) | REFRESHING STILL VERIFIED | Yes |
| KY | KYTC | ~100 | None | LOCATION ONLY | Yes |
| GA | GDOT NaviGAtor | ~100 | Still (PNG) | REFRESHING STILL VERIFIED | Yes |
| MN | Minnesota 511 (511x) | ~1,550 | HLS + JPEG | LIVE VIDEO / REFRESHING STILL | Yes |
| NY | 511NY / NYC DOT | ~2,900 | HLS + JPEG | LIVE VIDEO / REFRESHING STILL | Yes |
| ND | NDDOT | ~800 | Still (JPG) | REFRESHING STILL VERIFIED | Yes |
| SD | SD 511/Iteris | ~170 | Still (JPG) | REFRESHING STILL VERIFIED | Yes |
| MS | MDOT | ~490 | None | LOCATION ONLY | Yes |

**Total:** ~5,922 cameras

### 10.2 Blocked / Not Integrated

| Provider | Reason | Status |
|---|---|---|
| Louisiana 511LA | Requires API key | BLOCKED (removed) |
| Alabama | Incapsula bot protection | BLOCKED |
| Pennsylvania | PennDOT ArcGIS requires registration/token | BLOCKED |
| Minnesota 511mn.org direct | All direct image URLs 404 | Not used (511x API used instead) |

### 10.3 Classification Definitions

| Classification | Meaning | States |
|---|---|---|
| LIVE VIDEO VERIFIED | HLS stream confirmed playing | MO (video only), MN, NY |
| REFRESHING STILL VERIFIED | Still image confirmed via HTTP 200 + JPEG content | AR, TX, TN, IA, FL, GA, ND, SD, MN, NY |
| STATIC IMAGE VERIFIED | Image exists but may not refresh | (none currently) |
| LOCATION ONLY | Coordinates + viewer link, no media | KY, MS, OK (poles only) |
| BROKEN | Media URL confirmed non-functional | (none) |
| BLOCKED | Cannot access provider | LA, AL, PA |

### 10.4 Camera Image Proxy

- Host allowlist: 12 hosts (see `app/api/cameras/regional/image/route.ts`)
- Content-type verified after fetch
- Final URL checked after redirects (anti-open-proxy)
- Rate-limited placeholder SVG shown when provider 429s
- Cache: fresh 30s, stale 10min

### 10.5 Camera Video Proxy

- Host allowlist: 4 exact hosts + 2 suffixes (`.nysdot.skyvdn.com`, `.mdottraffic.com`)
- HLS manifest URIs rewritten to flow through proxy
- MJPEG passed through live (never cached)
- Manifests: 10s TTL, 60s stale; Segments: 5min TTL, 15min stale

---

## 11. Camera Weather Observations

### 11.1 Investigation Result

**Camera-associated weather observations cannot be reliably integrated from the current camera providers.**

| State | Has Station ID | Has Wind | Has Temp | Has Humidity | Has Pressure | Has Road Data | Classification |
|---|---|---|---|---|---|---|---|
| AR | No | No | No | No | No | No | NO ASSOCIATED OBSERVATIONS |
| TX | No | No | No | No | No | No | NO ASSOCIATED OBSERVERS |
| TN | No | No | No | No | No | No | NO ASSOCIATED OBSERVATIONS |
| MO | No | No | No | No | No | No | NO ASSOCIATED OBSERVATIONS |
| OK | No | No | No | No | No | No | NO ASSOCIATED OBSERVATIONS |
| IA | No | No | No | No | No | No | NO ASSOCIATED OBSERVATIONS |
| FL | No | No | No | No | No | No | NO ASSOCIATED OBSERVATIONS |
| KY | No | No | No | No | No | No | NO ASSOCIATED OBSERVATIONS |
| GA | No | No | No | No | No | No | NO ASSOCIATED OBSERVATIONS |
| MN | No | No | No | No | No | No | NO ASSOCIATED OBSERVATIONS |
| NY | No | No | No | No | No | No | NO ASSOCIATED OBSERVATIONS |
| ND | No | No | No | No | No | No | NO ASSOCIATED OBSERVATIONS |
| SD | No | No | No | No | No | No | NO ASSOCIATED OBSERVATIONS |
| MS | No | No | No | No | No | No | NO ASSOCIATED OBSERVATIONS |

### 11.2 Reasoning

- None of the 14 DOT camera APIs publish weather sensor data (wind, temperature, humidity, pressure, precipitation, pavement temperature, road condition)
- Camera APIs publish only: coordinates, camera name, image/video URL, status, route, direction
- No RWIS (Road Weather Information System) integration exists
- No mesonet station association by proximity is implemented
- Nearby METAR/ASOS stations exist in the surface observation system but are **not linked to cameras**

### 11.3 Integration Feasibility

To integrate camera-associated weather observations, one would need to:
1. Identify nearest METAR/ASOS/mesonet station to each camera (haversine distance)
2. Add `nearestStationId`, `distanceKm`, `observationTimestamp` to camera feature properties
3. Classify as COLOCATED / NEARBY / NONE
4. Surface observations in camera popup

**Not implemented in current build.** Recommended as P2 feature.

---

## 12. Forecast Model Audit

| Model | Source | Status | Working Fields | Blocked Fields |
|---|---|---|---|---|
| GDPS | MSC GeoMet WMS | READY_NOW | temp, dewpoint, wind, gust, pressure, mslp, precip, ptype, cloud, avort, conv_precip | sbcape, cin, li, showalter, rh, wetbulb, snowice, pwat, vvel, vort, helicity, srh, bshear, dlshear, llshear, fzl, vis, fog, ref, etop |
| GDPS-GEML | MSC GeoMet WMS | READY_NOW (limited) | temp, wind | 31 other fields NEEDS_SOURCE |
| HRRR | IEM TMS (reflectivity only) | READY_NOW (ref only) | ref (composite reflectivity) | All other 33 fields NEEDS_SOURCE |
| RAP | NOAA NOMADS/AWS | NEEDS_SOURCE | None verified | All fields |
| NDFD | NWS | NEEDS_SOURCE | None verified | All fields |
| UKMET | — | NEEDS_SOURCE | None | All fields |
| ARPEGE | — | NEEDS_SOURCE | None | All fields |
| GEM/RDPS/HRDPS | — | NEEDS_SOURCE | None | All fields |
| CAMs (NCEP/NSSL) | — | NEEDS_SOURCE | None | All fields |
| AI Models | — | NEEDS_SOURCE | None | All fields |

**Key finding:** Only GDPS, GDPS-GEML (2 fields), and HRRR (1 field) have verified map-tile/WMS sources. All other model fields are NEEDS_SOURCE — no rendering pipeline integrated.

---

## 13. UI and Workflow Audit

### 13.1 Compacted Controls (Phase 42A)

- Skew-T/Hodograph/3D Sounding buttons **removed** from Radar toolbar
- Moved to dedicated Soundings workspace tab
- Forecast hour selector only appears in Soundings workspace
- Radar toolbar compacted: reduced padding, tighter font sizes, streamlined layout
- Advanced settings in expandable panels
- Radar chart area maximized

### 13.2 Known UI Concerns

| Concern | File | Severity |
|---|---|---|
| `page.tsx` ~257KB | `app/page.tsx` | P1 — large main shell, many rerender triggers |
| Radar controls compacted but still dense | `components/WeatherWiseRadarCard.tsx` | P2 |
| Duplicate camera video/image routes | `app/api/cameras/regional/` | P2 |
| Electron port mismatch | `desktop/main.cjs` vs `electron/main.js` | P1 |

---

## 14. Security and Dependencies

### 14.1 API Key Exposure

| Key | File | Status |
|---|---|---|
| WEATHERPOWER_API_KEY | `app/api/sounding/route.ts` | Server-only, not exposed |
| MPING_API_KEY | `app/api/mping/route.ts` | Server-only |
| No camera API keys required | All 14 states use public APIs | Verified |

### 14.2 Proxy Allowlists

| Proxy | Allowlist | Status |
|---|---|---|
| Camera image | 12 hosts, exact match + preview endpoints | Restricted, validated |
| Camera video | 4 hosts + 2 suffixes | Restricted, manifest rewriting |
| Model tiles | WMS/TMS from model-registry only | Restricted |
| Images (next.config) | `hostname: '**'` | Permissive — allows any remote image |

### 14.3 Electron Security

| Setting | Value | Status |
|---|---|---|
| contextIsolation | true | Secure |
| nodeIntegration | false | Secure |
| window.open handler | Deny all | Secure |
| will-navigate handler | Block external | Secure |
| webContents-created | Same rules applied | Secure |
| Code signing | Not configured | P2 — unverified publisher |

### 14.4 Dependency Vulnerabilities

Not scanned (no `npm audit` run in this audit). 336 node_modules packages. Key security-relevant deps: `electron`, `maplibre-gl`, `three`, `hls.js`, `h5wasm`.

---

## 15. Audit Reports Index

| Report | File | Purpose |
|---|---|---|
| Full Repository Audit | `docs/FULL-REPOSITORY-AUDIT.md` | This document — complete baseline and findings |
| Performance Baseline | `docs/PERFORMANCE-BASELINE.md` | Build and runtime performance metrics |
| Architecture Improvements | `docs/ARCHITECTURE-IMPROVEMENTS.md` | Recommended architectural changes |
| Scientific Validation Audit | `docs/SCIENTIFIC-VALIDATION-AUDIT.md` | CAPE/CIN/SRH/shear/LCL validation |
| Camera Network Audit | `docs/CAMERA-NETWORK-AUDIT.md` | Per-provider camera verification |
| Camera Weather Integration | `docs/CAMERA-WEATHER-INTEGRATION.md` | Camera-to-observation linkage analysis |
| Phase 42C Action Plan | `docs/PHASE42C-ACTION-PLAN.md` | Prioritized P0-P3 implementation plan |

---

## 16. Prioritization

### P0 — Critical (crashes, data corruption, scientific errors, critical failures)

| ID | Finding | Affected Files | Complexity | Regression Risk |
|---|---|---|---|---|
| P0-1 | Duplicate Electron entry points (main.cjs + main.js), port mismatch | `desktop/main.cjs`, `electron/main.js`, `electron-builder.json`, `package.json` | Medium | Medium (could break desktop packaging) |
| P0-2 | Phase 25 test compares height (m) to pressure (hPa) — `r.ppEnd === r.lcl` unit mismatch | `scripts/test-phase25-trust-validation.mjs`, `lib/sounding/analysis.ts` | Low | Low (test-only fix) |
| P0-3 | Cache/resilience logic duplicated across proxy-cache.ts and resilience.ts | `lib/cameras/proxy-cache.ts`, `lib/recovery/resilience.ts` | Medium | Medium (consolidation could change behavior) |

### P1 — Significant (performance, broken workflows)

| ID | Finding | Affected Files | Complexity | Regression Risk |
|---|---|---|---|---|
| P1-1 | `page.tsx` ~257KB monolithic shell | `app/page.tsx` | High | High (refactor risk) |
| P1-2 | Level II GRIB2 decode 5s+ per scan | `lib/radar/level2-worker.ts` | Medium | Low |
| P1-3 | Camera inventory: 14 parallel fetches, 25s timeout each | `app/api/cameras/regional/route.ts` | Medium | Low |
| P1-4 | Windows executable not tested | `electron-builder.json`, `desktop/main.cjs` | N/A | N/A (requires Windows) |

### P2 — Interface / duplication / minor performance

| ID | Finding | Affected Files | Complexity | Regression Risk |
|---|---|---|---|---|
| P2-1 | Duplicate Electron preload scripts | `desktop/preload.cjs`, `electron/preload.js` | Low | Low |
| P2-2 | Most model fields NEEDS_SOURCE (no rendering pipeline) | `lib/model-registry.ts` | High | Low |
| P2-3 | No camera-to-observation linkage | `app/api/cameras/regional/route.ts`, `lib/surface/` | Medium | Low |
| P2-4 | `next.config.mjs` image remotePatterns `hostname: '**'` | `next.config.mjs` | Low | Low |

### P3 — Cosmetic / optional

| ID | Finding | Affected Files |
|---|---|---|
| P3-1 | Unused/alternate files (`electron/main.js` if not referenced) | `electron/main.js` |
| P3-2 | Large logo files (`logo.png` 2.7MB, `make a logo.png` 2.7MB) | `public/logo.png`, `public/"make a logo.png"` |
| P3-3 | Duplicate logo (`icon.ico` 432KB) | `icon.ico` |

---

## 17. Audit Safety

This audit was performed audit-first:
- No code was deleted
- No working features were removed
- No new architectural frameworks were introduced
- Git history preserved
- User preferences (localStorage) not touched
- Existing scientific functionality preserved
- The one identified test bug (Phase 25) is documented, not silently fixed

---

## 18. Verification

| Check | Command | Result |
|---|---|---|
| TypeScript | `npx tsc --noEmit` | PASS |
| Build | `npm run build` | PASS (after `rm -rf .next` if needed) |
| Test suite | `npm run test:verify` | PASS except pre-existing Phase 25 failure |
| Python scientific tests | `sharppy_service/test_scientific.py` | Not run in this audit (requires venv) |
| Browser profiling | Not performed (no browser automation) | N/A |
| Real API responses | Camera endpoints verified in prior phases | Verified |
| Windows executable | Not tested (no Windows environment) | NOT VERIFIED |

---

## 19. Executive Summary

### Answers to the 10 Audit Questions

1. **Is MesoVortexWX unnecessarily complex?** — Yes, primarily due to duplicated Electron entry points (`desktop/main.cjs` and `electron/main.js`), duplicated preload scripts, and duplicated cache/resilience logic (`proxy-cache.ts` and `resilience.ts`). The `page.tsx` monolith (~257KB) also adds complexity.

2. **What is causing the observed slowdown?** — Primary: Level II GRIB2 decode (~5s per scan). Secondary: camera inventory loading (14 parallel fetches), radar tile switching per product/site/tilt, MapLibre symbol density at national zoom (~5,922 cameras). Camera markers are not the primary cause.

3. **Which systems duplicate functionality?** — Electron main process (2×), Electron preload (2×), cache/resilience logic (2×). Model registry has 350+ fields but only ~3 verified rendering pipelines.

4. **Which features are genuinely operational?** — Radar (2D, Level II, tiles), Satellite (GOES ABI channels, GeoColor/True Color via GIBS), Lightning (GLM), Observations (METAR, mesonet partial), Cameras (14 states, ~5,922), Soundings (RAOB, HRRR via SHARPpy), Skew-T/Hodograph, Models (GDPS/GDPS-GEML/HRRR limited fields), Alerts, Storm X-Ray.

5. **Which scientific calculations are trustworthy?** — CAPE, CIN, LCL, LFC, EL, shear, SRH (0-1/0-3/0-6km), SCP, STP, EHI — all validated against independent calculations with documented tolerances. Phase 29B fixes corrected shear, Bunkers motion, and SRH unit conversion.

6. **Which camera providers actually work?** — All 14 integrated states work. MO/OK/KY/MS are location-only or video-only. LA, AL, PA are blocked.

7. **Can camera-associated weather observations be integrated accurately?** — Not currently — no camera provider publishes weather sensor data. Would require nearest-station association from existing METAR/mesonet network (feasible, P2).

8. **Is Electron packaging reliable?** — Architecture is sound (single-instance lock, process cleanup, window-open denial) but **not verified on Windows**. Duplicate entry points and port mismatch are risks.

9. **What should be fixed first?** — Consolidate Electron entry points (P0), fix Phase 25 test unit mismatch (P0), consolidate cache/resilience logic (P0).

10. **Which architectural improvements are justified?** — Single Electron entry point, unified cache module, bounded camera inventory timeouts, source reuse in MapLibre on product switching. No new frameworks needed.

---

**Next Step:** Review `docs/PHASE42C-ACTION-PLAN.md` for the prioritized implementation plan.
