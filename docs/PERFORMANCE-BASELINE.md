# MesoVortexWX Performance Baseline — Phase 42C

**Date:** 2026-12-24  
**Repository:** https://github.com/centralarkgospelmeeting-star/MesoVortexWX  
**Branch:** main  
**Latest Commit:** 21980e9  

---

## 1. Build Performance

### 1.1 TypeScript Type Check

| Check | Result |
|---|---|
| `npx tsc --noEmit` | PASS |
| TypeScript version | 5.6.3 |
| Strict mode | Enabled |

### 1.2 Production Build

| Check | Result |
|---|---|
| `npm run build` | PASS (exit code 0) |
| Build output | `.next/standalone/` |
| Prebuild step | `node scripts/generate-service-worker.mjs` |
| Intermittent failure | `npm run build` occasionally fails with chunk errors; retry after `rm -rf .next` |

### 1.3 Test Suite (`npm run test:verify`)

| Result | Detail |
|---|---|
| Overall | PASS (except one pre-existing failure) |
| Pre-existing failure | Phase 25: `r.ppEnd === r.lcl` — height vs pressure unit mismatch (see SCIENTIFIC-VALIDATION-AUDIT.md) |
| Test count | ~80+ individual test scripts |
| Categories | Capability matrices, observations, severe weather, aviation-marine, platform, sounding, radar, Phase 18-40 tests, fake data guards, archive integrity |

---

## 2. Runtime Performance (Measured)

### 2.1 Dev Server Startup

| Metric | Value |
|---|---|
| Next.js ready | ~2.2 seconds |
| Port | 3000 |
| Process | `next-server` |

### 2.2 Level II Radar Decode (Measured on Production Build)

| Operation | Time | Thread |
|---|---|---|
| S3 key listing (KLZK, 2.84 MB scan) | 0.42 s | Main |
| Scan download (NOAA AWS S3) | 0.52 s | Main |
| Decode (worker thread) | 5.27 s | Worker |
| Pack to binary (worker) | ~1.0 s | Worker |
| Transfer to main thread | ~0 s | Zero-copy |
| Main-thread ticks during decode | 69 ticks | Main (stayed responsive) |

**Total decode:** ~6.2 seconds, but main thread remains responsive (worker offload)

### 2.3 Camera Inventory Loading

| Metric | Value |
|---|---|
| States fetched in parallel | 14 |
| Timeout per state | 25 s |
| Total camera count | ~5,922 |
| Cache TTL | 5 minutes fresh, 20 minutes stale-while-revalidate |

### 2.4 Cache TTLs by Resource

| Resource | Fresh TTL | Stale-While-Revalidate | Notes |
|---|---|---|---|
| Radar model tiles | 300 s | 900 s | `app/api/models/tile/route.ts` |
| Camera images | 30 s | 600 s | `app/api/cameras/regional/image/route.ts` |
| Camera inventory | 300 s | 300 s | `app/api/cameras/regional/route.ts` |
| HLS manifests | 10 s | 60 s | `app/api/cameras/regional/video/route.ts` |
| HLS segments | 300 s | 900 s | `app/api/cameras/regional/video/route.ts` |
| MJPEG | Not cached | N/A | Live passthrough |
| API responses | Not cached by SW | N/A | Service worker bypasses `/api/*` |

### 2.5 Service Worker

| Metric | Value |
|---|---|
| Navigation fetch timeout | 3 s (`AbortSignal.timeout`) |
| Cache naming | `mesovortexwx-shell-v5-<commit>` |
| Old cache purge | On activate (all non-current caches deleted) |
| API caching | Bypassed (never cached by SW) |

---

## 3. Performance Cost Ranking

### 3.1 Greatest to Least Cost

