# Phase 25B Live Operation Bug Hunt Report

Method: operated the workstation in a real browser (prod :3000) through
menu → Radar Workspace, product/site state, lock/auto toggles, FastScan,
palette storage, and the sounding pick-point flow; measured with
Resource Timing and direct endpoint checks. Only reproduced problems
were fixed. No new products/datasets/satellites/AI/workspaces.

---

## B1 — Stranded on an unavailable product (dead-end error banner)

- **Expected:** If the selected product/moment is not produced by the
  current radar (e.g. SR velocity at KJGX, 0.5°), the operator gets a
  clear one-step recovery and can see radar again immediately.
- **Actual:** Permanent "DATA UNAVAILABLE — SR_VEL is not present in the
  0.5° scan for KJGX" banner with only a dismiss (×) button; it also
  overlapped the Radar Workspace SITE controls. Reproduced live at load
  (persisted site KJGX + `super_res_vel`) and by endpoint:
  `GET /api/radar/level2-tile?site=KJGX&product=sr_vel` → 502
  "SR_VEL is not present…", while `sr_ref` → 200.
- **Root cause:** Tiles correctly report the missing moment, but the
  banner offered no action; returning to a working product required
  hunting through the workspace product list while the banner covered
  part of it.
- **Fix:** Banner gains a recovery button (`data-tile-error-recover`):
  SR velocity → **Use Super-Res Reflectivity**; SR reflectivity →
  **Use Base Reflectivity** (`onRecoverProduct` → `selectRadarProduct`
  in `app/page.tsx`; button in `components/RadarMap.tsx`). Automatic
  silent product switching was rejected (would mask real outages and
  flip-flop); one explicit click is the safe recovery.
- **Verification:** contract test asserts button/prop wiring; live
  browser re-test after rebuild (seed KJGX + super_res_vel → banner
  button present → click → SR-ref tiles load, banner gone).

## B2 — Palette of `ref` silently overrode `super_res_ref`

- **Expected:** A product uses its own saved palette assignment;
  equivalent-product sync (Phase 25A) is only a fallback.
- **Actual:** With stored `{ref:'br', super_res_ref:'nws'}` and product
  `super_res_ref`, requests used `palette=br` — the peer checked first
  in group order won.
- **Root cause:** Two layers. (1) `effectiveColorTable` scanned the
  equivalence group in fixed group order (`ref` first) instead of
  current-product-first. (2) Deeper: `paneProps.colorTable` passed the
  **global** `colorTable` to every `RadarMap`, so the map ignored
  per-product assignments entirely (found on live re-test: SR-ref
  frames still carried `palette=br` after fix (1) alone).
- **Fix:** Read order is now `[currentProduct, ...peers]`
  (`paletteReadOrder`); writes still sync the whole group; and
  `paneProps` now passes `colorTable: effectiveColorTable` so tiles
  render the assignment the UI shows.
- **Verification:** contract test (current-first order + paneProps
  effective table); live re-test with seeded storage (frames/tile URLs
  must carry `palette=nws` for SR-ref).

## B3 — Sounding station distance never displayed

- **Expected:** Provenance and the Phase 25A trust chip show how far the
  RAOB station is from the clicked point ("224 km from point") so the
  operator can judge representativeness.
- **Actual:** Distance absent in both places despite the API returning
  it. Reproduced live: panel showed "Station: KLBF · observed …" with
  no distance; `GET /api/sounding/nearest` returns `"distanceKm":224`.
- **Root cause:** Field-name mismatch — route returns `distanceKm`,
  panel only read `data.stationDistanceKm`
  (`AtmosphericAnalysisPanel.tsx`), which never exists.
- **Fix:** Panel accepts `distanceKm` first, then legacy
  `stationDistanceKm`.
- **Verification:** contract test; live re-test (panel provenance/trust
  chip show km-from-point).

## B4 — Fast Scan toggle vanishes in Forecaster/Expert mode

- **Expected:** Fast Scan is controllable wherever radar display is
  configured (Radar Workspace included).
- **Actual:** The only toggle lived on the main-view radar card; in
  Forecaster/Expert workspace it was absent from the DOM, so an operator
  working there could not enable/verify Fast Scan without switching
  views. Reproduced: no "Fast Scan" label in expert mode; present again
  after closing it.
- **Root cause:** Workspace (which replaces the card in those modes)
  never received the Fast Scan state/props.
- **Fix:** Optional `showFastScan`/`onShowFastScan` plumbed into
  `RadarWorkspace` Display section (same toggle semantics/hint as the
  card); rendered only when provided.
- **Verification:** contract test; live check that the workspace shows
  the toggle and the indicator/chip reacts.

## Checked and working (no fix applied)

- Lock/Auto toggles: MANUAL → AUTO → LOCKED transitions and
  auto-disabled-while-locked verified live; top-bar indicator correct.
- Pick-point sounding: armed via panel, map click re-pointed
  (39.828,-98.579 → 40.420,-96.278; station KLBF → KOAX), panel stayed
  put. Slow first SR tile was addressed structurally in Phase 25A
  (`style.load` start); cold tile decode (~4 s) remains an upstream
  Level II cost, now labeled in the loading chip.
- Fast Scan polling/chip in main view: 10 s poll, honest
  "LIVE ONLY · NO VERIFIED SCAN TIME" when upstream lacks a verified
  index — behavior correct.

## Verification

See `verification.md` (typecheck / test:verify / build + live re-tests).
