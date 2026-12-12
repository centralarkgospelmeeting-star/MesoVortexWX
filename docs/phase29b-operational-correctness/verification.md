# Phase 29B Verification (Operational Correctness)

## Commands (fresh for this commit)

- `npm run typecheck` — **PASS**
- `npm run test:verify` — **PASS** (exit 0), incl.
  `Phase 29B operational correctness: 8 checks passed` and all prior
  suites (29A overlay assertion updated for the non-null ref).
- `npm run build` — **PASS**; production server restarted from this
  build on :3000.

## Independent numeric cross-check (forecast parameters)

Python re-implementation (textbook definitions) vs lib, same RAOBs:

| Case | Metric | Independent | Lib (before) | Lib (after fix) |
|---|---|---|---|---|
| KOUN 2026-06-10 | shear06 | 25kt | 13kt (3–6km) | **25kt** |
| | SRH01/03/06 | 90/187/211 m²/s² | 185/325/342 (kt²) | **90/190/215** |
| | Bunkers motion | 252°@11kt | 207°@20kt | **254°@11kt** |
| KAPX 2026-07-15 | shear06 | 39kt | 6kt | **39kt** |
| | SRH01 | 96 m²/s² | 74 (kt²) | **98** |
| KOUN 2026-07-15 | shear06 | 2kt | 6kt | **2kt** |

## Live verification (prod browser, this build)

- Hodograph screenshot: ground + storm-relative traces limited to
  0–6 km, ring labels + cardinals visible, storm-motion point;
  caption "Storm motion 289° / 33 kt" (new Bunkers), Shear 0–6km 34.
- Skew-T: sloped isotherm grid + log-P spacing (Phase 29A fix held).
- Overlay memory: `mesovortex_overlay_memory_v1` in localStorage with
  per-tab snapshots (Radar/Satellite) after tab switches.
- Warning details default frame height 344px (was 420px).
- Zero React/hydration errors.

## Changes in this commit

- `lib/sounding/analysis.ts`: true 0–6km bulk shear; Bunkers layer-mean
  (500m sampling) + 7.5 m/s deviant; SRH kt²→m²/s² conversion;
  SRH sampling 1km→250m steps.
- `components/sounding/AtmosphericAnalysisPanel.tsx`: hodograph
  0–6km filter, ring/cardinal labels, storm-motion marker.
- `app/page.tsx`: overlay memory persisted to localStorage.
- `components/AlertDetailsPanel.tsx`: default height 420→344px.
- `scripts/test-phase29b-operational-correctness.mjs` (+ wiring),
  `test-phase29a` ref assertion update, reports in this folder.
- Expert-mode overlay concept is design-only
  (`expert-mode-overlay-concept.md`); no new datasets/products/AI/3D.
