# Phase 29 Verification (WeatherWise Workflow Parity)

## Commands (fresh for this commit)

- `npm run typecheck` — **PASS**
- `npm run test:verify` — **PASS** (exit 0), incl.
  `Phase 29 workflow parity: 9 checks passed` and all prior suites.
  Intentional contract updates: `test-phase28-visual-hierarchy`
  (banner pill + translucent pill classes),
  `test-phase4d` (overlay nav class from Phase 28),
  `test-phase27-map-first` (nav padding px-3).
- `npm run build` — **PASS**; production server restarted from this
  build on :3000.

## Measured before/after (prod browser, 510×593)

| Metric | Before | After |
|---|---|---|
| Map canvas share | 94% (Phase 28 overlay) | 94% (unchanged) |
| Legend banner | full-width 510px strip, h29 | floating pill w456 h26, weather visible beside it |
| Bottom card width | 544px (clipped in 510px viewport) | 486px (fits, scrolls internally) |
| Station/report/spotter marks at national zoom | dense red dot field (hundreds) | **none** (zoom-gated <5.5; return on zoom-in) |
| Product switch from collapsed card | expand card first | SR-R/SR-V quick buttons in compact bar (verified: SR-V click switches product) |

Screenshot after: velocity weather fills the viewport edge-to-edge,
translucent pill controls float over it, state/city labels readable,
zero React/hydration errors in console.

## Changes in this commit

- `components/ProductInfoBanner.tsx`: floating pill legend.
- `app/page.tsx`: nav offset 29→38px for pill+margins; translucent
  header pills (`/85` + backdrop-blur).
- `components/WeatherWiseRadarCard.tsx`: viewport-fit card,
  quick SR-R/SR-V buttons, denser favorite tiles (h-16→h-9).
- `components/RadarMap.tsx`: station-plot canvas zoom gate (<5.5);
  report cluster/point/icon + spotter trail/halo/pulse/position
  layers `minzoom: 5.5`.
- `scripts/test-phase29-workflow-parity.mjs` (+ wiring), contract
  updates in 18C-adjacent suites (28/4D/27 as noted), reports here.
- Layout/density/prominence only — no new features/products/datasets.
