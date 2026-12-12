# Phase 29C Point Sounding Workflow

## Before
Paths to a placed sounding: (a) ☰ → Forecaster Workspace (also forced
Expert panes), (b) toolbox sounding tool (open Controls → tool →
click). Minimum 3 clicks, and the entry was buried mid-menu.

## After (implemented)
- **Top-bar Sounding button** (`data-sounding-quick`, next to the
  RADAR mode indicator): one click arms pick mode and opens the panel
  at the map center; one map click places the sounding there.
  Total: **2 clicks to any point** (1 to arm, 1 to place), panel
  rebuilds Skew-T/hodograph/indices in place (existing flow).
- Menu entry (Phase 27A) and Forecaster Workspace remain as
  alternates; the header button is the obvious primary path.
- **Headline indices strip** (`data-sounding-summary`) now sits under
  the trust chip, above the charts: SBCAPE · CIN · LI · LCL · SRH01 ·
  Shear06 · STP at a glance without scrolling past the canvases.
  Full indices grid unchanged below.

## Verification
Live: header button click → panel opens + pick armed; map click
re-points (Phase 27B flow). Contract test asserts button, handler,
and summary strip.
