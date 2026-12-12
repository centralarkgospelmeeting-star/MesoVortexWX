# Phase 29B Overlay Memory Refinement + Warning Workflow Space

## Per-workspace overlay memory — persisted refinement
Phase 29A added session-scoped per-tab overlay snapshots. Refinement
this phase: snapshots now **persist across reloads**
(`mesovortex_overlay_memory_v1` in localStorage, loaded lazily on
first tab switch, written on every snapshot). Verified semantics
unchanged: Radar OFF → Satellite ON → Radar OFF restored.

Limits (logged, unchanged): Expert panes share the global overlay
states (panes are views, overlay sets are per-workspace by design);
memory is per tab (Radar/Satellite/Outlooks/Models/Composite/…)
from the `tab` state.

## Warning workflow space usage
Measured at the 510×593 test viewport:
- Alert Details default frame was 292×420px = **57% width × 72%
  height** of the viewport before any user resize — the single
  largest map-covering surface in warning workflow, despite the
  mutual-exclusivity fixes (list XOR details).
- Fix: default frame height 420→344px (saved per-session frames
  from user drags are unaffected). Details now defaults to ~58%
  viewport height, leaving the warning polygon + radar visible
  below/around it while reading.
- Alerts list (right rail) + details exclusivity held in live
  re-tests this session (both directions).

## Radar control panel size (carried from 29A audit)
Expanded card panel already trimmed Phase 29A (20rem/54vh);
compact bar viewport-fit Phase 29. No further change this phase.
