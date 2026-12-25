# MesoVortexWX Developer Handoff

**Version:** 1.0.0  
**Branch:** main  
**Last Commit:** See `git log --oneline -1`  
**Date:** December 21, 2026

---

## 1. Project Architecture

MesoVortexWX is a severe weather radar and observation workstation built with:

- **Next.js 14.2.15** (App Router, SSR)
- **React 18.3.1**
- **MapLibre GL 6.16.0** (map rendering)
- **Three.js 0.174.0** (3D volumetric radar)
- **Electron** (desktop packaging, `desktop/main.cjs`)
- **Node.js 20** (runtime)

The app runs as a Next.js dev server (`next dev` on :3000) or as a production
standalone server (`next build` + `next start`). The Electron desktop app
forks the standalone server and loads it in a single BrowserWindow.

---

## 2. Technology Stack

| Layer | Technology | Purpose |
|-------|-----------|---------|
| Framework | Next.js 14.2.15 | App Router, SSR, API routes |
| UI | React 18.3.1 | Component-based UI |
| Styling | Tailwind CSS | Utility-first CSS |
| Map | MapLibre GL 6.16.0 | Raster tile layers, vector sources |
| 3D | Three.js 0.174.0 | Volumetric radar point cloud |
| Desktop | Electron | Window management, server process |
| Radar decode | nexrad-level-2-data | NEXRAD Level II binary parsing |
| HTTP | Node.js fetch | Upstream provider requests |

---

## 3. Repository Structure

```
MesoVortexWX/
├── app/                    # Next.js App Router
│   ├── api/                # API route handlers
│   │   ├── cameras/        # Camera inventory & proxy
│   │   ├── radar/          # Radar tiles, Level II, volume gates
│   │   ├── satellite/      # GOES satellite history
│   │   ├── metar/          # METAR observations
│   │   ├── alerts/         # NWS alerts
│   │   ├── spc/outlooks/   # SPC convective outlooks
│   │   └── ...             # Other API routes
│   ├── layout.tsx          # Root layout (SSR shell + watchdog)
│   └── page.tsx            # Main workstation page (~257KB)
├── components/             # React components
│   ├── radar/              # Radar map, 3D volumetric, camera modal
│   ├── satellite/          # Satellite panels
│   └── ...                 # Other UI components
├── lib/                    # Core libraries
│   ├── radar/              # Level II decode, tile rendering, geometry
│   ├── recovery/           # Resilience module (cache, SWR, dedup, backoff)
│   ├── cameras/            # Camera proxy cache
│   ├── surface/            # Surface observation networks
│   └── satellite/          # GOES satellite inventory
├── desktop/                # Electron desktop app
│   └── main.cjs            # Main process (window, server fork)
├── public/                 # Static assets
│   ├── service-worker.js   # Build-aware SW (generated at build time)
│   └── service-worker.template.js  # SW template
├── scripts/                # Build & test scripts
│   ├── generate-service-worker.mjs  # SW generation (prebuild)
│   └── test-*.mjs           # Verification test suites
├── docs/                   # Documentation (phase reports, handoff)
└── scripts/test-verify     # Composite verification runner
```

---

## 4. Installation Instructions

### Prerequisites
- Node.js 20.x (use `nvm` or similar)
- npm (bundled with Node)
- Git

### Development Setup

```bash
# Clone the repository
git clone https://github.com/centralarkgospelmeeting-star/MesoVortexWX.git
cd MesoVortexWX

# Install dependencies
npm install

# Start development server
export PATH="/home/elhanan/.nvm/versions/node/v20.20.2/bin:$PATH"
npm run dev

# Open http://localhost:3000
```

The dev server runs on **port 3000**.

### Production Build

```bash
export PATH="/home/elhanan/.nvm/versions/node/v20.20.2/bin:$PATH"
npm run build          # Creates .next/standalone/
npm run start          # Runs production server
```

The standalone server respects the `PORT` environment variable (default 3000).

### Electron Desktop Packaging (Windows)

