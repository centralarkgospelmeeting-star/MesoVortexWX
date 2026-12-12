# Phase 29C Verification (Forecaster Workflow Polish)

## Commands (fresh for this commit)

- `npm run typecheck` — **PASS**
- `npm run test:verify` — **PASS** (exit 0), incl.
  `Phase 29C forecaster polish: 6 checks passed` and all prior suites.
- `npm run build` — **PASS**; production server restarted from this
  build on :3000.

## Solar calculation checks (lib/solar.ts via tsx)

- NYC 2026-06-21: sunrise 09:24Z (05:24 EDT), sunset 00:30Z (20:30 EDT) ✓
- London 2026-12-21: 08:03Z / 15:53Z ✓
- Tromsø polar day (Jun, midnight sun) true; polar night (Dec) false ✓
- Oklahoma City Dec: midday daytime true, 00:00Z (evening CST) false ✓

## Live verification (prod browser, this build)

- **Quick Sounding button**: one click → panel opens at map center,
  pick-armed banner visible ("Click anywhere on the map…"), headline
  strip shows SBCAPE 118 · CIN 0 · LI 4 · LCL 613m · SRH01 −82 ·
  Shear06 34kt · STP 0 without scrolling.
- **Adaptive theme**: menu Adaptive click → `themeMode:"adaptive"`
  persisted in user prefs; basemap applied for current center/time.
- **Expert preset**: menu click → 4 map panes render
  (Satellite | CAPE Models | Dewpoint Models | Radar), SBCAPE label
  present, synced Expert Mode banner visible.
- Zero React/hydration errors in console.

## Changes in this commit

- `app/page.tsx`: top-bar quick Sounding button; `themeMode` pref
  (type/default/load/save incl. radarLocked dep fix); Adaptive menu
  button; adaptive basemap effect; expert preset menu entry.
- `components/sounding/AtmosphericAnalysisPanel.tsx`: headline
  indices summary strip above charts.
- `lib/solar.ts` (new): NOAA sunrise/sunset + daytime check.
- `scripts/test-phase29c-forecaster-polish.mjs` (+ wiring), reports
  in this folder. No new science/datasets/AI/3D; camera plan is
  roadmap-only (`expert-prototype-and-camera-plan.md`).
