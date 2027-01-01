# MesoVortexWX — Corrected Architecture & Source Audit

**Date:** 2026-12-31
**Branch:** `main` (working tree — includes uncommitted fixes applied during this audit session)
**Method:** direct repository inspection + live endpoint probing (not HTTP-status-only)
**Supersedes:** the prior chat-level assessment that asserted Flask, PostgreSQL, and OAuth. **None are present** (verified: 0 matching dependencies in `package.json`).

> Naming: per project direction, the weather assistant is **VEXRA** in all user-facing
> documentation and future specifications. Existing code symbols still use `Vtx*`
> (see §10); renaming them is a separate, reviewed task.

---

## 1. Executive summary

- MesoVortexWX is a **Next.js 14 App Router** application with an **Electron** desktop
  wrapper and a **Python FastAPI** SHARPpy sidecar. There is **no database, no user
  authentication system, and no Flask**.
- The production build was broken two independent ways, both now fixed:
  1. **55 TypeScript errors** in uncommitted WIP files blocked `next build` at the
     type-check stage, leaving `.next/` without a `BUILD_ID` and the running server
     serving stale state → **HTTP 500 on `/`**.
  2. A **route-discovery patch in `node_modules`** silently stripped **all 103 API
     routes** from production builds. The repo's own `restore-next-route-discovery.mjs`
     was meant to undo it but its exact-string matcher failed silently.
- The **IEM observed-sounding** integration was broken (invalid timestamp format +
  empty station metadata). Fixed and verified live.
- `http://localhost:3000/` now returns **HTTP 200** with a working API layer.

---

## 2. Verified architecture (evidence)

| Layer | Reality | Evidence |
|---|---|---|
| Framework | Next.js **14.2.15** (App Router) | `package.json:44`; `app/` with `layout.tsx`, `page.tsx`, `api/` |
| UI | React **18.3.1**, TypeScript **5.6.3**, Tailwind 3.4.14 | `package.json:45-46,61` |
| Maps (primary) | **MapLibre GL 6.16.0** — radar/workstation | `components/RadarMap.tsx:4,1175`; `SynchronizedQuadView.tsx:4,38` |
| Maps (secondary) | **Leaflet 1.9.4 + react-leaflet 4.2.1** — observed-soundings overlay | `components/sounding/ObservedSoundingsMap.tsx:4,6`; wired `app/page.tsx:58,4527` |
| Desktop | **Electron 35** + electron-builder (Windows NSIS) | `package.json:57-58,80-94`; `desktop/main.cjs` |
| Backend | Next.js **API route handlers** (`app/api/**/route.ts`, `runtime='nodejs'`) | 38 route groups; e.g. `app/api/sounding/raob/route.ts:4-5` |
| Python sidecar | **FastAPI** SHARPpy service, port 8000 | `sharppy_service/app.py:17,94-98,1168` |
| Database | **NONE** | 0 matches for prisma/postgres/pg/mongoose/sequelize/typeorm/knex/sqlite/redis/firebase/supabase in `package.json`; no DB string in `.env.example` |
| Caching | In-memory / fetch-level only | `lib/cache/`; route `Cache-Control` headers |
| Auth (inbound) | **NONE** — no login/session | no next-auth/getServerSession/session code |
| Auth (outbound) | Env-var API keys only | `.env.example` (`WEATHERPOWER_API_KEY`, `GEMINI_API_KEY`, `MESOAI_API_KEY`, …) |

---

## 3. Corrections to prior unsupported claims

| Prior claim | Verdict | Evidence |
|---|---|---|
| "Flask backend" | **FALSE** | Next.js API routes + **FastAPI** (not Flask) sidecar |
| "PostgreSQL database" | **FALSE** | No DB library or connection string anywhere |
| "OAuth authentication" | **FALSE** | No OAuth/passport/session; outbound API keys only |
| "Max 100/1000 req-per-day limits" | **UNSUPPORTED** | No such limits in code or verifiable; removed |
| "Weather Underground / Meteostat integrated" | **FALSE** | WU is `NOT_IMPLEMENTED` (`lib/data-sources.ts`); Meteostat absent |

---

## 4. Fixes applied this session

### 4.1 Production build — API-route stripping (critical)
- **Root cause:** `node_modules/next/dist/{,esm/}server/lib/find-page-file.js`
  `isAppRouterPage()` carried a patch (`if (/<regex>/.test(filePath)) return false;`)
  that excluded every `route.*` handler. `scripts/restore-next-route-discovery.mjs`
  should remove it, but its exact-string matcher failed silently on escaping drift and
  reported "intact."
- **Fix:** rewrote `restore-next-route-discovery.mjs` with escaping-agnostic matching
  (stable comment prefix + `if (/<regex>/.test(x)) return false;` shape).
- **Verified:** built `route.js` count **0 → 103**; build exits 0 with a valid `BUILD_ID`.

### 4.2 TypeScript errors (55 → 0)
- `lib/forecast/nws-api.ts` — removed duplicated members in `NWSAlert.properties` and
  `NWSStation.properties` (type-only; precise union types retained).
