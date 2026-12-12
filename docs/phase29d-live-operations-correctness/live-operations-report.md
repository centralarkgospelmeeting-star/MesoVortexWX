# Phase 29D Live Operations Correctness Report

Method: multi-site API matrix + live browser operation (alerts,
workspace switching, observations, models). Only reproduced defects
were fixed.

## Radar products (multi-site matrix)
Sites KLZK, KJGX, KTLX, KFFC, KLOT (NEXRAD) + TOKC (TDWR), products
ref/vel/super_res_ref/super_res_vel via frames+tiles, tilts probed:
- All NEXRAD base + SR products WORKING at all five sites.
- TDWR: base REF/VEL WORKING via IEM TZL/TV0 codes; SR honestly
  UNAVAILABLE ("not supported for TDWR site TOKC").
- Tilts: KLZK/KLOT sr_ref 0.5–2.4° all HTTP 200 distinct tiles.
- Max Reflectivity: WORKING by derived design (REF frames →
  client composite; browser-verified in Phase 29A/29B sessions).

## Workspace-aware overlays (verified + persisted)
Radar→Outlooks→Radar and reload persistence verified live this phase
(Outlooks ON restored after reload from `mesovortex_overlay_memory_v1`).

## Panel stacking found & fixed (new)
- Reproduced: menu Surface panel opened while Radar Workspace drawer
  stayed open (both covering the map). Stack manager covered
  alerts/details/drawer but not `openPanel` ↔ `radarWorkspaceOpen`.
- Fix: mutually exclusive both directions + Escape closes workspace
  after menu panels. Verified live after rebuild.

## Observations workflow (reviewed, working)
- Surface panel: 1090/1090 stations plotted; MESONET stations live
  (Wellman, Newell… with obs text). Network-specific advanced
  controls present. Station canvas zoom-gated <5.5 (Phase 29), so
  plots appear at weather zoom as intended.
- No defect reproduced in METAR/mesonet/asos/aviation paths during
  this session (layers toggle via surfaceLayers state; data flows).

## Radar workspace size control
Caps verified: workspace 384px at 510px viewport (75%), expanded
card 20rem/54vh, alerts rail 22rem. No further expansion paths
found; internal content scrolls instead of growing the panel.

## Expert-mode layered concept (design only, carried from 29B/29C)
Prototype preset exists (Satellite|CAPE|Dewpoint|Radar panes).
Layered single-pane blending (satellite under radar) remains
design-only: per-pane overlays don't exist, model panes are
latest-run only. No build this phase per scope.

## Session 4 (continued live operations)
Logged during actual use (Houston marine warning workflow):
- "Why do Schools/Hospitals/Storm track always say DATA UNAVAILABLE?"
  → FIXED: hardcoded rows removed from Alert Details (real computed
  rows remain).
- "Why does the warning panel scroll sideways?" → FIXED:
  overflow-x hidden on panel body + min-w-0 on Row values.
- Tilt workflow re-verified live: SR-V quick button → expand card →
  tilt pills 0.5/0.9/1.3/1.8° → 1.3° click fetched sr_vel tilt=1.3
  tiles, elevation readout updated. (Earlier absence was the
  persisted MaxRef product, which correctly has no tilts.)
- Log only: collapsed bottom bar hides favorites (expand needed);
  details pin button (◆) semantics unclear without tooltip hunt.