| Rank | Component | Cost | Primary Bottleneck |
|---|---|---|---|
| 1 | Level II GRIB2 decode | ~6.2 s per scan | 3-50 MB scan decode (worker-threaded) |
| 2 | Camera inventory loading | Up to 25 s per state | 14 parallel upstream fetches |
| 3 | Radar tile switching | Per product/site/tilt | Per-tile upstream requests (15s IEM timeout) |
| 4 | SHARPpy HRRR sounding | Per sounding | GRIB2 download + Python decode |
| 5 | MapLibre symbol density | ~5,922 cameras + stations | Symbol layout at national zoom |
| 6 | JavaScript bundle | `page.tsx` ~257KB | Large monolithic main shell |
| 7 | Satellite animation | Per frame | Per-frame tile requests |

### 3.2 Cameras Enabled vs Disabled

Camera markers are MapLibre symbol layers. At national zoom with ~5,922 cameras:

- **Symbol layout cost:** Proportional to feature count
- **Popup interaction:** Image proxy cache pressure on popup open
- **Not the primary slowdown:** Level II decode dominates (6.2 s vs symbol layout)

**Finding:** Camera markers are NOT the cause of the observed slowdown. The primary cause is Level II GRIB2 decode (~6 s) and secondarily camera inventory loading.

---

## 4. MapLibre Performance

### 4.1 Source / Layer Registration

- MapLibre GL 6.16.0 for radar tiles, satellite tiles, camera markers, station plots
- Raster sources: 256 px tiles, nearest-neighbor resampling
- High-zoom cap: Zoom 13 (IEM/Level II return blank tiles above zoom 13)

### 4.2 Concerns

| Concern | Status | Recommendation |
|---|---|---|
| Repeated source creation on product switch | Possible | Audit `RadarMap.tsx` for source reuse |
| Symbol density at national zoom | ~5,922 cameras | Zoom-dependent sampling (partially implemented via `declusterStationPlots`) |
| Unbounded event listeners | Unverified | Verify cleanup on component unmount |
| Large GeoJSON payloads | Camera inventory cached | Already cached via proxy-cache |
| WebGL memory (Three.js) | 3D radar + hodograph | Dispose geometries/materials on unmount |

---

## 5. Radar Performance

### 5.1 Bottlenecks

| Bottleneck | Measured Cost | Mitigation |
|---|---|---|
| Level II scan download | 0.52 s | NOAA AWS S3 |
| Level II decode | 5.27 s | Worker thread (main thread responsive) |
| S3 key listing | 0.42 s | Per volume |
| IEM tile fetch | 15 s timeout | Falls back to Level II |

### 5.2 Cache Misses

- Service worker does NOT cache `/api/*` requests (including radar tiles)
- Model tiles: 300s fresh / 900s stale
- Radar tiles fetched fresh on each product/site/tilt change

### 5.3 Recommendations

1. Add service worker caching for radar tile endpoints (selective, not all `/api/*`)
2. Bound frame history retention in `volume-history`
3. Verify IEM→Level II fallback engages cleanly (already implemented)

---

## 6. Known Performance Defects

| ID | Severity | Description | Affected Files |
|---|---|---|---|
| PERF-01 | P1 | Level II decode ~6 s per scan | `lib/radar/level2-worker.ts` |
| PERF-02 | P1 | Camera inventory: 14 parallel fetches, 25s timeout each | `app/api/cameras/regional/route.ts` |
| PERF-03 | P1 | `page.tsx` ~257KB monolithic shell | `app/page.tsx` |
| PERF-04 | P2 | MapLibre symbol density at national zoom | `components/RadarMap.tsx` |
| PERF-05 | P2 | No SW caching for radar tile endpoints | `public/service-worker.template.js` |

---

## 7. Conclusion

Performance is acceptable for core workflows but has measurable bottlenecks:
- **Primary:** Level II decode (~6 s)
- **Secondary:** Camera inventory loading (up to 25 s cold start)
- **Tertiary:** Radar tile switching per product/site/tilt

Camera markers are not the primary slowdown. Optimizations should focus on decode offload (already worker-threaded), cache tuning, and inventory timeout reduction.
