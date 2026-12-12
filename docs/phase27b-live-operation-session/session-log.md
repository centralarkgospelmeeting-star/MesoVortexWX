# Phase 27B Live Operation Session Log

Method: operated the prod workstation in a browser through a live
severe/winter-weather session (384–434 active alerts): alerts →
warning selection → velocity scan → sounding (observed + forecast) →
SPC outlooks → search jump to Oklahoma City. Every friction point was
logged verbatim at the moment it occurred; only logged items were fixed.

| # | Verbatim log | Where | Disposition |
|---|---|---|---|
| L1 | "Why are there 15 identical Heavy Freezing Spray Warning rows?" (measured: 15 rows, 2 unique texts) | Alerts list | **FIXED** — dedupe by event+office+expiry+sent with "×N zones" badge + real areaDesc subtitle (`WeatherWiseAlertsPanel`) |
| L2 | "Why is the alerts list still open covering the radar after I picked a warning?" (+ Alert Details as a second panel to close) | Warning click | **FIXED** — selecting a warning closes the alerts list unless sidebar pinned (panel-stack manager) |
| L3 | "Where is the velocity button?" (favorites hidden until card expanded; close buttons indistinguishable) | Collapsed card | LOGGED — expand affordance (▴) exists; details-card close now reachable via aria-label "Close warning panel". No change bundled beyond L2. |
| L4 | "That took too long — Fast Scan is 3 clicks deep (expand → Settings… → workspace toggle) in a storm." | Fast Scan | **FIXED** — card status chip is again a one-click toggle (`data-fastscan-quick-toggle`); workspace Display mirrors same state for Expert mode. Deliberate deviation from strict single-surface ownership: storm-time access wins; state remains single. |
| L5 | "Why is the hodograph a scribble, and where are the indices?" (dense 148-level plot; indices below fold in tall panel) | Sounding panel | LOGGED — real winds, all levels plotted; indices require panel scroll. No cosmetic rework bundled. |
| L6 | "Why is the forecast sounding valid 2 hours ago?" | Forecast tab | LOGGED — hourly model profile, correctly labeled valid time; no fix (source granularity). |
| L7 | "WeatherWise does this better — I can't show tornado probabilities, only the categorical." | Outlooks tab | **FIXED** — hazard picker (Categorical/Tornado/Wind/Hail) on card Outlooks section, wired to the Phase 27 hazard endpoint; Day-3 note when hazards unavailable upstream. |
| L8 | "Why is the SPC chip writing over the lightning chip?" (measured overlap: SPC chip y346–371 × lightning chip y353–393) | Map chips | **FIXED** — SPC/lightning/FastScan/new-scan chips now stack in one bottom-left column container; overlaps structurally impossible. |

Also worked well (no log): search → KTLX jump with lock bypass by
design; warn→site switch to KHGX; pick-point sounding re-aim;
observed/forecast trust chips; lock/auto indicator transitions.

## Fixes changed files
- `components/WeatherWiseAlertsPanel.tsx` — dedupe + ×N zones + areaDesc.
- `app/page.tsx` — select-closes-list; `spcHazard` state + paneProps +
  card wiring; Fast Scan toggle passed to card again.
- `components/WeatherWiseRadarCard.tsx` — Fast Scan quick toggle chip;
  SPC hazard buttons.
- `components/RadarMap.tsx` — `spcHazard` prop + outlook fetch hazard
  param; bottom-left chip stack container.
- Tests: `scripts/test-phase27b-live-session.mjs`; 27A Fast Scan
  contract updated to the intentional mirror.
