# Phase 21D — Severe Weather Decision Report

Part 10. Would a user choose MesoVortexWX over WeatherWise during a live severe
weather event?

## 1. Measured workflow timings (production build, warm session)

| Step | Phase 21A | Phase 21D |
|---|---|---|
| Click warning (handler) | 2.9 ms | 2.9 ms |
| Warning details open | 240 ms | 240 ms |
| Camera landed | 0.9 s | 0.9 s |
| Activate the radar for that warning (repeat site) | 8.3 s | **0.009 s** (cache hit) |
| Activate the radar for a *new* site | 8.3 s | **2.9–10 s** (decode, off-thread, no freeze) |
| Switch product | 2.9 s | **0.13 s** |
| Change tilt | ~1.5 s | **~0.1 s** |
| Open the Lightning Workspace | 0.2 s | 0.2 s |
| Open MesoAI | > 110 s (froze the app) | **10.9 s** (app stays responsive) |
| Return to radar | instant | instant |

## 2. Verdict

**Yes for the radar workflow** — because every *repeat* action a forecaster
performs during an event is now instant, and Level II super-resolution plus the
single Radar Workspace are the reason to be here in the first place.

**Not yet for the first-contact case** — a site the operator has not opened in
this session still costs 3–10 s of waiting, and MesoAI still costs ~11 s.

## 3. Remaining blockers, classified

### P0

| # | Blocker | Evidence |
|---|---|---|
| 1 | A cold site's decode is 5–8 s of waiting before the first tile (server responsive, but the operator waits) | cold first tile 2.9–10 s; decode 4.9–8.1 s |
| 2 | MesoAI still costs ~11 s, with ~7 s of it CPU on the request thread | measured: `/` 7.2 s while the analysis runs |
| 3 | A site whose Level II fetch fails clears the radar with no explanation | Empty State Audit §2 |

### P1

| # | Blocker | Evidence |
|---|---|---|
| 4 | The camera fly makes the browser request ~15–48 tiles that all wait on the same decode | radar-switch timeline |
| 5 | The tilt probe runs after the site is displayed (0.5–3 s) | Radar Responsiveness Report §2 |
| 6 | 19 `DATA UNAVAILABLE` index chips in the sounding panel read as noise | Control Density Report §4 |
| 7 | No step forward/backward on the radar timeline | Phase 21A control-surface audit |

### P2

| # | Blocker | Evidence |
|---|---|---|
| 8 | The header band costs 5.6 % of the viewport and never retracts | Weight Reduction Report |
| 9 | The reflectivity strip is a 24 px full-width bar | same |
| 10 | Four inert placeholder boxes in the Forecast Workspace | Control Density Report §2 |

## 4. What this phase bought, in one line

The two things that used to make a forecaster leave — a frozen workstation and
an 8 s blank wait after every action — are both gone; what is left is one honest
5–8 s wait the first time a site is opened, and ~11 s if the operator asks for an
AI analysis.