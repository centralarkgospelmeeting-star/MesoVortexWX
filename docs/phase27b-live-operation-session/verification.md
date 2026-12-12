# Phase 27B Verification (Live Operation Session Fixes)

## Commands (fresh for this commit)

- `npm run typecheck` — **PASS**
- `npm run test:verify` — **PASS** (exit 0), incl.
  `Phase 27B live session fixes: 7 checks passed` and all prior suites
  (27A Fast Scan contract updated to the intentional quick-toggle mirror).
- `npm run build` — **PASS**; production server restarted from this
  build on :3000 afterwards.

## Session method

Operated the prod workstation through a live-weather session
(384–434 active alerts): alerts list → Special Marine Warning
(Houston/Galveston) → velocity scan → sounding observed+forecast at
the point → SPC Outlooks → search jump to Oklahoma City (KTLX).
Friction logged verbatim in `session-log.md` (L1–L8); only logged
items were fixed.

## Live re-verification (post-fix build)

- **L1 dedupe**: alerts list — Heavy Freezing Spray rows 15 → 2,
  badge "×7 zones", real areaDesc subtitle ("Wales to Cape
  Thompson…"). Total/counts unchanged in headers.
- **L2 select-closes-list**: clicking Special Marine Warning →
  alerts list closed, Alert Details open.
- **L4 Fast Scan**: card chip OFF → click → **ON** within one click
  from expanded card; FASTSCAN map chip appears. Workspace Display
  toggle mirrors the same state.
- **L7 hazard picker**: Outlooks tab → Tornado button click fires
  `/api/spc/outlooks?day=1&hazard=tornado`; SPC chip updates.
- **L8 chip stack**: SPC chip y386–411, lightning chip y417+ —
  disjoint (single column container).
- Browser console: zero React/hydration errors throughout.

## Changes in this commit

- `components/WeatherWiseAlertsPanel.tsx` — dedupe + ×N zones + areaDesc.
- `app/page.tsx` — select-closes-list (pinned respected); `spcHazard`
  state/paneProps/card wiring; Fast Scan toggle passed to card.
- `components/WeatherWiseRadarCard.tsx` — Fast Scan quick-toggle chip;
  SPC hazard button row + Day-3 note.
- `components/RadarMap.tsx` — `spcHazard` prop + outlook fetch param;
  bottom-left chip stack container.
- `scripts/test-phase27b-live-session.mjs` (+ wiring),
  `scripts/test-phase27a-single-ownership.mjs` (Fast Scan mirror update),
  reports in this folder.
- No new products/datasets/workspaces; logged-but-unfixed items
  (L3 collapsed-card discoverability, L5 hodograph density,
  L6 hourly forecast granularity) recorded in `session-log.md`.

## Session 2 (continued operation, same phase)

Reproduced and corrected, live-verified on the rebuilt server:

- **S1 Fairbanks determination**: raw feed = 15 genuinely distinct
  marine-zone alerts (2 issuances). Presentation fix verified:
  2 grouped rows, "×7 zones", subtitle lists zones
  ("Sledge Island to Wales out to 15 NM · … greater than 15 NM
  +5 more zones").
- **S2 reverse stacking**: select → details only; reopen list →
  details closed (both directions exclusive unless pinned).
- **S3 duplicate frames**: fresh load frames requests 3 → **1**
  (single-flight guard). Logged cases: KJGX super_res_vel @0.5°
  globe zoom, warm server; cold SR tile decode ~4s (upstream cost,
  labeled in loading chip).
- **S4 readability**: halo widened (dark 1→1.6); running list in
  `session-2-log.md` (saturated cores + national-zoom label drops
  logged, no further change).
- **S5 forecast hour**: found chip rendering "FLatest run (F0)"
  double-prefix from this session's provenance change — fixed to
  type-aware display. Live: chip "Latest run (F0)", hour select
  disabled with "Not wired for this layer" note.

Commands: typecheck PASS, test:verify PASS (incl. session-2 suite,
7 checks), build PASS, server restarted from this build.

## Session 3 (Phase 28A live weather polish)

Live-verified on the rebuilt server:
- **A1**: selecting a warning shows details expanded by default
  ("Event type" rows visible, Hide details button) — no extra click.
- **A2**: Outlooks header toolbar shows Cat/Tornado/Wind/Hail pills
  without expanding the card; Tornado click fires
  `/api/spc/outlooks?day=1&hazard=tornado`.
- **A3**: lightning chip single-line truncated (full text in title).
- **A6 service worker**: found during verification — SW-controlled tab
  ran the previous build after a restart window (hazard buttons
  absent until hard reload). Root cause: static `v1` cache name never
  bumped across deploys. Fixed: `mesovortexwx-shell-v2`;
  `GET /service-worker.js` on the new server serves v2.
- Commands: typecheck PASS, test:verify PASS (28A suite: 6 checks),
  build PASS, server restarted from this build.
