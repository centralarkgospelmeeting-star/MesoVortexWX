# Phase 29A Radar Product Verification

Probed live at KLZK (prod server) + browser rendering checks.
Classifications per product:

| Product | Class | Evidence |
|---|---|---|
| Super-Resolution Reflectivity (sr_ref) | **WORKING** | Frames 200; tiles 200 at tilts 0.5/0.9/1.3/1.8/2.4, all distinct bytes (24.4K→9.6K by tilt) |
| Super-Resolution Velocity (sr_vel / SRV) | **WORKING** | Frames 200; tiles 200 (49K at z7 KLZK tile); custom palette now applies (Phase 29A fix) |
| Base Reflectivity (ref) | **WORKING (restored)** | Was HTTP 500 (see below); after fix frames 200 with 12-scan verified loop |
| Base Velocity (vel) | **WORKING (restored)** | Was HTTP 500; after fix frames 200, latest scan |
| Max Reflectivity (max_ref) | **WORKING (derived)** | Frames API honestly returns DATA UNAVAILABLE ("derived in the map from real REF frames"); map fetches real REF frames and composites client-side — browser: product switches, REF frames fetched, no tile error |
| Normalized Rotation (norm_vel / NROT) | **UNAVAILABLE (by design, message fixed)** | Capability matrix: no verified distinct source (prior velocity-duplicate mapping was a data lie, disabled). Frames route previously said "Unknown radar product" because `norm_vel` had no alias — alias added so it now returns the honest capability reason. UI catalog labels it "(unverified NROT)". Not mapped to velocity. |
| Tilt products (0.5–2.4°+ SR suite) | **WORKING** | Per-tilt tiles distinct at KLZK (above); unsupported tilt/product combos return honest DATA UNAVAILABLE from frames route |

## Critical bug found & fixed: legacy frames HTTP 500
`GET /api/nexrad/frames?product=ref|vel` returned **500 empty** with
server `RangeError: Maximum call stack size exceeded` in
`lib/radar/iem-scan-time.ts`. Root cause: the Phase 21B single-flight
cache wrappers recursed into the exported functions **without setting
`now`**, so every uncached call recursed forever
(`fetchIemScanList` → itself; `fetchLatestIemScan` →
`cachedLatestIemScan` → itself before the cache was populated).
SR products never touched these functions, which is why SR worked
while base REF/VEL (and everything built on REF frames, incl.
max_ref derivation) was broken at the API level.

Fix: internal implementations (`fetchIemScanListNow` /
`fetchLatestIemScanNow`) called by wrappers with an explicit `now`;
cache semantics unchanged. Verified: ref frames 200 with 12-frame
verified loop; vel frames 200.
