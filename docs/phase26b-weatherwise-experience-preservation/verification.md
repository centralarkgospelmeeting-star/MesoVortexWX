# Phase 26B Verification (WeatherWise Experience Preservation)

## Commands (fresh for this commit)

- `npm run typecheck` — **PASS**
- `npm run test:verify` — **PASS** (exit 0), incl.
  `Phase 26B experience preservation: 5 checks passed` and all prior suites.
- `npm run build` — **PASS**; production server restarted from this
  build on :3000 afterwards (required after every rebuild).

## Live re-measurements (prod browser, this build)

- **Tower pills**: `document.querySelectorAll('.ww-radar-pill').length`
  = **0** at the default national/globe zoom (was **203** pre-fix).
  After two native double-click zooms on the map region: **203**
  (gate renders at zoom ≥ 6 as designed; synthetic DOM dblclick/wheel
  events do not drive MapLibre — native browser clicks were used).
- **Lightning chip**: shows the × dismiss button while unavailable;
  click → chip gone (`[data-lightning-status]` absent).
- **Model source**: chip now renders the short host label via
  `shortSourceLabel` (contract-tested; full URL retained in
  `data-model-source`).
- Browser console: no React/hydration errors introduced by these
  changes (only pre-existing upstream resource 404/502 polls).

## Changes in this commit

- `components/RadarMap.tsx`: zoom-gated tower pills (render gate +
  moveend threshold toggle); dismissible unavailable-lightning chip;
  `shortSourceLabel` for model attribution display.
- `scripts/test-phase26b-experience-preservation.mjs` (+ wiring).
- `docs/phase26b-weatherwise-experience-preservation/experience-preservation-report.md`.
- No new features/panels/products; duplicate-surface items from the
  Phase 26 audit remain classified recommendations, not bundled changes.
