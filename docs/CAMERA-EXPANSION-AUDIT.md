# MesoVortexWX — Camera, Atmospheric Observation & Storm Communications Expansion: Initial Audit

**Date:** 2026-12-31
**Branch:** `feat/faa-weather-cameras` (from `repair/stabilization-audit` @ `631efaf`)
**Method:** code inspection + live endpoint probing (payload-verified, not status-only)
**Gate:** per spec §2, this audit was completed before any repository modification
for this phase. All findings below were verified against the running app
(`localhost:3000`) and the live upstreams on 2026-12-31.

---

## 1. Existing camera inventory (verified)

### 1.1 Backend routes

| Route | Purpose | Verified |
|---|---|---|
| `GET /api/cameras/regional` (+`?states=`) | 16 state DOT aggregator (915 LOC) through shared proxy cache | ✅ 200, **14,652 features**, all 16 sources `available:true` |
| `GET /api/cameras/regional/image?u=` | Host-allowlist still-image proxy (15 hosts), content-type verified, 429 → honest SVG card | ✅ AR/NY/IA/TX samples return real JPEG/PNG bytes |
| `GET /api/cameras/regional/video?u=` | HLS/DASH/MP4/MJPEG proxy with manifest rewriting (6 host patterns incl. 2 suffix-matched) | ✅ IA + MO manifests proxy correctly (rewritten `#EXTM3U`); MO sample 404s upstream (dead camera), OK unreachable from this network |
| `GET /api/cameras/midwest` (+`/image`) | Travel Midwest ArcGIS pilot (separate older route) | ✅ 200, 375 features |
| `lib/cameras/proxy-cache.ts` | Shared cache: TTL + stale-while-revalidate + dedup + per-host 429 backoff (257 LOC) | ✅ operational |

### 1.2 Providers (regional route, live counts on 2026-12-31)

| State | Cameras | Media reality |
|---|---|---|
| AR iDrive | 538 | stills only |
| TX DriveTexas | **185 of 2,767 active** (see §2) | Windy stills only (host filter) |
| TN SmartWay | 568 | stills only |
| MO MoDOT | 831 | **HLS video only** (verified manifest proxy) |
| OK oktraffic | 500 | 382 Axis MJPEG **unreachable from this network** (direct + proxy 502); 118 link-only |
| IA DOT | 1,236 | 675 video+still (HLS verified), 561 stills |
| FL FL511 | 1,999 | stills only |
| KY KYTC | 226 | **link-only** (official viewer link) |
| GA NaviGAtor | 1,952 | stills only |
| MN 511 | 1,546 | 1,263 video+still, 283 link-only (degraded/no media fields) |
| NY 511NY | 2,902 | 1,733 video+still, 1,076 stills, 93 link-only |
| ND DOT | 814 | stills only |
| SD 511 | 173 | stills only |
| MS DOT | 488 | **link-only** (locations verified; per-camera HLS exists but not wired) |
| IL IDOT | 624 | stills only |
| NE NDOT | 70 | **link-only** (locations only by design) |

Media totals: **4,884 with video** (4,200 HLS, 343 MJPEG, 39 MP4), 8,490 still-only,
1,278 link-only.

### 1.3 Frontend

| Component | Behavior (verified in code + live) |
|---|---|
| `components/RadarMap.tsx` (`mv-cameras-layer`) | MapLibre circle layer over merged midwest+regional GeoJSON; zoom-resampled (`sampleCameras`: all ≥7, grid-thinned below — never empty at national zoom); sky = still available, amber = satellite/link-only; click opens modal |
| `components/CameraPopupModal.tsx` (437 LOC) | **Video-first**: HLS via dynamically-imported hls.js (native on Safari), MJPEG as `<img>`, MP4 native; poster = still; 429 probe + exponential auto-retry (3s/6s/12s); fullscreen + PiP; header badges (state/status/type/route); details grid (route/direction/updated/source); attribution footer; Esc/backdrop close |
| `app/page.tsx` | Fetches `midwest` + `regional` (5-min poll), merges into one GeoJSON; camera modal state + 3D-radar handoff |
| Context menu | Camera features participate (`camera` category) — covered by `tests/context-menu.spec.mjs` |

**Gaps vs spec §3:** no media-class taxonomy (a still is just "Live Image");
stills never auto-refresh; `cameraType` exists in the schema
(`Traffic|Weather|Tower|Hazard|Wildfire|Coastal`) but only `'Traffic'` is ever
assigned (5 sites); no panorama support anywhere.

## 2. Broken / degraded camera inventory

