# MesoVortexWX Repository Audit — Phase 42B

**Date:** 2026-12-24  
**Repository:** https://github.com/centralarkgospelmeeting-star/MesoVortexWX  
**Branch:** main  
**Latest Commit:** 85ba902 — "Phase 42A: Professional Sounding Workstation Completion - Radar workspace refinement"

---

## 1. Repository Inventory

### 1.1 Top-Level Structure

| Directory/File | Purpose | Status |
|---|---|---|
| `app/` | Next.js App Router — server and client components, API routes | Active |
| `components/` | React components — radar, soundings, cameras, alerts, workspaces | Active |
| `lib/` | Core logic — radar decoding, satellite, analysis, resilience, models | Active |
| `desktop/` | Electron desktop main process and preload | Active |
| `electron/` | Electron main.js, preload.js | Active |
| `electron-builder.json` | Windows (NSIS) packaging configuration | Active |
| `scripts/` | Build scripts, probe scripts, test suites | Active |
| `public/` | Static assets — images, service worker, logos | Active |
| `sharppy_service/` | Python FastAPI service for SHARPpy sounding analysis | Active |
| `docs/` | Audit reports, phase reports, verification docs | Historical |
| `package.json` | Project manifest — Next.js 14, Electron 35, TypeScript 5.6 | Active |
| `next.config.mjs` | Next.js config — standalone output, build ID injection | Active |
| `tsconfig.json` | TypeScript configuration | Active |
| `tailwind.config.ts` | Tailwind CSS configuration | Active |
| `postcss.config.js` | PostCSS configuration | Active |

---

### 1.2 Frontend (`app/`, `components/`, `lib/`)

#### app/

| File | Purpose | Status |
|---|---|---|
| `page.tsx` | Main application shell — state management, pane orchestration, API orchestration | Active, ~4000 lines |
| `layout.tsx` | Root layout — service worker registration, theme provider | Active |
| `error.tsx` | Error boundary | Active |
| `about/page.tsx` | About page — service health display | Active |
| `about/FeedHealthDisplay.tsx` | Feed health display component | Active |
| `api/` | API route handlers (see below) | Active |

#### app/api/ — REST API Routes

| Route | Purpose | Status | Source |
|---|---|---|---|
| `/api/sounding/hrrr` | HRRR pinpoint model sounding proxy → SHARPpy Python service | Active | `app/api/sounding/hrrr/route.ts` |
| `/api/sounding/nearest` | Nearest observed RAOB sounding via IEM | Active | `app/api/sounding/nearest/route.ts` |
| `/api/sounding/forecast` | Model forecast profile (Open-Meteo) | Active | `app/api/sounding/forecast/route.ts` |
| `/api/sounding/raob` | RAOB observation endpoint | Active | `app/api/sounding/raob/route.ts` |
| `/api/sounding/spc` | SPC sounding archive | Active | `app/api/sounding/spc/route.ts` |
| `/api/sounding/route.ts` | Aggregate sounding dispatcher | Active |
| `/api/radar/level2-tile` | NEXRAD Level II radar tile (ref, vel, cc, zdr, kdp, sw, phi, sr_ref, sr_vel, gate) | Active | `app/api/radar/level2-tile/route.ts` |
| `/api/radar/level2/` | Level II data probe/availability | Active | `app/api/radar/level2/` |
| `/api/radar/mrms-tile` | MRMS national grid tiles (mesh, azshear, vil, tops, qpe, rate) | Active | `app/api/radar/mrms-tile/route.ts` |
| `/api/radar/ncep-wms` | NCEP NCEP WMS (hhc, etc.) | Active | `app/api/radar/ncep-wms/route.ts` |
| `/api/radar/storm-analysis` | Storm analysis — rotation detection, dual-pol stats | Active | `app/api/radar/storm-analysis/route.ts` |
| `/api/radar/availability` | Radar availability probe — honest error reporting | Active | `app/api/radar/availability/route.ts` |
| `/api/radar/vertical-profile` | Vertical profile at a point — all elevation sweeps | Active | `app/api/radar/vertical-profile/route.ts` |
| `/api/satellite/history` | GOES archive inventory from NOAA S3 | Active | `app/api/satellite/history/route.ts` |
| `/api/lightning/glm` | GOES-R GLM lightning flash data | Active | `app/api/lightning/glm/route.ts` |
| `/api/cameras/regional` | Regional camera inventory (multi-state) | Active | `app/api/cameras/regional/route.ts` |
| `/api/cameras/regional/image` | Camera image proxy (host allowlist) | Active | `app/api/cameras/regional/image/route.ts` |
| `/api/cameras/regional/video` | Camera video proxy (HLS/DASH/MJPEG host allowlist) | Active | `app/api/cameras/regional/video/route.ts` |
| `/api/models` / `/api/models/tile` | Model capability matrix and tile capability | Active | `app/api/models/route.ts`, `app/api/models/tile/route.ts` |
| `/api/build-info` | Build identification + per-provider health checks | Active | `app/api/build-info/route.ts` |
| `/api/alerts` | Weather alerts (IEM/NWS) | Active | `app/api/alerts/route.ts` |
| `/api/surface/` | Surface observations (METAR, AWOS, Mesonet, buoy, PWS) | Active | `app/api/surface/` |
| `/api/marine/` | Marine alerts | Active | `app/api/marine/` |
| `/api/aviation/` | Aviation alerts, TAF, SIGMET, PIREP | Active | `app/api/aviation/` |
| `/api/tropical/` | Tropical cyclone tracks (NHC/JTWC) | Active | `app/api/tropical/` |
| `/api/placefile` | GRLevel3 placefile export | Active | `app/api/placefile/route.ts` |
| `/api/mesoai/` | MesoAI weather analysis assistant | Active | `app/api/mesoai/` |
| `/api/spotter`, `/api/spotter-network` | Spotter reports | Active | `app/api/spotter/` |
| `/api/warnings`, `/api/watches` | Warnings and watches | Active | `app/api/warnings/`, `app/api/watches/` |
| `/api/drought/usdm` | US Drought Monitor | Active | `app/api/drought/usdm/route.ts` |
| `/api/buoy` | Buoy observations | Active | `app/api/buoy/route.ts` |
| `/api/mping` | mPING reports | Active | `app/api/mping/route.ts` |
| `/api/geocode` | Keyless geocoding fallback | Active | `app/api/geocode/route.ts` |
| `/api/cop/mcd` | SPC MCD discussions | Active | `app/api/cop/mcd/route.ts` |
| `/api/cpc/outlooks` | CPC outlooks | Active | `app/api/cpc/outlooks/route.ts` |
| `/api/weather/` | Agro, hyperlocal weather | Active | `app/api/weather/` |

