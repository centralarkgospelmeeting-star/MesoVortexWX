# MesoVortexWX — Repair & Stabilization Report

**Date:** 2026-12-31
**Branch:** `repair/stabilization-audit` (from `main` @ `4421cfb`)
**Scope:** Tasks 1–7 of the repair/stabilization mission. No redesign; no rebuilt
functionality; workstation, radar controls, camera interfaces, context menus, and
operational data integrations preserved.

---

## 1. Root causes identified

| # | Symptom | Root cause (evidence) |
|---|---|---|
| 1 | `localhost:3000` → HTTP 500 | Stale production server (started Dec 30 21:07) serving in-memory state after `.next` was rebuilt without a `BUILD_ID`; the rebuild itself was blocked by cause #2 |
| 2 | `next build` failed / no BUILD_ID | 55 TypeScript errors in uncommitted WIP modules (duplicate interface members in `lib/forecast/nws-api.ts`; index/union issues in `lib/forecast/spc.ts`; an orphaned `}])` syntax error and an incomplete `access` union in `lib/lightning/lightning.ts`; a wrong type name in `lib/satellite/nucaps.ts`) |
| 3 | All 103 `/api/*` routes missing from production builds | A route-exclusion patch in `node_modules/next/dist/{,esm/}server/lib/find-page-file.js` (`isAppRouterPage` returned false for `route.*`). The repo's `scripts/restore-next-route-discovery.mjs` should undo it, but its exact-string matcher failed silently on escaping drift and reported "intact" |
| 4 | Sounding API 404 "No recent sounding available" | `ts` values were built as `YYYYMMDDTHHMM` (literal `T`) via `toISOString().replace(/[-:]/g,'').slice(0,12)+'00'`; the current IEM API (`iem.weather.im`) rejects them with HTTP 422. Additionally `nearest/route.ts` had a global (not per-cycle) station-attempt budget, and its `hour` loop variable was unused |
| 5 | Soundings map showed wrong stations | `stations.py?network=RAOB` ignores its `network` parameter on the new API (returns 615 surface/DCP/ASOS/COCORAH stations for *any* value — verified with 5 different values). The `geojson/network.py?network=RAOB` index does filter correctly (265 entries) but is a historical index, not a live list |
| 6 | Empty station names/coords on sounding responses | `raob.py` returns only the station ID string per profile; the code assumed an object with name/lat/lon, and `nearest/route.ts` read `elev` where the geojson index provides `elevation` |
| 7 | Duplicate mapping systems | The observed-soundings overlay was Leaflet/react-leaflet while the workstation is MapLibre |
| 8 | SHARPpy service CIN physically impossible | (a) No troposphere ceiling — CIN integrated through the stratosphere (−211,794 J/kg on OUN 00Z). (b) LCL-step overcooling — sub-LCL steps were cooled dry-adiabatically *to the LCL* instead of to the step top, over-cooling the parcel ~(9.8 K/km × gap) per inversion step (parcel at −173 °C by 13.6 km) |
| 9 | Assistant branding | User-facing strings still said "VTX"; official name is VEXRA |

## 2. Files modified / created

**Repair (committed on `repair/stabilization-audit`):**
- `scripts/restore-next-route-discovery.mjs` — rewritten with escaping-agnostic matching
- `lib/forecast/nws-api.ts`, `lib/forecast/spc.ts`, `lib/satellite/nucaps.ts`, `lib/lightning/lightning.ts` — type-error repairs
- `lib/sounding/iem-raob.ts` — cycle cache, `iemRaobTs`, `soundingCyclesBetween`, `fetchRaobCycle`, `fetchRaobNetworkRoster`, `fetchActiveRaobStations`, cycle-based `fetchRaobTimestamps`, cycle-first `fetchRaobObservation` with direct-query fallback, canonical `iem.weather.im` host
- `app/api/sounding/raob/route.ts`, `app/api/sounding/raob/stations/route.ts` (rewritten), `app/api/sounding/raob/timestamps/route.ts`, `app/api/sounding/nearest/route.ts` — valid ts, per-cycle attempt budget, roster-window param, station metadata enrichment
- `components/sounding/ObservedSoundingsMap.tsx` — MapLibre rewrite; `components/sounding/SoundingMapEntry.tsx` + `app/page.tsx` menu wiring committed; `components/sounding/MapMoveHandler.tsx` (Leaflet-only) removed
- `sharppy_service/app.py` — `_analysis_ceiling_m` + LCL-step overcooling fix
- `components/model/ForecastWorkspace.tsx`, `components/WeatherAssistant.tsx`, `components/MainMenuDrawer.tsx`, `lib/vtx-summary.ts`, `app/api/weather-assistant/route.ts` — VEXRA user-facing rename
- `scripts/test-sounding-map-ui.mjs` — new Playwright E2E verification (10 checks)
- `docs/ARCHITECTURE-SOURCE-AUDIT.md`, `docs/REPAIR-STABILIZATION-REPORT.md`

