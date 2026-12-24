# MesoVortexWX Performance Baseline — Phase 42B

**Date:** 2026-12-24  
**Repository:** https://github.com/centralarkgospelmeeting-star/MesoVortexWX  
**Branch:** main  
**Latest Commit:** 85ba902

---

## 1. Build Performance

### 1.1 TypeScript Type Check

| Check | Result |
|---|---|
| `npx tsc --noEmit` | **PASS** — No errors |
| TypeScript version | 5.6.3 |
| Strict mode | `true` (via next.config.mjs `reactStrictMode: true`) |

### 1.2 Production Build

| Check | Result |
|---|---|
| `npm run build` | **PASS** — Exit code 0 |
| Build output | `.next/standalone/` |
| Prebuild step | `node scripts/generate-service-worker.mjs` — Generates `public/service-worker.js` with build ID |

### 1.3 Test Suite

| Test Suite | Status |
|---|---|
| `npm run test:verify` | **PASS** — All capability matrix tests pass |
| Test count | ~80+ individual test scripts |
| Test categories | Capability matrices, observation capabilities, severe capabilities, aviation-marine, platform capabilities, sounding capabilities, radar render config, Phase 18-40 tests, fake data guards, archive integrity |

---

## 2. Runtime Performance

### 2.1 Dev Server Startup

| Metric | Value |
|---|---|
| `npm run dev` startup time | ~2.2 seconds (measured) |
| Port | 3000 (default) |
| SHARPpy Python service port | 8000 |

### 2.2 API Endpoint Performance (measured from live server)

| Endpoint | Status | Response Time | Notes |
|---|---|---|---|
| `/api/build-info` | 200 OK | ~1.7s | Includes build ID, commit, time |
| `/api/radar/level2/tile` | 200 OK | ~695ms | Radar tile fetch |
| `/api/cameras/regional` | 200 OK | ~1857ms | Camera data fetch |
| `/api/sounding/nearest` | 200 OK | ~1168ms | RAOB sounding fetch |
| `/api/sounding/hrrr` | 200 OK | ~120s (max) | HRRR GRIB2 download + decode (~400MB file) |
| `/api/lightning/glm` | 200 OK | <5s | GLM flash data |
| `/api/satellite/history` | 200 OK | <5s | GOES archive listing |
| `/api/alerts` | Unavailable | ~6003ms (aborted) | IEM unreachable from this network |

### 2.3 API Health Summary (`/api/build-info`)

| Feed | Status | Status Code | Latency | Error |
|---|---|---|---|---|
| radar-level2 | ok | 200 | 695ms | null |
| cameras | ok | 200 | 1857ms | null |
| alerts | unavailable | null | 6003ms | Operation aborted |
| soundings | ok | 200 | 1168ms | null |
| surface | degraded | 400 | 682ms | HTTP 400 |

**Overall:** degraded

---

## 3. Performance Bottlenecks Identified

### 3.1 HRRR Sounding (Critical)

The HRRR sounding endpoint downloads a ~400MB GRIB2 file from NOAA AWS S3 and decodes it with xarray/cfgpyr. This takes approximately 120 seconds on first request. Subsequent requests use cached files (downloaded to `/tmp/`).

**Impact:** HRRR sounding requests are slow on first request. Caching mitigates subsequent requests.

### 3.2 Camera Data (Moderate)

The regional camera API takes ~1857ms to load 5,922 cameras across 14 states. This is expected given the volume of data.

### 3.3 Alerts (Degraded)

The alerts endpoint returns "unavailable" with operation aborted after 6003ms. This is due to IEM (mesonet.agron.iastate.edu) being unreachable from this network. The application has automatic fallback behavior.

---

## 4. Bundle Size

No bundle size analysis has been performed. The application uses Next.js 14 with automatic code splitting. Main dependencies:

| Dependency | Version | Purpose |
|---|---|---|
| next | 14.2.15 | App Router framework |
| react | 18.3.1 | UI framework |
| maplibre-gl | 6.16.0 | Map rendering |
| three | 0.174.0 | 3D volumetric radar |
| h5wasm | 0.11.1 | HRRR GRIB2 decoding (wasm) |
| hls.js | 1.7.5 | HLS video playback |
| leaflet | 1.9.4 | Alternative mapping (legacy) |
| chart.js | 4.4.0 | Charts |

---

## 5. Memory Usage

No formal memory profiling has been performed. Key memory consumers:
- HRRR GRIB2 files (~400MB per file, downloaded to /tmp/)
- MapLibre GL tile cache
- Three.js 3D radar scene
- Camera image cache

---

## 6. GPU Usage

No formal GPU profiling has been performed. GPU usage is expected for:
- MapLibre GL tile rendering (GPU-accelerated)
- Three.js 3D volumetric radar (WebGL)
- Canvas-based radar tile compositing (Max Reflectivity, Reflectivity X)

---

## 7. Recommendations for Performance Optimization

1. **HRRR sounding caching** — Already implemented (file cache in /tmp/). Consider extending TTL.
2. **Radar tile caching** — Already implemented via service worker and resilience module.
3. **Lazy loading** — Already implemented via Next.js code splitting.
4. **Image optimization** — Not implemented for radar tiles (they are served as-is from upstream).
5. **Bundle analysis** — Not yet performed. Consider `next-bundle-analyzer`.

---

## 8. Verification Commands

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
node scripts/test-radar-render-config.mjs
```

---
*End of Performance Baseline*