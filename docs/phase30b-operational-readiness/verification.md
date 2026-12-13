# Phase 30B Verification

## Commands (fresh for this commit)

- `npm run typecheck` — **PASS**
- `npm run test:verify` — **PASS** (exit 0), incl.
  `Phase 30B operational readiness: 10 checks passed` and all prior
  suites (Phase 18D/18E/29D/29E/30A/30 contracts updated for the
  GLM Node/h5wasm decoder, the minzoom 3.5 overlay change and the
  Basemap label cleanup).
- `npm run build` — **PASS** (dev server stopped for the build,
  restarted afterwards — dev on :3000 at commit).

## Live/API verification

- `GET /api/lightning/glm?minutes=5` → HTTP 200, real CONUS GLM flash
  points with time/energy/area (live count 3633 for the 5-minute
  window; lat ~22.3–33.8, lon ~-96 to -73.6).
- `GET /api/radar/level2/metrics` → HTTP 200 JSON with counters and
  per-site latency data.
- `GET /api/cameras/regional` → HTTP 200 with AR 539, TX 185, TN 568,
  MO 831, OK 500 (2623 total); AR/TX/TN image URLs proxy to real PNG/JPEG;
  a non-allowlisted host returns 403.
- `GET /api/sounding/spc?meta=1&station=SGF&valid=2026-12-13T12:00:00Z`
  → HTTP 200, `available:true`, cycle `26121312`, `sameCycle:true`.
  The default stream for that cycle returns a real GIF (content-type
  `image/gif`, X-SPC-Cycle and X-SPC-Station headers present).
- Zero React/hydration errors.

## Changes in this commit

- `scripts/glm_fetch.mjs` (new), `app/api/lightning/glm/route.ts`
- `lib/radar/level2-polar.ts`, `app/api/radar/level2/metrics/route.ts`
- `components/RadarWorkspace.tsx`
- `app/api/sounding/spc/route.ts` (new), `components/sounding/AtmosphericAnalysisPanel.tsx`
- `app/api/cameras/regional/route.ts`, `app/api/cameras/regional/image/route.ts` (new)
- `app/page.tsx`, `components/RadarMap.tsx`
- capability copies in `lib/data-sources.ts`,
  `lib/capabilities/severe-capabilities.ts`, `lib/satellite/capability-matrix.ts`
- `public/service-worker.js` shell cache bumped to v4
- phase suites: `scripts/test-phase30b-operational-readiness.mjs`
  (+ wiring in `test:verify`)