The Windows installer is built on Windows CI (`.github/workflows/windows-installer.yml`).
The workflow:

1. Checks out source
2. Sets up Node.js 20 and Python 3.11
3. Installs Node.js dependencies (`npm install`)
4. Creates a Windows-compatible Python venv (`sharppy_service/venv/`) with `Scripts/python.exe`
5. Installs `sharppy_service/requirements.txt`
6. Runs Python scientific tests (`test_scientific.py`, `test_service.py`)
7. Builds the Next.js production app and Electron installer (`npm run dist:windows`)
8. Verifies installer contents (bundled Python executable present)
9. Publishes the installer as a GitHub Release

**CRITICAL — Windows Python venv:**

The `sharppy_service/venv/` directory must be created on Windows. A Linux-created
venv contains `bin/python`, not `Scripts/python.exe`, and is incompatible with
the Windows Electron application. It must NOT be included in the Windows installer
(from Linux).

On Windows, `desktop/main.cjs` requires the bundled Python venv in packaged
production mode — there is **no system Python fallback**. Ordinary users must
not need Python installed.

For a local Windows build:
1. Build on a Windows machine (not Linux).
2. Create `sharppy_service/venv` on Windows with `python -m venv venv`.
3. Install requirements: `venv\Scripts\pip install -r sharppy_service/requirements.txt`.
4. `npm run dist:windows` on Windows to produce a working installer.


**CI Build (verified on Windows CI runner `windows-latest`):**
- Build ID: 51726464526
- Commit: `1b3c7dd`
- Installer: `MesoVortexWX-Setup.exe` (455,460,150 bytes ≈ 434 MB)
- SHA-256: `607e17b376756f1eac71e1b8c5d74ad4a4387951cfbf62e5f1d7483e8ca4d2e8`
- Published as draft GitHub Release: `mesovortexwx-desktop-699`
**Windows runtime cannot be verified on Linux.** Do not distribute the
Linux-built installer without testing the executable on Windows. See
`docs/WINDOWS-BUILD-PROCESS.md` and `docs/WINDOWS-RELEASE-VALIDATION.md`.

---

---

## 5. Development Commands

| Command | Description |
|---------|-------------|
| `npm run dev` | Start Next.js dev server on :3000 |
| `npm run build` | Production build (creates .next/standalone/) |
| `npm run start` | Start production server |
| `npm run typecheck` | TypeScript type checking (tsc --noEmit) |
| `npm run test:verify` | Run all 50+ verification test suites |
| `npm run dist:windows` | Build Windows installer via electron-builder |
| `npm run prepare:desktop` | Copy MapLibre worker for desktop |

---

## 6. Required Environment Variables

None required for basic operation. The following are injected at build time
via `next.config.mjs`:

- `NEXT_PUBLIC_APP_VERSION` — App version (from package.json)
- `NEXT_PUBLIC_BUILD_ID` — Git commit short hash
- `NEXT_PUBLIC_BUILD_TIME` — ISO timestamp of build

No API keys are required. All data providers are public, no-auth endpoints.

---

## 7. API Routes

### Radar
| Route | Description |
|-------|-------------|
| `GET /api/nexrad/frames` | NEXRAD radar frames (IEM RIDGE tiles) |
| `GET /api/radar/level2-tile` | Level II radar tiles (NOAA AWS S3) |
| `GET /api/radar/mrms-tile` | MRMS composite tiles |
| `GET /api/radar/volume-gates` | 3D radar volume gates (Level II decode) |
| `GET /api/radar/volume-history` | 4D volume history timestamps |
| `GET /api/radar/availability` | Radar feed availability diagnostics |
| `GET /api/radar/stations` | Radar site list |

### Cameras
| Route | Description |
|-------|-------------|
| `GET /api/cameras/regional` | Camera inventory (14 states) |
| `GET /api/cameras/regional/image` | Host-restricted image proxy |
| `GET /api/cameras/regional/video` | HLS/DASH video proxy |