#### lib/ — Core Logic Libraries

| File | Purpose | Status |
|---|---|---|
| `lib/sounding/analysis.ts` | Strict sounding analysis — CAPE/CIN/LCL/LFC/EL/shear/SRH | Active |
| `lib/sounding/sharppy-types.ts` | TypeScript types for sounding data | Active |
| `lib/sounding/sharppy-types.ts` | SHARPpy types | Active |
| `lib/radar/capability-matrix.ts` | Radar product capability matrix — 20+ products catalogued | Active |
| `lib/radar/product-catalog.ts` | Product catalog — organized by domain (Radar/Composite) | Active |
| `lib/radar/level2-polar.ts` | NEXRAD Level II binary decoding | Active |
| `lib/radar/level2-product-map.ts` | Product-to-level2-mapping | Active |
| `lib/radar/level2-geometry.ts` | Beam height, gate position geometry | Active |
| `lib/radar/radar-provider.ts` | Radar provider selection | Active |
| `lib/radar/render-config.ts` | Radar render configuration | Active |
| `lib/radar/palette-transfer.ts` | Palette transfer functions | Active |
| `lib/radar/rotation-detection.ts` | Deterministic rotation detection engine | Active |
| `lib/radar/velocity-dealias.ts` | Velocity dealiasing | Active |
| `lib/radar/mrms-grib2.ts` | MRMS GRIB2 decoding | Active |
| `lib/radar/nrot.ts` | Normalized rotation | Active |
| `lib/radar/auto-radar-policy.ts` | Auto-radar site selection policy | Active |
| `lib/radar/tile-palettes.ts` | Radar color palettes | Active |
| `lib/radar/marching-cubes.ts` | Marching cubes isosurface generator | Active |
| `lib/radar/physics.ts` | Radar physics constants | Active |
| `lib/satellite.ts` | Satellite product definitions, URL generation, probe tiles | Active |
| `lib/satellite/capability-matrix.ts` | Satellite capability matrix | Active |
| `lib/satellite/satellite-history.ts` | GOES archive inventory from NOAA S3 | Active |
| `lib/radar-utils.ts` | Radar utilities (nearest site, haversine) | Active |
| `lib/alerts/` | Alerts model, categories, places, population, audio | Active |
| `lib/surface/` | Surface observations — METAR, AWOS, Mesonet, buoy, PWS | Active |
| `lib/models/` | Model registry — 20 models catalogued | Active |
| `lib/recovery/resilience.ts` | Resilience module — retry, backoff, dedup, SWR | Active |
| `lib/perf/` | Performance utilities — shared fetch, visibility | Active |
| `lib/mesoai/` | MesoAI weather assistant engine | Active |
| `lib/map-tools/geo.ts` | Geographic utilities — haversine, point-in-polygon | Active |

---

### 1.3 Electron Desktop Packaging

| File | Purpose | Status |
|---|---|---|
| `electron/main.js` | Electron main process — spawns Next.js + Python SHARPpy service | Active |
| `electron/preload.js` | Preload script — contextBridge IPC API | Active |
| `desktop/main.cjs` | Alternative Electron main process (CJS) | Active |
| `desktop/preload.cjs` | Alternative preload (CJS) | Active |
| `electron-builder.json` | Windows NSIS packaging config | Active |
| `scripts/prepare-desktop.mjs` | Prepare desktop build assets | Active |
| `scripts/prepare-python-windows.mjs` | Prepare Python embeddable package for Windows | Active |