- `lib/forecast/spc.ts` — color maps typed `Record<string, string>`; implicit-`any`
  annotated; storm-report `type` normalized to `'T' | 'W' | 'H' | 'U'`.
- `lib/lightning/lightning.ts` — repaired orphaned `}])` syntax error (left by a prior
  failed edit); added `'COMMUNITY' | 'RESEARCH'` to the network `access` union.
- `lib/satellite/nucaps.ts` — corrected `NUCAPS_SATELLITE` → `NUCAPSSatellite`.

### 4.3 IEM observed sounding (Phase 0)
- **Timestamp bug:** `ts` was built as `YYYYMMDDTHHMM` (literal `T`) → IEM API rejects
  it (HTTP 422) → every "latest sounding" probe failed → routes returned 404.
  **Fix:** added `iemRaobTs(date, hourUtc)` (`YYYYMMDDHHmm` UTC) in
  `lib/sounding/iem-raob.ts`; corrected all four construction sites and the unused
  `hour` bug in `app/api/sounding/nearest/route.ts`.
- **Station-metadata bug:** `raob.py` returns only the station ID string, so name/lat/lon
  /elevation were empty; `nearest/route.ts` also read `elev` instead of `elevation`.
  **Fix:** `nearest/route.ts` now sources name/coords/elevation from its geojson station
  data and reads `elevation ?? elev`.
- **Verified live:** `GET /api/sounding/nearest?lat=35.2&lon=-97.4` → HTTP 200,
  `station: KOUN`, `location: "Norman  OK/US"`, `35.22 / -97.4 / 362 m`,
  `observedAt: 2026-12-31T12:00:00Z`, 7 real profile levels.

---

## 5. Observed-sounding integration — current verified state

| Aspect | Status |
|---|---|
| Point sounding (`/api/sounding/nearest`) | **WORKING** — real profile + correct station metadata |
| Explicit station (`/api/sounding/raob?station=…`) | **WORKING** for profile; `stationInfo` still empty (route lacks a metadata source) |
| Skew-T / hodograph rendering | **Present in code** (`SkewTCanvas.tsx`, `AtmosphericAnalysisPanel.tsx`, `Hodograph3D.tsx`, `lib/sounding/analysis.ts`, `sharppy_service/app.py`); render-verify on a live observed profile is the next step |
| `fetchRaobStations()` roster | **WRONG** — `stations.py?network=RAOB` returns 615 surface/DCP/ASOS stations, not radiosondes (see §6) |

---

## 6. Map-platform finding (decision required — not actioned)

- The radar/workstation map is **MapLibre** (`RadarMap.tsx`); the observed-soundings map
  is a **separate Leaflet/react-leaflet** overlay (`ObservedSoundingsMap.tsx`). This is a
  **parallel/duplicate map system**, which the project constraints say to avoid.
- The soundings map's station roster is also wrong (§5).
- **Not changed unilaterally:** migrating the overlay to MapLibre is a substantial rewrite
  with regression risk, and the Leaflet-vs-MapLibre choice is an architectural decision.
  Recommended: consolidate the soundings overlay onto the existing MapLibre instance and
  fix the RAOB station roster, as one focused task.

---

## 7. Integration classification (evidence-based)

| Integration | Class | Note |
|---|---|---|
| MapLibre radar map | **VERIFIED** | active basemap Mapbox/OSM |
| NWS alerts/warnings | **VERIFIED (data)** | `/api/alerts` → 200, real CAP feed (see §11 perf note) |
| IEM RAOB point sounding | **VERIFIED** | fixed + live-tested this session |
| Skew-T / hodograph | **PARTIAL** | code present; not yet render-verified on live observed data |
| SPC convective outlooks | **IMPLEMENTED (registry)** | `lib/data-sources.ts`; `/api/forecast/spc` |
| METAR / AWC | **IMPLEMENTED (registry)** | `/api/metar/geojson` |
| GOES GLM lightning | **PARTIAL** | `lib/lightning/lightning.ts` WIP (type errors fixed this session) |
| Observed-soundings **map** | **PARTIAL** | Leaflet overlay + wrong station roster (§6) |
| Surface mesonets (OK/W-TX/TX/MADIS/Synoptic) | **PARTIAL (uncommitted)** | several need API keys |
| Forecast models (HRRR/RAP/GFS/GEFS/RRFS) | **PARTIAL/UNVERIFIED** | `lib/forecast/` untracked |
| Hurricane recon / dropsondes | **NOT IMPLEMENTED** | scaffolding only |
| NUCAPS satellite soundings | **NOT IMPLEMENTED (broken WIP)** | type errors fixed; feature unverified |
| Experimental AI models | **NOT IMPLEMENTED** | no code |
| User auth / accounts | **NOT IMPLEMENTED (by design)** | — |

---

## 8. Source-access & licensing matrix (no invented limits)

Access: **A** confirmed free/suitable · **B** public, conditions need review ·
**C** free for approved educational/research use · **D** paid/permission-based ·
**E** research candidate, no verified API.