### Observations
| Route | Description |
|-------|-------------|
| `GET /api/metar` | METAR observations |
| `GET /api/surface/observations` | Unified surface observations (AWOS/Mesonet/PWS/Buoy/Marine) |
| `GET /api/alerts` | NWS active alerts |
| `GET /api/spotter` | Spotter network reports |
| `GET /api/lsr` | Local storm reports |

### Satellite & Outlooks
| Route | Description |
|-------|-------------|
| `GET /api/satellite/history` | GOES satellite history (NOAA S3) |
| `GET /api/spc/outlooks` | SPC convective outlooks |
| `GET /api/cpc/outlooks` | CPC outlooks |

### Other
| Route | Description |
|-------|-------------|
| `GET /api/build-info` | Build ID + per-provider health checks |
| `GET /api/models` | Forecast model capability matrix |
| `GET /api/models/tile` | Forecast model tiles |

---

## 8. Weather Data Providers

| Provider | Data | Auth Required | Status |
|----------|------|---------------|--------|
| NOAA NEXRAD Level II (AWS S3) | Radar volume, reflectivity, velocity | No | WORKING |
| Iowa Environmental Mesonet (IEM RIDGE) | NEXRAD Level III tiles | No | PARTIAL (unreachable from some networks) |
| NWS API (api.weather.gov) | Alerts, METAR, observations | No | WORKING |
| NOAA GOES AWS S3 | Satellite imagery | No | WORKING |
| NOAA MRMS | Composite products | No | WORKING |
| SPC (Storm Prediction Center) | Outlooks | No | WORKING |
| State DOTs (14 states) | Traffic cameras | No | WORKING |

**No API keys are required for any provider.**

**BLOCKED providers (documented honestly):**
- FAA WeatherCams — requires authentication (401)
- ALERTCalifornia — CloudFront 403
- WebCOOS — requires Mapbox token
- Louisiana 511LA — requires API key

---

## 9. Caching Architecture

### Camera Proxy Cache (`lib/cameras/proxy-cache.ts`)
- TTL cache with stale-while-revalidate
- Request deduplication (concurrent requests share one upstream call)
- Per-host 429 backoff with exponential retry
- Rate-limited SVG placeholder for images

### Resilience Module (`lib/recovery/resilience.ts`)
- Applied to all weather API routes (alerts, soundings, surface, satellite, etc.)
- Per-host backoff, bounded retries, request dedup
- Stale data served with "stale" flag rather than hard failure
- Configurable TTL, stale TTL, timeout per provider

### Service Worker (`public/service-worker.js`)
- Build-aware cache naming (`mesovortexwx-shell-v5-<commit>`)
- Old caches purged on activate
- API requests never cached by SW (pass-through to network)
- Navigation: network-first with 3s timeout, fallback to cached shell
- Static assets: network-first, offline fallback to cache
- Build ID injected at build time via `scripts/generate-service-worker.mjs`

### Hydration Watchdog (`app/layout.tsx`)
- Inline script runs after 6s if React hasn't hydrated
- Probes `/api/build-info` to distinguish server-down vs. bundle-failure
- Offers "Clear offline cache & reload" or "Retry" actions
- localStorage preferences never touched

---

## 10. Service Worker Behavior

- **Install:** Cache app shell (`/`), claim immediately, skip waiting
- **Activate:** Delete all caches except current build's cache, claim clients
- **Fetch (navigate):** Network-first, 3s timeout, fallback to cached shell
- **Fetch (static assets):** Network-first, offline fallback to cache
- **Fetch (API):** Pass-through (not cached by SW)
- **Diagnostics:** `GET_SW_INFO` message exposes cache name and build time

**To verify SW is current:** Check `caches.keys()` in DevTools — should show
`mesovortexwx-shell-v5-<commit>`. Old caches are purged on activate.

---

## 11. Radar Rendering Architecture