---

### 1.4 SHARPpy Python Service

| File | Purpose | Status |
|---|---|---|
| `sharppy_service/app.py` | FastAPI service — HRRR GRIB2 decoding, sounding analysis | Active |
| `sharppy_service/hrrr_decoder.py` | HRRR GRIB2 decoder — xarray/cfgrib | Active |
| `sharppy_service/requirements.txt` | Python dependencies | Active |
| `sharppy_service/venv/` | Python virtual environment | Active |
| `sharppy_service/test_*.py` | Test scripts | Active |

---

### 1.5 Build & Test Scripts

| File | Purpose |
|---|---|
| `scripts/generate-service-worker.mjs` | Generates public/service-worker.js with build ID |
| `scripts/copy-maplibre-worker.mjs` | Copies MapLibre worker to public |
| `scripts/glm_fetch.mjs` | GLM lightning fetch script |
| `scripts/probe-*.mjs` | Various provider probe scripts |
| `scripts/test-*.mjs` | ~80 test scripts covering capabilities, rendering, products |

---

## 2. Architecture Summary

### 2.1 Frontend Architecture

MesoVortexWX is a Next.js 14 App Router application with:

- **Single-page architecture** — `app/page.tsx` is the main entry point (~4000 lines)
- **RadarMap component** — `components/RadarMap.tsx` — MapLibre GL-based radar rendering with tile layer management
- **WeatherWiseRadarCard component** — `components/WeatherWiseRadarCard.tsx` — Control panel for radar product selection, tilt, opacity, etc.
- **RadarWorkspace** — `components/RadarWorkspace.tsx` — Multi-pane workspace layout supporting quad mode and expert mode
- **AtmosphericAnalysisPanel** — `components/sounding/AtmosphericAnalysisPanel.tsx` — Skew-T/hodograph panel
- **StormXRay** — `components/radar/StormXRay.tsx` — Integrated sounding workstation (Phase 41D)

### 2.2 Data Flow Architecture

```
┌─────────────────────────────────────────────────────────────────┐
│                    MesoVortexWX Frontend (Next.js)              │
│                                                                 │
│  RadarMap (MapLibre GL) ◄──► API Routes ◄──► Upstream Providers │
│  WeatherWiseRadarCard                                              │
│                                                                 │
└─────────────────────────────────────────────────────────────────┘
                              │
                              ▼
                    ┌─────────────────┐
                    │   SHARPpy Service   │
                    │   (Python FastAPI)  │
                    │   - HRRR GRIB2 decode │
                    │   - Sounding analysis │
                    └─────────────────────┘
```

**Data Sources:**
- **IEM RAOB** — Observed soundings (mesonet.agron.iastate.edu)
- **NOAA NEXRAD Level II** — Radar volume data (noaa-hrrr-bdp-pds S3)
- **NOAA MRMS** — National mosaic products (mesh, azshear, vil, tops, qpe)
- **NOAA GOES-R GLM** — Lightning flash data
- **NOAA HRRR** — Model soundings (noaa-hrrr-bdp-pds S3)
- **IEM Radar** — Radar tile imagery (mesonet.agron.iastate.edu)
- **Open-Meteo** — Forecast model profiles
- **NASA GIBS** — GeoColor satellite imagery
- **EUMETSAT** — MSG SEVIRI WMS

### 2.3 Electron Desktop Packaging

The Windows desktop application uses Electron v35:

- **Main process** (`electron/main.js`): Spawns Next.js standalone server on port 3000 and SHARPpy Python service on port 8000
- **Renderer**: Loads `http://localhost:3000` in a BrowserWindow
- **IPC**: `get-service-status` exposes service status to renderer
- **Packaging**: NSIS installer via electron-builder, Python venv bundled as extraFiles

### 2.4 Build Pipeline

```
next build  →  .next/standalone/  →  electron-builder  →  MesoVortexWX-Setup.exe
     ↑                              ↑
generate-service-worker.mjs   prepare-desktop.mjs
(service-worker.js generation)  (Python venv staging)
```

---

## 3. Architecture Summary

The application follows a **client-server architecture** where:

1. **Frontend** (Next.js 14, React 18) runs in the browser or Electron
2. **Backend API routes** (Next.js API routes) proxy to upstream providers
3. **SHARPpy Python service** provides HRRR GRIB2 decoding and sounding analysis
4. **Electron** bundles everything for Windows desktop distribution

Key architectural principles observed:
- **Data honesty** — Missing data is shown as "DATA UNAVAILABLE", never fabricated
- **Build-time identification** — Build ID, commit, and time are inlined at build time
- **Service worker** — Build-aware cache invalidation with build ID
- **Resilience module** — Per-host backoff, stale-while-revalidate, request dedup

---

## 4. Known Documentation

The repository contains extensive documentation in `docs/`:
- Phase reports (2–42) for each development milestone
- Audit reports (radar, satellite, camera, etc.)
- Capability matrices
- Screenshot documentation

See `docs/README.md` if available, or individual phase docs for detailed context.

---
*End of Phase 42B-Audit Repository Inventory*