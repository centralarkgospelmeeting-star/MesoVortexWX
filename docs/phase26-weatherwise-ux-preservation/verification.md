# Phase 26 Verification (WeatherWise UX Preservation)

## Commands (fresh for this commit)

- `npm run typecheck` — **PASS**
- `npm run test:verify` — **PASS** (exit 0), incl.
  `Phase 26 WeatherWise UX preservation: 5 checks passed` and all prior suites.
- `npm run build` — **PASS**; production server restarted from this
  build on :3000 afterwards (required after every rebuild).

## Live audit evidence (prod browser this phase)

- Default view metrics (510×593 test viewport): map canvas ≈53% of
  viewport area; header pill nav + alert count + RADAR·LOCKED indicator
  visible; radar + legend + bottom site card on screen.
- Screenshots taken of: default map, hamburger drawer, Radar Workspace,
  Fast Alerts panel, Models tab — findings recorded in
  `weatherwise-ux-alignment-report.md` (panel stacking reproduced:
  drawer remained open over Alerts and Models views).
- Post-fix live check: open ☰ drawer (visible) → click Alerts →
  drawer closed, Active Alerts panel open; **zero React/hydration
  errors** in console.

## Changes in this commit

- `app/page.tsx`: panel-stack exclusivity extended to the hamburger
  drawer (`menuOpen` vs `alertsOpen`, pinned sidebar respected).
- `components/model/ForecastWorkspace.tsx`: dead placeholder control
  boxes removed (capability matrix + comparison kept).
- `scripts/test-phase26-weatherwise-ux.mjs` (+ `package.json` wiring).
- `docs/phase26-weatherwise-ux-preservation/weatherwise-ux-alignment-report.md`
  with KEEP/SIMPLIFY/MOVE/REMOVE per component.
- No new features/panels/products; remaining classifications are
  documented recommendations for one-at-a-time future work.