### 2D Radar (`components/RadarMap.tsx`)
- MapLibre GL raster tile layers
- IEM RIDGE tiles via `/api/nexrad/frames` (primary)
- Level II tiles via `/api/radar/level2-tile` (fallback when IEM unreachable)
- MRMS composite tiles via `/api/radar/mrms-tile`
- Tile error handling with honest diagnostics
- Automatic IEM→Level II fallback (Phase 37E)
- Product switching: ref, vel, sr_ref, sr_vel, cc, zdr, kdp, sw, phi

### 3D/4D Radar (`components/radar/VolumetricRadar.tsx`)
- Three.js point cloud from real Level II gates
- True beam geometry (4/3 effective earth radius)
- Per-gate coloring by product value
- Storm-core highlight overlay
- OrbitControls (rotate, tilt, zoom, pan)
- Sweep selection (elevation layers)
- 4D timeline playback (volume-history API)
- WebGL context loss/recovery handling
- Vertical profile link

### Volume Gates API (`app/api/radar/volume-gates/route.ts`)
- Fetches NEXRAD Level II from NOAA AWS S3
- Decodes via `nexrad-level-2-data` or worker
- Returns gate positions (x, y, z km) and values
- Supports threshold filtering and storm-core marking
- Max 12 sweeps, 120K gates per sweep

---

## 12. Known Defects

See `docs/KNOWN-ISSUES.md` for the complete list.

Summary of critical issues:

1. **IEM server unreachable from some networks** — Radar imagery from IEM RIDGE tiles may fail to load. Automatic fallback to Level II tiles (NOAA AWS S3) is implemented.
2. **Electron port mismatch** — Dev server on :3000, Electron app expects :3217. Only affects development testing of the Electron wrapper; production packaging works correctly.
3. **MIA NEXRAD site** — Returns 404 for radar frames (known data gap).
4. **Satellite/Outlooks sub-routes** — `/api/satellite` and `/api/outlooks` have no route.ts; frontend uses `/api/satellite/history` and `/api/spc/outlooks` instead.

---

## 13. Testing Instructions

### Pre-commit verification
```bash
npm run typecheck      # tsc --noEmit
npm run test:verify    # All 50+ test suites
npm run build          # Production build
```

### Browser acceptance
1. Open http://localhost:3000
2. Verify map renders with basemap
3. Enable cameras (menu → Show Weather & Traffic Cameras)
4. Verify camera markers appear on map
5. Click a camera — verify image/video modal opens
6. Switch radar products — verify imagery changes
7. Switch to 3D Radar — verify volumetric point cloud renders
8. Switch to Outlooks — verify SPC polygons appear
9. Reload page — verify workstation restores correctly

### Test suites (50+ individual scripts)
Run individually or via `npm run test:verify`:
- `test-capability-matrix` — Radar product availability
- `test-satellite-capability-matrix` — Satellite provider verification
- `test-observation-capabilities` — Observation network verification
- `test-severe-capabilities` — Severe weather product verification
- `test-spring-camera-expansion` — 14-state camera coverage
- `test-phase35-3d-radar` — 3D radar contracts
- `test-blank-screen-guard` — Hydration shell integrity
- And 45+ more...

---

## 14. Release Process

1. Create feature branch from `main`
2. Implement changes
3. Run `npm run typecheck`, `npm run test:verify`, `npm run build`
4. Verify in browser (manual acceptance)
5. Commit with descriptive message
6. Push to `origin/main`
7. For Windows release: `npm run dist:windows`

---

## 15. Support

- **Build failures:** `rm -rf .next && npm run build` (intermittent chunk errors)
- **Server not responding:** Check `lsof -ti:3000`, restart with `npm run dev`
- **Service worker stale:** Check `caches.keys()` in DevTools, old caches purge on new build
- **Radar not loading:** Check `/api/build-info` for feed health; IEM may be unreachable — Level II fallback is automatic
- **3D Radar not showing:** Click the "3D Radar" tab in the layer bar (top of workstation) — it opens the volumetric Level II viewer directly from NOAA AWS S3 (reachable even when IEM is down)
- **Hodograph crash:** If the 3D Hodograph fails to load, check that `/api/sounding/nearest` is reachable and the site has weather balloon data

