# Phase 27A Workspace Entry Audit

Question: can every major workflow be reached from one obvious entry
point? OWNER = only editor. ENTRY POINT = the one obvious path.
ALTERNATE ACCESS = navigation inputs/status (allowed), distinguished
from duplicate editors (removed in this phase).

| Workflow | OWNER | ENTRY POINT | ALTERNATE ACCESS |
|---|---|---|---|
| Radar (site/product/tilt) | Radar Workspace | ☰ → Radar Workspace (also default Radar tab shows map+card) | Tower pills, search, auto-radar (navigation inputs); bottom card readout |
| Forecasting / sounding | Atmospheric Analysis panel | **☰ → Point Sounding — Skew-T + Hodograph** (added this phase) | Forecaster Workspace (sets same point, adds Expert panes); toolbox sounding tool + Pick point |
| Models | Models panel | ☰ → Model data (also Models top tab for viewing layer) | Card status + "Change model…" deep link |
| Observations (surface/METAR/ASOS) | Menu panels (Surface / METAR entries) | ☰ → Observations group | Map layers render when their panel toggles are on |
| Lightning | Lightning panel/workspace | ☰ → Lightning | Workspace overlays toggle (layer visibility); GLM status chip (read-only) |
| Outlooks (SPC/Fire/ERO) | Outlooks tab + panel | Top Outlooks tab; ☰ → Outlooks & SPC | SPC day buttons on card (Outlooks mode) |
| Alerts | Fast Alerts panel | Amber alerts pill (always visible) | Alert Settings (⚙) owns policy; warning click-through navigates map |

## Gaps after this phase
- Lightning has two entry labels (menu panel + workspace overlays
  toggle) but one editor per concern (data panel vs layer visibility)
  — acceptable, documented here so it stays deliberate.
- Observations entry requires opening ☰; no top-tab. Acceptable:
  secondary workflow, one obvious path (Observations group).
- Sounding previously had **no** obvious entry (only via Forecaster
  Workspace toggle) — fixed this phase (see Forecast
  Discoverability Report).
