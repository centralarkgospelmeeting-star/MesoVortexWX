# Phase 29B Expert-Mode Overlay Concept (Design Review Only)

## Concept under review
Expert 2-pane: Satellite (visual/IR) + CAPE analysis, with dewpoints
and radar consulted — "Satellite + CAPE + Dewpoints + Radar".

## Feasibility with existing panes (no build in this phase)
- **Satellite pane:** Expert panes already support Satellite mode
  with bird/sector/product per pane ✓ exists today.
- **CAPE pane:** Models mode with a CAPE field — registry has
  READY_NOW CAPE fields (e.g. GDPS_15km_CAPE as WMS). But model
  layers are **latest-run only** (forecast hour not wired,
  Phase 29B S5) — a CAPE pane therefore shows current analysis-time
  CAPE, not a forecast hour. Honest labeling required.
- **Dewpoints:** model dewpoint fields exist in the registry;
  a third pane (Expert 3-pane) could carry Satellite + CAPE +
  Dewpoint, with Radar as the main/single view or a 4th pane.
- **Radar:** Radar pane with SR-V/SR-R per existing pane product
  support ✓.

## Gaps the concept must not paper over
1. **Per-pane overlays don't exist.** Overlay toggles (warnings,
   lightning, counties…) are global per-workspace state shared by
   all panes (Phase 29A memory is per-tab, not per-pane). Overlaying
   warnings on the Satellite pane only — the natural WeatherWise
   expert request — would need per-pane overlay sets (state refactor,
   not a toggle).
2. **Sync:** panes are camera-synced; satellite/model/radar at the
   same location/time is coherent, but model CAPE timestamps are
   latest-run while radar is live — time mismatch must be labeled
   on the CAPE pane (model chip already shows run/F0 after 29B).
3. **Density:** 3–4 panes at once already strains small viewports;
   dewpoint as model WMS layer over terrain is low-contrast in
   bright sun (light basemap) — needs the Phase 27 label-order
   treatment verified per pane.

## Recommendation (design only)
Prototype order if pursued later: (1) documented 3-pane preset
(Satellite | CAPE | Radar) using existing pane modes — zero new
state; (2) per-pane overlay sets as a separate, tested change;
(3) dewpoint as 4th pane or as a toggleable model-field swap on the
CAPE pane. No implementation in Phase 29B.
