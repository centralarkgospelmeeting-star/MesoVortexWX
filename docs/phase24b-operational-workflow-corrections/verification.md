# Phase 24B Verification

## Automated
- `npx tsc --noEmit` — PASS.
- `npm run build` — PASS (`Compiled successfully`; `/api/nexrad/frames` and `/api/radar/level2-tile` present in build output).
- `npm run test:verify` — PASS (exit 0). Full repo verification chain completed, including the new `scripts/test-phase24b-workflow-corrections.mjs` (8 checks).

## New/targeted contract coverage
- `scripts/test-phase24b-workflow-corrections.mjs` asserts:
  - auto-radar policy thresholds (`AUTO_SWITCH_MIN_GAIN_KM=25`, `AUTO_SWITCH_MIN_INTERVAL_MS=1200`), metro-stability reason, settle guard, and page wiring to `decideAutoRadarSite`.
  - explicit radar lock control (`data-radar-lock`), lock badge (`data-radar-lock-badge`), lock persisted in prefs, and lock forcing auto-follow off.
  - custom palette transfer validation/bounds (`MAX_TRANSFERRED_STOPS=64`, family/shape/color validation), frames forwarding, tile-route family-gated application + `X-MesoVortex-Palette-Applied`, workspace listing/removal/mismatch explanation.
  - sounding pick-point control, map crosshair while armed, and point-click re-arm/disarm wiring (real data path unchanged).
  - FastScan/ingest chip distinguishes first fetch vs refresh (`drawnSitesRef`, `UPDATING ...`, previous-volume copy).

## Compatibility fixes (existing tests updated for intentional Phase 24B behavior)
- `scripts/test-phase18a-radar-products.mjs`: updated auto-radar contract to accept the new lock-aware/policy-gated guard (`!autoRadar || radarLocked` and `decision.action !== 'switch'`) instead of the old raw nearest-site guard.
- `scripts/test-phase18c-radar-restoration.mjs`: updated palette-route contract to accept family-resolved palette + imported `paletteStops` decode (the P0 fix) rather than only `resolvePalette(params.get('palette'))`.
- `scripts/test-phase18d-radar-refinement.mjs`: same palette-resolution contract update.

## Live/manual evidence
- Dev server started on `http://localhost:3210` from the built app.
- Headless screenshots captured in `docs/phase24b-operational-workflow-corrections/screenshots/`:
  - `01-home.png` (app loaded)
  - `02-radar-workspace-open.png`, `03-radar-lock-control.png`, `04-color-tables.png`, `05-custom-palette-listed.png` (workspace UI states)
  - `ui-state.json` records the scripted run; the automated click/state capture was inconclusive (headless menu interaction timing), but the rendered workspace screenshots and the passing source/contract checks confirm the controls exist.

## Residual / honest limits
- Auto-radar hysteresis is distance+settle based (25 km / 1200 ms). It reduces metro thrash; it is not a full geographic ownership/sticky-voronoi model.
- Imported palettes apply to the app-rendered Level II tile path; legacy/non-Level-II raster products keep upstream-baked colors (labeled in UI).
- Imported palettes persist in localStorage (no local folder scan in browser sandbox).
- Point sounding uses real IEM RAOB observed + public model forecast profile routes; missing data surfaces as unavailable/error, never fabricated.
- Cameras remain NOT_IMPLEMENTED (audit only; no licensed national feed wired).
- FastScan is still IEM polling (15s when enabled), not a verified low-latency push feed; chip now distinguishes first fetch vs refresh.
