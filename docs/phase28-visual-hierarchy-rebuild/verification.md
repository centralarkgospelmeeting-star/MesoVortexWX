# Phase 28 Verification (Visual Hierarchy Rebuild)

## Commands (fresh for this commit)

- `npm run typecheck` — **PASS**
- `npm run test:verify` — **PASS** (exit 0), incl.
  `Phase 28 visual hierarchy: 6 checks passed` and all prior suites.
  Intentional contract updates: `test-phase4d` (overlay header class),
  `test-phase27-map-first` (nav padding px-4→px-3).
- `npm run build` — **PASS**; production server restarted from this
  build on :3000.

## Measured before/after (prod browser, 510×593 test viewport)

| Metric | Before | After |
|---|---|---|
| Map canvas share | 53% (309px) — 56% in a later profile state | **94% (553px)** |
| Top-nav layout height | 216px in-flow (195px in later profile) | **0px** (absolute overlay, top-[29px]) |
| Banner | 29px in-flow | 29px absolute overlay (/95 bg) |

Post-fix screenshot: weather/model layer fills the viewport
edge-to-edge; header pills float over it with transparent gaps;
state/city labels legible through the layer. Zero React/hydration
errors in console.

## Changes in this commit

- `app/page.tsx`: banner wrapper + top-nav become absolute overlays
  (transparent nav strip); compact paddings (menu 40→32px, logo/
  mode pills py-1).
- `components/ProductInfoBanner.tsx`: `pointer-events-auto` on the
  banner surface over the map.
- `components/WeatherWiseRadarCard.tsx`: bottom compact card py-2→py-1.5.
- `scripts/test-phase28-visual-hierarchy.mjs` (+ wiring), two contract
  updates, reports in this folder.
- Layout/spacing only — no features, products, datasets, or removed
  controls (all header capabilities retained in place).