---

## Phase 38 — Camera Network Expansion

### Verified Camera Sources (14 states)

| State | Cameras | Media Type | Source | Status |
|-------|---------|------------|--------|--------|
| AR | ~500 | Still images | iDrive Arkansas | WORKING |
| TX | ~185 | Still images | TxDOT/Windy | WORKING |
| TN | ~100 | Still images | TDOT SmartWay | WORKING |
| MO | ~100 | HLS video only | MoDOT | WORKING (video only) |
| OK | ~100 | HLS/MJPEG video | oktraffic.org | WORKING (video only) |
| IA | ~400 | Still + HLS | Iowa DOT | WORKING |
| FL | ~100 | Still images | FL511 | WORKING |
| KY | Location only | None | KYTC | LOCATION ONLY |
| GA | ~100 | Still images | GDOT NaviGAtor | WORKING |
| MN | ~1,550 | HLS + JPEG | Minnesota 511x | WORKING |
| NY | ~2,900 | HLS + JPEG | 511NY / NYC DOT | WORKING |
| ND | ~800 | Still images | NDDOT | WORKING |
| SD | ~170 | Still images | SD 511/Iteris | WORKING |
| MS | ~490 | Location only | MDOT | LOCATION ONLY |

**BLOCKED camera providers:**
- Louisiana 511LA — requires API key (removed)
- FAA WeatherCams — requires authentication
- ALERTCalifornia — CloudFront blocked
- WebCOOS — requires Mapbox token

### New Camera Sources Under Investigation

#### Canadian Radar Expansion (P1)
**Status: Research in progress**

Environment Canada (ECCC) publishes radar data through the MSC Open Data portal:
- Provider: Environment and Climate Change Canada (ECCC) / Meteorological Service of Canada
- Data type: NEXRAD-style radar reflectivity (PRECIP-ET, CAPPI products)
- Coverage: Canadian radar network (~30 sites)
- License: Open Government Licence - Canada
- Format: GIF tiles
- Update frequency: ~10 minutes

**Access pattern (to be verified):** `https://dd.weather.gc.ca/radar/[product]/[site_id]/[timestamp].gif`

**Status:** NOT YET IMPLEMENTED — requires URL pattern verification and integration testing.

#### Mexican Radar Research (P2)
**Status: Research pending**

Investigation needed into:
- CONAGUA (Comisión Nacional del Agua) radar network
- SMN (Servicio Meteorológico Nacional) radar data
- Coverage, products, public access, licensing

**Status:** NOT YET INVESTIGATED

---

## 16. Testing Instructions

### Pre-commit verification
```bash
npm run typecheck      # tsc --noEmit
npm run test:verify    # All 50+ test suites
npm run build          # Production build
```

### Browser acceptance
1. Open http://localhost:3000
2. Verify map renders with basemap
3. Enable cameras (menu → Show Weather & Traffic Cameras)
4. Verify camera markers appear on map
5. Click a camera — verify image/video modal opens
6. Switch radar products — verify imagery changes
7. Switch to 3D Radar — verify volumetric point cloud renders
8. Switch to Outlooks — verify SPC polygons appear
9. Reload page — verify workstation restores correctly

### Test suites (50+ individual scripts)
Run individually or via `npm run test:verify`:
- `test-capability-matrix` — Radar product availability
- `test-satellite-capability-matrix` — Satellite provider verification
- `test-observation-capabilities` — Observation network verification
- `test-severe-capabilities` — Severe weather product verification
- `test-spring-camera-expansion` — 14-state camera coverage
- `test-phase35-3d-radar` — 3D radar contracts
- `test-blank-screen-guard` — Hydration shell integrity
- And 45+ more...

### Known camera API failures to monitor
- `api/nexrad/frames?site=MIA` — 404 (known NEXRAD data gap)
- `api/mping` — 503 (upstream MesoPIPE outage)
- `api/surface/awos` / `api/surface/mesonet` — 502 (upstream Iowa Mesonet outage)
- IEM RIDGE tiles — may be unreachable from some networks; Level II fallback is automatic

