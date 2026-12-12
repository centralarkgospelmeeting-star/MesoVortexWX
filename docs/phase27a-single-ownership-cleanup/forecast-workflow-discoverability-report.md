# Phase 27A Forecast Workflow Discoverability Report

##Question
Can a forecaster quickly discover Point Sounding → Skew-T →
Hodograph without training?

##Before
- The sounding panel only appeared when `analysisPoint` was set.
- The only discoverable menu path was ☰ → "Open Forecaster
  Workspace" (buried at the bottom of a long drawer, among toggles),
  which also forced Expert mode (two panes) on a user who only
  wanted a sounding.
- The toolbox sounding tool existed but required opening the
  Forecaster Toolbox and already knowing the panel concept.
- "Pick point" inside the panel was well labeled (Phase 24B/25A),
  but reaching the panel at all was the friction.

##After (implemented)
- **☰ drawer top: "Point Sounding — Skew-T + Hodograph"**
  (`data-menu-sounding`): sets the analysis point to the current map
  center and closes the drawer. The panel opens in the normal
  single-map view (no Expert panes forced), with the Phase 25A trust
  chip (Observed RAOB + distance / Forecast-model-not-SPC), Pick
  point re-aim, Skew-T canvas, hodograph, and diagnostics.
- Forecaster Workspace remains as the alternate (same point plus
  Expert layout); toolbox tool unchanged.

##Verification
Contract test (menu entry + handler) and live check: click the menu
entry → panel opens at map center with trust chip; Pick point
re-aim verified in Phase 25B flow (unchanged code path).

##Residual
A first-time user still must open ☰ (universal convention). A
dedicated top-bar Sounding button was considered and rejected this
phase: it would grow the header against the Phase 27 map-visibility
gain. Revisit only if menu-open data shows users missing it.
