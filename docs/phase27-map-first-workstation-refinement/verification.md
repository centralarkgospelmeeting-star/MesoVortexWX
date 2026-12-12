# Phase 27 Verification (Map-First Workstation Refinement)

## Commands (fresh for this commit)

- `npm run typecheck` — **PASS**
- `npm run test:verify` — **PASS** (exit 0), incl.
  `Phase 27 map-first refinement: 6 checks passed` and all prior suites.
  Intentional contract updates:
  `test-phase18d` fade 180→400ms;
  `test-phase4d` top-nav padding py-2→py-1.5.
- `npm run build` — **PASS**; production server restarted from this
  build on :3000 (required after every rebuild).

## Measured before/after (prod browser, 510×593 test viewport)

| Metric | Before | After |
|---|---|---|
| Map canvas share of viewport | 53% (309px) | **62% (366px)** |
| Top-nav block height | 216px | **159px** |
| Tower pills at national zoom | (Phase 26B) 203 → 0 | 0 (unchanged) |
| First tile batch window | ~1.5s, 180ms pop-in fade | presentation fade now 400ms |

## Live endpoint verification (SPC hazards)

- `GET /api/spc/outlooks?day=1&hazard=categorical` → ok, "General Thunderstorms Risk"
- `?hazard=tornado` → "2% Tornado Risk"; `wind` → "5% Wind Risk"; `hail` → "5% Hail Risk"
- `?hazard=bogus` → honest 400; `day=3&hazard=tornado` → honest upstream-404 error payload
- Browser console: zero React/hydration errors after changes.

## Changes in this commit

- `app/page.tsx`: single-row scrollable mode pills; tighter top-nav padding.
- `components/RadarMap.tsx`: radar raster below first basemap label layer.
- `lib/radar/render-config.ts`: tile fade 180ms → 400ms.
- `app/api/spc/outlooks/route.ts`: real per-hazard SPC files + validation.
- `scripts/test-phase27-map-first.mjs` (+ wiring), two contract updates,
  reports in this folder.
- No new products/datasets/models/workspaces; adaptive theme is
  proposal-only (see `adaptive-theme-proposal.md`).