| Provider / dataset | Auth | Access | Verified terms (cite) |
|---|---|---|---|
| NWS api.weather.gov | None; **descriptive User-Agent required** (403 otherwise) | **A** | Free, no key; US-gov public domain; "reasonable rate limits … not public information" — weather.gov/documentation/services-web-api |
| IEM ( Iowa Environmental Mesonet) | None | **A** (attribution appreciated) | "materials … public domain … used freely … for any lawful purpose" — mesonet.agron.iastate.edu/disclaimer.php. **Caveat:** IEM redistributes third-party networks; upstream terms may differ |
| NOAA NEXRAD / MRMS (AWS) | None | **A/B** | Open Data on AWS; verify per-bucket terms |
| NOAA GLM (NCEI/AWS) | None | **B** | optical lightning; not official FED; verify redistribution |
| SPC / NHC / WPC products | None | **B** | official products; preserve exact risk categories |
| AviationWeather.gov METAR | None | **A** | public; attribute AWC |
| NOAA NDBC | None | **A/B** | `latest_obs.txt`; verify terms |
| Open-Meteo | None (free tier) | **B** | free **non-commercial**; commercial needs paid plan — open-meteo.com/en/terms |
| Mapbox basemap | Token | **D/B** | token required; domain-restrict; no hardcoded prod fallback |
| OK / West-TX / Texas Mesonet | some endpoints key | **B/C** | verify each network's terms before republishing |
| Synoptic Data | API key (server proxy) | **D/B** | key required |
| mPING (OU/NSSL) | Token (license-gated) | **C/D** | `MPING_API_KEY`; honest 503 without |
| WeatherPower | API key | **D** | `WEATHERPOWER_API_KEY` |
| Commercial lightning (Earth Networks/Vaisala) | License | **D** | licensed — do **not** assume strike locations are freely republishable |
| Experimental AI (NVIDIA/MSFT/Google/NOAA WoFSCast) | n/a | **E** | verify weights, use permission, GPU need, verification papers first |

**Removed from prior matrix:** all fabricated request-per-day limits, OAuth claims, and
the "Weather Underground / Meteostat integrated" rows.

---

## 9. Repository health

- `npx tsc --noEmit` → **0 errors**. `npm run build` → **exit 0**, 103 API routes.
- Many feature modules are **untracked** (`??` in git) — WIP not yet committed
  (`lib/forecast/`, `lib/hurricane/`, `lib/marine/`, `lib/aviation/`, `lib/satellite/`,
  `lib/sounding/iem-raob.ts`, `lib/lightning/lightning.ts`, several `app/api/*`, and the
  Leaflet soundings overlay). They should be committed or pruned deliberately.

---

## 10. VTX → VEXRA

- This document and all future specifications use **VEXRA**.
- Code still uses `VTX` identifiers: `lib/vtx-summary.ts` (`VtxInputs`, `VtxBriefing`,
  `buildVerifiedBriefing` — a deterministic, no-AI briefing foundation suited to VEXRA),
  and the user-facing string "Verified-data briefing (VTX foundation)" in
  `components/model/ForecastWorkspace.tsx`. A code rename is a separate task.

---

## 11. Remaining recommendations (prioritized)

> **Update (2026-12-31, repair/stabilization-audit branch):** items 1, 2 (data flow),
> 4, and 6 below have been completed, and the sounding stack was re-verified end-to-end.
> See `docs/REPAIR-STABILIZATION-REPORT.md` for evidence. Items 3, 5, and 7 remain open.

1. ~~**Map consolidation (decision):** migrate the soundings overlay Leaflet → MapLibre and
   fix the RAOB station roster~~ — **DONE** (commit `6706860`; active-roster rewrite in
   `5ca21c5`; E2E-verified by `scripts/test-sounding-map-ui.mjs`).
2. **Render-verify Skew-T/hodograph** on a live observed profile (now that data flows).
3. **`/api/alerts` performance:** returns ~36 MB (a `limit` param is ignored). Add proper
   bounding/limiting to avoid shipping the full national feed.
4. **`/api/sounding/raob` (explicit station):** `stationInfo` still empty — source metadata
   if this route becomes user-facing.
5. **Commit/prune WIP** untracked modules; keep the type-clean state.
6. **Base URL hygiene:** `mesonet.agron.iastate.edu` 301-redirects to `iem.weather.im`;
   point the clients at the canonical host to drop the redirect hop.
7. **VEXRA code rename** when ready.

---

## 12. Costs, restrictions, limitations

- **No paid services are required** for the core observed-sounding/radar/alert path
  (NWS, IEM, AWC, NDBC are free). Costs arise only from optional keys (Mapbox, Synoptic,
  WeatherPower, mPING) and any future commercial-lightning or AI use.
- **Licensing caution:** IEM/NWS public-domain status covers their materials; some
  redistributed mesonet networks and all commercial lightning feeds carry their own terms.
  Never treat "viewable without payment" as "freely redistributable."
- **No database / no user accounts:** the app is a client-cached, keyless-first workstation.
  Any persistence or per-user state would be a genuine architectural addition needing
  justification.

---

*This report reflects the working tree at the time of writing, including the uncommitted
fixes documented in §4. It was produced by direct inspection and live probing; no
integration is marked verified on HTTP status alone.*