| # | Issue | Evidence |
|---|---|---|
| B1 | **TX coverage hole:** 2,767 active TxDOT cameras → 185 shown | Upstream query returns 886 features (ArcGIS server paging despite `resultRecordCount=3200`); host distribution: 656 `houstontranstar.org`, 185 windy, 39 transtar-traffic, 6 Austin. Code drops everything non-Windy (`route.ts` texas()) |
| B2 | **OK MJPEG streams unreachable** | Direct fetch from this network: `Errno 101 Network is unreachable` (all samples); proxy correctly returns honest 502. May be sandbox-network-specific — needs re-test from user network before calling the integration broken |
| B3 | **MS (488) + KY (226) + NE (70) link-only** | No playable media wired; markers exist with official-viewer links only |
| B4 | **MN 283 link-only** | Cameras with neither media field kept as degraded locations |
| B5 | **Single dead cameras** (e.g. one MO HLS 404s upstream) | Handled honestly (retry → "unavailable"), not systemic |
| B6 | Registry stale | `lib/data-sources.ts` `live-cameras` says 8,042 cameras / 9 states; reality is 14,652 + 375 / 16 states |

## 3. States/regions with missing coverage

- **US DOT cameras:** 34 states have **no** camera source (e.g. CA, CO, WA, OR, AZ, NV,
  UT, NM, WY, MT, ID, VA, WV, NC, SC, PA, OH, IN, MI, WI, ME, VT, NH, MA, RI, CT, NJ, DE,
  MD, AK, HI, LA, AL). Many publish ArcGIS services in the same pattern as existing
  adapters (candidate expansion set, each needs live verification).
- **Canada:** none (but see FAA §4: 218 NAV CANADA sites already in FAA data).
- **Mexico:** none.
- **Non-DOT:** FAA weather cameras (next), wildfire/tower/mountain/coastal/weather-station
  cameras: none wired. `cameraType` enum anticipates them; no producers exist.

## 4. Available video formats (live-verified)

HLS (majority, via hls.js + manifest-rewriting proxy), DASH (supported in type/proxy;
no live sample in current data), MP4 (39), Axis MJPEG `.amp` (343, rendered as live
`<img>`), stills (12,334). **No still is presented as video anywhere** — popup labels
stills "Live Image" (to be tightened to REFRESHING_SNAPSHOT wording under §3 classes).

## 5. Current data-source registry

`lib/data-sources.ts` (`DATA_SOURCES`, evidence-based statuses):
`live-cameras` = PARTIAL (stale counts, see B6). Surface/observation entries:
`surface-metar-awc` IMPLEMENTED, `surface-asos-awc-subset` PARTIAL, `surface-awos`
NOT_IMPLEMENTED, `surface-awos-iem` PARTIAL, `surface-mesonet-iem` PARTIAL,
`surface-madis` PARTIAL ×3 duplicate rows (!), `surface-oklahoma-mesonet` PARTIAL ×2,
`surface-west-texas-mesonet` PARTIAL ×2, `surface-texas-mesonet` PARTIAL ×2,
`surface-synoptic` PARTIAL ×2 (duplicate IDs — registry hygiene issue),
`surface-pws-atmowx` PARTIAL, `surface-wu`/`tempest`/`davis` NOT_IMPLEMENTED (key-gated),
`surface-ndbc-buoy` IMPLEMENTED, `surface-ndbc-marine` PARTIAL, `planetary-kp`/`usgs-rivers`/
`nwps-river-forecast` NOT_IMPLEMENTED.

## 6. Existing weather-station capabilities (live-verified subset)

| Capability | Route/lib | Live result |
|---|---|---|
| METAR/ASOS/AWOS plots | `/api/metar/geojson`, `/api/asos/geojson` | ✅ 200, real obs (KDFW/KLIT/KOKC verified) |
| NDBC buoys | `/api/buoy`, `/api/surface/buoy`, `lib/surface/ndbc.ts` | ✅ 200, realtime2 feed parsed |
| IEM mesonets | `/api/surface/mesonet`, `lib/surface/iem-mesonet.ts` | ⚠️ **502 DATA UNAVAILABLE** (honest; upstream fetch fails — needs repair) |
| MADIS / OK / W-Texas / Texas mesonets | `/api/surface/*`, `lib/surface/*` | ⚠️ **untracked WIP** (not on remote); unverified this session |
| Synoptic | `/api/surface/synoptic`, `lib/surface/synoptic.ts` | ⚠️ untracked WIP; requires mode + API key |
| PWS (atmowx) | `/api/surface/pws` | PARTIAL per registry (sparse, keyless) |
| USGS streams | `/api/surface/usgs` | untracked WIP |
| Marine/IOOS/NDBC/tides | `/api/marine/*` | untracked WIP (from repair-branch staging) |

Tracked-and-live today: METAR family + NDBC. The mesonet family needs the §6
follow-up repair before it can be claimed.

## 7. FAA Weather Camera investigation (spec §4) — verified live

