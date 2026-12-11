# Phase 24A — Radar Handoff, Auto-Radar Stability, Lock Mode, FastScan

Live validation in a browser against the production build. Panning was performed
with real mouse drags, which is also the behaviour being audited.

## 1. Radar handoff logic — **WORKING**

Test: search → "KSHV" → pick Shreveport.

| Observation | Result |
| --- | --- |
| Compact card site label follows the selection | **PASS** (`RADAR SITE KSHV`) |
| `LOADING SITE RADAR — First scan fetch for this site takes a few seconds` appears while the new volume loads | **PASS** (chip observed during the transition) |
| Chip clears when tiles from the active source arrive | **PASS** |
| Previous radar is not presented as the new one | **PASS** (Phase 21A ingest notice + Phase 22 template guard) |
| A failing site explains itself rather than blanking | **PASS** (Phase 22 banner, e.g. `RADAR UNAVAILABLE — the upstream Level II source returned 502 for FWS…`) |

Evidence: `docs/screenshots/phase24a/02-radar-handoff.png` (arrived state),
`03-radar-workspace-palettes.png` (chip visible mid-transition).

## 2. Auto radar stability — **PARTIAL**

Two drag tests, `autoRadar: true`, starting at Little Rock, zoom ≈ 7.

| Test | Result |
| --- | --- |
| 24 drags east across AR/MS/TN/OH/PA | **16 different site changes** (KUEX → TMCI → KLSX → KILX → TIDS → TCVG → KILN → TPIT → TIAD → TBWI → KDIX → KOKX → KBOX → TBOS → KCBW) |
| 24 drags: 6 east, 6 west, repeated | **23 site changes**, **0 immediate A→B→A re-flips** |

Reading: the algorithm does not oscillate on camera jitter — that is the good
news, and it means no flip-flop flicker. But when zoomed out, the addressed site
changes on almost every drag. Each change rebuilds the raster source and pays a
frames fetch plus, for a site outside the 4-volume cache, a cold worker decode
(78% of cold cost per Phase 22). Dragging across a continent therefore produces a
continuous stream of ingest chips.

Operational impact: **P0 while panning with auto-radar on**, P2 while parked.

Recommended fix (not implemented — audit phase): hysteresis + settle. Switch only
when the map camera has settled (`moveend`, already the trigger) **and** the
nearest site differs from the current by a meaningful margin, or when the camera
has moved past a threshold since the last switch; re-use the Phase 22 hover
warming so the switch is a cache hit rather than a decode.

## 3. Lock radar mode — **UNAVAILABLE**

There is no explicit "lock current site" control. The only related control is
the Radar Workspace toggle **Auto radar selection** ("Follow the radar nearest
the map center while you pan"). Turning it off stops following the viewport, which
is an implicit lock, but:

- it is not discoverable as a lock (the label is about following, not locking),
- there is no quick toggle in the compact controls or the warning/alert surfaces,
- nothing shows *why* the site stopped changing.

Evidence: `components/RadarWorkspace.tsx` site section (toggle only);
`app/page.tsx` `onAutoRadarSelection` guard (`nearest.site.id === radarSiteRef.current`).

## 4. FastScan user-behaviour — **WORKING**

User expectation: the scan reveal appears when a *new radar scan* arrives, not
when the operator changes something.

| Test | Result |
| --- | --- |
| Product switch (reflectivity → velocity) | **PASS** — `mv-radar-previous` (the reveal's outgoing-scan layer) never appeared across 14 samples (12.6 s of switching) |
| Code gate | **PASS** — `startReveal` requires `hasNewVerifiedScan && sameContext && tileUrl !== prev`; `sameContext` is `product|site|tilt`, so a product/tilt/site change cannot arm it |
| Completion | **PASS** — Phase 22 arrival guard: the reveal ends on a loaded tile for the active template; the timer is a ceiling only |
| Quiet weather | **PASS** — the scan notice fires only when `hasActiveWeather` (warning/emergency/rotation) is true |
| New-scan arm in this session | **NOT OBSERVED** — no new scan was published during the audit window (12Z observed profile and 16Z model profile were current), so a live arm could not be captured; the gate is verified by code and by the negative test above |

Evidence: `docs/screenshots/phase24a/04-product-switch-sources.png`.