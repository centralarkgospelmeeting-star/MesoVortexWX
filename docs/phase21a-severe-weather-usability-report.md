# Phase 21A — Severe Weather Usability Report

Part 8. "Why might a user still choose WeatherWise during a live severe weather
event?" — answered as a ranked list of remaining workflow issues, evidence only.

## 1. Why someone would still choose it (strengths, measured)

| Strength | Evidence |
|---|---|
| One radar workspace, workflow-ordered, no split controls | Phase 21: 7 sections in one surface; live-verified section stack with 0 overlaps |
| Level II rendering the app owns, so palettes, all four tilts and super-resolution are operator-selectable | Phase 21A: 4 tilts return distinct data (2322/471/128/3 opaque pixels) |
| Honest data provenance everywhere | `LIVE ONLY`, `DATA UNAVAILABLE - GLM parser/runtime not available`, "Verified 3-D radar rendering is UNAVAILABLE" all observed live this phase |
| Alert → radar is now one chain | Phase 21A: click → center → select → **radar activated** → product → details, verified |
| 4-pane expert layouts with per-pane independence | verified `paneModes: [Radar, Radar, Satellite, Lightning]` |
| Fast layer toggles, fast state-only changes | 36–59 ms measured |

## 2. Remaining issues, ranked

### P0 — blocks a live event

| # | Issue | Evidence |
|---|---|---|
| 1 | **~6–8 s before radar appears for a newly activated site.** Click a warning in a county you are not already on and the map moves instantly while the radar is blank/stale for 8.3 s. | measured: first new-site tile at 8.3 s; cold tile API 6.6–7.9 s |
| 2 | **The 6 s cost returns every 45 s** (volume cache TTL), so it is not a one-time cost — it recurs whenever the operator pauses. | measured: KSHV 5.98 s → warm 1.49 s → (after 45 s) 5.85 s |
| 3 | **FastScan reveal is time-based, not arrival-based**: a fixed 6 s sweep that can end before the new scan lands, so the operator cannot tell "scan ingested" from "still loading". | `FASTSCAN_REVEAL_MS = 6000` with no `sourcedata` subscription |

### P1 — costs seconds to minutes during an event

| # | Issue | Evidence |
|---|---|---|
| 4 | **No radar timeline step forward/backward.** Only play/pause; `loopPauseMs` and `playbackSpeed` have no UI. | Phase 21 control-surface audit; frames API is authoritative about loop availability |
| 5 | **Legacy products silently collapse to one tilt** (IEM 503s the higher tilts) and the only hint is a struck-through number. | measured: `ref` 0.9/1.3/1.8 → HTTP 503; upgrade button now offered (implemented) |
| 6 | **Cold load waterfall 8 s** — every panel's feed is fetched on mount, so the first warning jump competes with 48 tiles and 6 APIs. | measured network settle 8020 ms |
| 7 | **The dark header band costs 9% of the viewport** at 1600×1000 and is never out of the way. | 56 px × 1600 px measured; header review proposes retraction |
| 8 | **No clock.** Zulu is only visible inside a FastScan chip; local time is absent. | time-display proposal |

### P2 — polish

| # | Issue | Evidence |
|---|---|---|
| 9 | Alert centering moves every pane's camera in paned layouts (shared sync group); only the addressed pane's radar follows. | `syncGroup` shared by all expert panes |
| 10 | `siteName` is passed to the radar card at two mounts and rendered nowhere. | Phase 21 audit, still open |
| 11 | Orphaned components (`SynchronizedQuadView` etc.) are cited as capability evidence while nothing imports them. | Phase 21 audit §4 |
| 12 | GLM is unavailable in this deployment, so lightning is a panel of honest "DATA UNAVAILABLE" text. | Phase 21A live run |

## 3. Net answer

A user would still choose WeatherWise during a live severe event for the radar
itself (Level II rendering, super-resolution, all four tilts, one workspace) and
for honest provenance. What would make them leave is time: P0 alone costs 8 s per
site change and 6 s every 45 s. The P0 fixes are all in one place — the Level II
volume cache in `lib/radar/level2-polar.ts` (TTL, index caching, warm-on-intent) —
which is why the responsiveness audit ranks them first.