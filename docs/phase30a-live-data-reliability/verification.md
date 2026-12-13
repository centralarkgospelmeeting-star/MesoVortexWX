# Phase 30A Verification (Live Data Reliability)

## Commands (fresh for this commit)

- `npm run typecheck` — **PASS**
- `npm run test:verify` — **PASS** (exit 0), incl.
  `Phase 30A live data reliability: 7 checks passed` and all prior suites.
- `npm run build` — **PASS** (dev server stopped for build, restarted
  afterwards — dev on :3000 at commit).

## Live/API verification

- **GLM route**: `GET /api/lightning/glm?minutes=5` → HTTP 200 in
  ~23ms… now spawns python3 resolved via PATH and honestly reports
  `ModuleNotFoundError: netCDF4` on this deployment (previously:
  bare-name lookup never resolved, always "runtime not available").
- **Level II**: multi-site matrix from Phase 29D unchanged; retry
  wrapper is code-verified (transient failures can't be forced
  externally without fault injection).
- **Skew-T**: screenshot shows amber CAPE shading between parcel
  path and temperature trace on the KLBF observed profile, with
  freshness chip "2.2h old" and headline indices (SBCAPE 742 etc.).
- **Quad**: at 544px viewport the app intentionally shows the
  tablet/desktop fallback ("Quad View is available on tablet and
  desktop") with 4 underlying canvases — clipping fixes (min-h-0,
  truncated labels) apply at desktop quad sizes.
- Zero React/hydration errors.

## Changes in this commit

- `lib/radar/level2-polar.ts`: one-retry loadVolume (750ms backoff).
- `app/api/lightning/glm/route.ts`: PATH-based python resolution.
- `components/sounding/AtmosphericAnalysisPanel.tsx`: CAPE shading.
- `components/RadarMap.tsx`: spotter halo click target; tower pill
  compact sizing <7 zoom.
- `components/SynchronizedQuadView.tsx`: min-h-0 containment + label
  truncation.
- `scripts/test-phase30a-live-data-reliability.mjs` (+ wiring),
  report in this folder. No new products/datasets/AI/3D/cameras.
