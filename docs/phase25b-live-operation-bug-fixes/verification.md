# Phase 25B Verification (Live Operation Bug Fixes)

## Commands (fresh for this commit)

- `npm run typecheck` — **PASS**
- `npm run test:verify` — **PASS** (exit 0), incl.
  `Phase 25B live bug fixes: 6 checks passed` and all prior suites.
  One prior contract updated for the intentional B2 change:
  `scripts/test-phase18c-radar-restoration.mjs` now expects
  `colorTable: effectiveColorTable` in paneProps.
- `npm run build` — **PASS**; production server restarted from this
  build on :3000 afterwards.

## Live re-tests (prod browser, this profile)

- **B1 recovery**: seeded KJGX + `super_res_vel` → banner
  "SR_VEL is not present… KJGX" with **Use Super-Res Reflectivity**
  button → click → banner gone, saved product `super_res_ref`,
  SR-ref frames/tile requests flowing.
- **B2 palette**: seeded `{ref:'br', super_res_ref:'nws'}` with product
  `super_res_ref` → frames/tile URLs carry `palette=nws` (own
  assignment via effective paneProps), not `br`.
- **B3 sounding distance**: Forecaster Workspace panel shows
  "Station: KLBF (224 km from point)" and trust chip
  "Observed RAOB — real balloon profile, 224 km from your point
  (representativeness decreases with distance)."
- **B4 Fast Scan**: "Fast Scan — Polls verified scans every 10 s…"
  toggle present in Radar Workspace Display (in addition to main card).
- Browser console: **zero React/hydration errors** throughout.

## Changes

- `components/RadarMap.tsx`: tile-error recovery button + `onRecoverProduct` prop.
- `app/page.tsx`: current-product-first palette read order; paneProps passes
  `effectiveColorTable`; main map wired to `selectRadarProduct` recovery;
  Fast Scan props passed to RadarWorkspace.
- `components/RadarWorkspace.tsx`: optional Fast Scan toggle in Display.
- `components/sounding/AtmosphericAnalysisPanel.tsx`: reads route `distanceKm`.
- `scripts/test-phase25b-live-bug-fixes.mjs` (+ wiring),
  `scripts/test-phase18c-radar-restoration.mjs` (expectation update),
  reports in this folder.
- No new products/datasets/AI/satellites/workspaces.