| Question | Finding |
|---|---|
| Machine-readable source? | **Yes.** `GET https://weathercams.faa.gov/api/sites` → 200 (2.8 MB, `{success,count,payload}`) **only with browser-like headers** (UA + Referer/Origin); bare curl → 401. No credentials, cookies, or tokens. |
| Coverage | **1,005 sites, 3,645 directional cameras.** US 787 (AK 274, CA 125, MT 63, CO 43, OR 41, HI 39, ME 35, NV 29, ND 23…), **Canada 218** (NAV CANADA, BC/ON/QC…). Operators incl. UCSD `SIO_WX` (87), MDT (59), CDOT Aero (42), LifeFlight of Maine (36). |
| Site schema | `siteId, siteName, siteIdentifier, icao, latitude, longitude, elevation, country, state, timeZone, siteActive, siteInMaintenance, thirdParty, operatedBy, attribution, cameras[]` |
| Camera schema | `cameraId, cameraName, cameraDirection, cameraBearing, cameraLastSuccess, cameraInMaintenance, cameraOutOfOrder, displayOrder, mapWedgeAngle, latitude, longitude` |
| Images | `GET /api/cameras/{id}/images/last/{n}` → newest-first JPEG metadata (`imageUri` on `images.wcams-static.faa.gov/webimages/{siteId}/{n}/{file}.jpg`, `imageDatetime`). **Verified**: real 640×480 JPEGs fetched. Cadence: median last-success age 6.6 min; 481 cameras >60 min stale, 387 >24 h (→ OFFLINE class candidates) |
| Panoramas | `GET /api/panoramas` → **17 sites** with `northOffset`, yaw/hfov limits, hotspots, `panoramaLastSuccess`, and `clearDayImage`: 4 WebP faces (`cleardays.wcams-static.faa.gov/pano/{siteId}/{0..3}.webp`) + thumbnail (verified fetch). FAA's own viewer is custom (no pannellum in bundle) |
| Embedding | **Allowed in practice:** no `X-Frame-Options`/`frame-ancestors`; Playwright-verified the official camera list renders inside an iframe. Official detail URLs follow `/map/{bounds}/cameraSite/{id}/details/...` |
| Honesty constraints | FAA imagery is **periodically refreshed stills, not continuous video** — classify `REFRESHING_SNAPSHOT` (or `LIVE_PANORAMA` for the 17 pano sites; `OFFLINE` when stale/out-of-order). Preserve `imageDatetime`; never interpolate frames. Third-party cameras (676 sites) carry operator attribution that must be shown |

## 8. Proposed implementation plan (this phase, incremental)

1. **Media classification (§3)** — add `mediaClass` to the camera feature schema
   (`LIVE_VIDEO | LIVE_PANORAMA | REFRESHING_SNAPSHOT | TIMELAPSE | OFFLINE |
   RESTRICTED | UNKNOWN`), derived honestly per provider; render a badge in the
   popup; stills stop being labeled "Live Image"; snapshots labeled with their
   capture time.
2. **FAA integration (§4)** — `/api/cameras/faa` (sites+panoramas via proxy cache,
   browser-like headers server-side), `/api/cameras/faa/image?cameraId=` (lazy
   latest-image resolution + host-restricted proxy), merged into the existing map
   layer + popup (directional cameras as features; panorama sites get
   `LIVE_PANORAMA` + official-viewer link/iframe). No new map system; same popup.
3. **Registry truth-up** — fix `live-cameras` counts/states; add FAA entry; dedupe
   surface entries (separate commit).
4. **Later increments (need their own verification):** TX TranStar stills (B1),
   remaining-state DOT adapters, Canada/Mexico sources, wildfire/tower/mountain
   camera producers for the existing `cameraType` enum, storm-chaser streams,
   weather-radio investigation. Each ships only after live payload verification.

## 9. Expected integration risks

| Risk | Mitigation |
|---|---|
| FAA API is an undocumented app-internal API gated by UA/Referer checks | Server-side fetch through existing `cachedProxyFetch` (5-min TTL + SWR + backoff); treat as volatile — honest `DATA UNAVAILABLE` on failure; never scrape with spoofed *credentials* (none exist) |
| FAA could block/re-rate-limit at scale | Cache aggressively; per-camera images resolved lazily on popup open only |
| 3,645 more map points → density/perf | Existing `sampleCameras` zoom-resampling already handles 15k points |
| Third-party (non-FAA-operated) camera attribution/licensing | Carry `operatedBy`/`attribution` into every feature and popup footer |
| Panorama embedding may break if FAA adds framing headers | Thumbnail + official-link fallback always present; iframe is progressive enhancement |
| OK MJPEG (B2) may be sandbox-network-only | Re-verify from user network before declaring broken |
| Untracked WIP surface adapters (§6) | Not depended upon; mesonet 502 needs its own repair task |

---
*Audit complete. Implementation proceeds on `feat/faa-weather-cameras` only where
live-verified above; nothing was modified before this report.*