**Deliberately NOT committed (other agents' uncommitted work, preserved in the tree):**
`app/page.tsx`'s unrelated WIP beyond the sounding wiring, `components/RadarMap.tsx`, `lib/data-sources.ts`, `next.config.mjs`, `app/api/lightning/glm/route.ts`, and all untracked WIP modules (aviation/hurricane/marine/surface/forecast adapters, `components/map/`, etc.).

## 3. Changes implemented (per task)

- **Task 1 — Sounding stations:** roster is now "stations that actually reported a
  radiosonde profile in the queried window," derived from one all-stations query per
  00Z/12Z cycle (`raob.py?ts=`), enriched with names/coordinates/elevation from the
  geojson RAOB index. Surface stations cannot appear. All seven time filters preserved
  (00Z/12Z select the most recent cycle of that hour from `activeCycles`). Verified:
  69 stations (latest), 71 (7-day, 14 cycles, 0 failures); KOUN 12Z honestly reports
  its real 7-level partial profile.
- **Task 2 — MapLibre consolidation:** overlay rebuilt on the existing MapLibre
  architecture (same library, `buildBasemapStyle` dark style, shared worker config).
  No new mapping system. Leaflet dependencies retained in `package.json` (no other
  consumer confirmed removable yet); Leaflet imports removed from app code.
- **Task 3 — Atmospheric analysis:** verified on real profiles from OUN, PANC, PIT,
  BUF (physics checks: T ranges, Td≤T, pressure/height monotonicity, wind validity —
  all clean). Service CAPE/CIN bugs fixed (§1.8); post-fix values match manual
  layer-by-layer integration and the frontend convention. Frontend indices verified
  in-browser (KOUN: SBCAPE=0, CIN=−3351, LCL=375 m, shear=45 kt). Units/timestamps
  preserved; missing measurements stay null; no forecast substitution (observed/forecast
  toggle untouched); unavailable states are explicit.
- **Task 4 — VEXRA:** user-facing strings renamed; internal identifiers, test hooks
  (`data-vtx-briefing`), and env/config compatibility preserved (pinned by
  `scripts/test-phase30-spring-readiness.mjs`).
- **Task 5 — Production API routes:** restore script fixed at the root; verified
  103 `route.js` handlers in the build; the CI guard in
  `.github/workflows/verification.yml` (≥70 routes + named-route checks + live probes)
  now passes its expectations; `next.config.mjs` runs the restore at config load, so
  Vercel builds are covered; dev server behavior unchanged. No Next.js internals were
  hand-edited beyond the repo's own restore mechanism.
- **Task 6 — Regression testing:** see §4.
- **Task 7 — This report.**

## 4. Tests performed

| Test | Result |
|---|---|
| `npx tsc --noEmit` | **PASS** (55 → 0 errors) |
| `npm run build` | **PASS** (exit 0; 103 API routes; BUILD_ID present) |
| `scripts/test-sounding-map-ui.mjs` (new, Playwright vs prod) | **PASS 10/10** |
| `tests/context-menu.spec.mjs` (Playwright vs dev) | **7 passed, 2 skipped, 0 failed** — skips are data-dependent by design (no live camera markers while DOT camera APIs returned 502/fetch-failed; no live storm reports in feed at run time). Two first-run failures (Spotter, overlapping) passed on re-run — flaky, data/timing-dependent; no code path touched by this repair |
| API smoke (payload-verified, not status-only) | `/api/sounding/raob/stations?window=latest|7d|00z|12z` 200 with real rosters; `/api/sounding/nearest` 200 KOUN + metadata; `/api/sounding/raob?station=OUN` 200 real profile; `/api/sounding/raob/timestamps?station=OUN&days=7` 200, 14 cycles, ~12 ms warm; `/api/alerts` 200 (36–39 MB live feed); `/api/metar/geojson` honest 400 on missing params; `/api/build-info` 200 |
| IEM upstream verification | `raob.py?ts=` all-stations (66/cycle), single-station, geojson roster — structures, ID normalization (OUN↔KOUN, _ABR↔KABR), and 422-rejection of the old ts format all confirmed live |
| `sharppy_service` `test_scientific.py` | **22/28 pass.** CAPE/CIN/shear/SRH/SCP within documented tolerances on synthetic stable + unstable cases. 5 failures are harness-side (`independent=None` for STP/SCP); 1 is the knife-edge zero-buoyancy HRRR case where both sides agree CAPE≈0 (service finds a marginal LFC at 975 hPa; harness finds none and integrates its own no-LFC convention). Pre-existing: with the old code the service produced −211 kJ/kg-class values that could not have matched |
| `sharppy_service` `test_service.py` | **Cannot run — pre-existing** venv dependency incompatibility (`TestClient(app)` httpx/starlette API mismatch; crashes at client construction, before any app code) |
| `test:sounding-capabilities` (251 entries), `test-capability-matrix` (28), `test:observation-capabilities` (43), `test:severe-capabilities` (47), `test:fake-data` (232 files), `test:archive`, `test:radar-render-config`, `test:alert-integrity`, `test:legend-integrity`, `test-product-catalog` | **All PASS** |

## 5. Remaining limitations

1. **SHARPpy library not installed** in the service venv (`sharppy_available: false`) —
   the built-in Phase-40D calculations run instead. Installing SHARPpy is a venv change
   needing approval.
2. **`test_service.py` broken** by venv httpx/starlette versions (pre-existing).
3. **KOUN 12Z partial profile (7 levels)** is what IEM currently holds — displayed
   honestly with its level count, not padded.
4. **No-LFC CIN convention** (integrate surface→ceiling) is shared by frontend and
   service; it yields bounded but large values (−7…−10 kJ) on deeply stable profiles.
   Changing the convention would change frontend behavior — flagged, not changed.
5. **Context-menu tests remain data-dependent** (camera/storm-report skips) and two
   tests are timing-flaky under live data; not caused by this repair.
6. **`/api/alerts` ships the full national feed (~36–39 MB)** — `limit` param ignored
   upstream call pattern; a performance follow-up, out of repair scope.
7. **Leaflet deps still in `package.json`** per instruction (no other consumers found
   in app code, but removal awaits explicit approval).
8. **Uncommitted WIP** from other agents remains in the working tree by design; a fresh
   clone of the repair branch will not include those modules.

## 6. Preservation confirmation

- Workstation layout, radar controls, camera interfaces, and the context-menu system
  were not modified (RadarMap.tsx, camera code, MapContextMenu/page.tsx context-menu
  code untouched by this repair; context-menu suite green modulo data skips).
- Observation filters (Latest/00Z/12Z/24h/48h/4d/7d) preserved by name and behavior.
- Skew-T/hodograph access preserved (panel unchanged; canvases verified painted).
- All operational data integrations (alerts, METAR, radar, cameras, spotters, SPC,
  NHC…) verified reachable; no paid integrations added; no fabricated data anywhere —
  every "unavailable" path states so explicitly.

## 7. Git branch and commit information

Branch `repair/stabilization-audit` (from `main` @ `4421cfb`):

| Commit | Subject |
|---|---|
| `dd30f9b` | repair: fix production API-route stripping in restore-next-route-discovery |
| `fce41c9` | repair: fix 55 TypeScript errors blocking the production build |
| `5ca21c5` | repair: IEM sounding data layer — real radiosonde stations only |
| `6706860` | repair: migrate observed soundings map from Leaflet to MapLibre |
| `0517303` | repair: SHARPpy service — physically plausible CAPE/CIN |
| `57019b2` | docs: rename user-facing VTX branding to VEXRA |
| (final) | test+docs: sounding-map E2E verification, reports, regenerated service worker |

Deployment note: the branch is local; pushing/merging to `main` and the GitHub remote
is left to the maintainer.

---

*No test above is claimed as passed unless it actually ran successfully in this
session; failures and skips are reported as observed.*