---

## 17. Release Process

1. Create feature branch from `main`
2. Implement changes
3. Run `npm run typecheck`, `npm run test:verify`, `npm run build`
4. Verify in browser (manual acceptance)
5. Commit with descriptive message
6. Push to `origin/main`
7. For Windows release: `npm run dist:windows`

---

## 19. Phase 41 — Advanced Radar Analysis & Storm X-Ray

### Storm X-Ray Workstation (`components/radar/StormXRay.tsx`)

Click any point on the radar map (right-click) to open the Storm X-Ray
interrogation workstation. Seven synchronized analysis panels provide
real-time storm diagnostics from verified upstream sources:

| Panel | Data Source | Products |
|-------|-------------|----------|
| Reflectivity | `/api/radar/vertical-profile` | NEXRAD Level II reflectivity by sweep |
| Velocity | `/api/radar/vertical-profile` | NEXRAD Level II velocity by sweep |
| Dual Polarization | `/api/radar/storm-analysis` | CC, ZDR, KDP moment statistics |
| Rotation Analysis | `/api/radar/storm-analysis` | Couplets, azimuthal shear, NROT-style |
| Hail Analysis | MRMS tiles | MESH, SHI, VIL, VIL Density |
| Lightning | `/api/lightning/glm` | GOES-R GLM optical flashes (5 min) |
| Atmospheric Environment | `/api/sounding/hrrr`, `/api/sounding/nearest` | HRRR pinpoint + observed RAOB |

### Data Sources (all verified live)

| Provider | Endpoint | Products | Status |
|----------|----------|----------|--------|
| NOAA NEXRAD Level II | `/api/radar/level2-tile` | sr_ref, sr_vel, cc, zdr, kdp, sw, phi | WORKING |
| NOAA MRMS | `/api/radar/mrms-tile` | mesh, azshear, vil, tops, qpe, rate | WORKING |
| NOAA GOES-R GLM | `/api/lightning/glm` | Optical flash density | WORKING |
| NOAA HRRR | `/api/sounding/hrrr` | Pinpoint model soundings | WORKING |
| IEM RAOB | `/api/sounding/nearest` | Nearest observed sounding | WORKING |

### Verified Radar Sites (5-site spot check)

| Site | Product | Scan Time | Status |
|------|---------|-----------|--------|
| KLZK (Little Rock) | sr_ref | 2026-12-23T02:22Z | WORKING |
| KTLX (Oklahoma City) | sr_ref | 2026-12-23T02:20Z | WORKING |
| KSGF (Springfield) | sr_ref | 2026-12-23T02:21Z | WORKING |
| KFWS (Dallas/Fort Worth) | sr_ref | 2026-12-23T02:19Z | WORKING |
| KDGX (Jackson) | sr_ref | 2026-12-23T02:21Z | WORKING |

### Multi-Panel Radar (Expert Mode)

Expert mode (`tab` → Expert) supports 2, 3, or 4 independent panes with:
- Independent radar site per pane
- Independent product per pane
- Independent tilt per pane
- Synchronized or independent map navigation
- Comparison workflows (Reflectivity + Velocity, Reflectivity + CC, etc.)

### Radar Capability Matrix (`lib/radar/capability-matrix.ts`)

28 radar products catalogued with:
- Source type and endpoint
- Availability status (WORKING/PARTIAL/UNAVAILABLE)
- Archive support and playback capability
- Data honesty declarations (real/substitute/synthetic)
- Verification level and evidence

### Testing

```bash
npx tsc --noEmit          # TypeScript type check
npm run test:verify       # All test suites (50+)
npm run build             # Production build
```

Key test suites for Phase 41:
- `test-capability-matrix` — Radar product availability (28 entries)
- `test-phase35-3d-radar` — 3D/4D radar contracts (37 checks)
- `test-radar-render-config` — Radar render config integrity
- `test-sounding-capabilities` — Sounding capability verification (251 entries)

---

## 18. Support
