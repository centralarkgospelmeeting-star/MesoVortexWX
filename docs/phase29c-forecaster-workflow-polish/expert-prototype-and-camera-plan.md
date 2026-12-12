# Phase 29C Expert Prototype + Camera Plan

## Expert preset prototype (implemented, existing panes only)
Menu entry **"Expert Preset: Satellite + CAPE + Dewpoint + Radar"**
(`data-menu-expert-preset`): sets 4 expert panes — Satellite |
Models GDPS SBCAPE | Models GDPS Dewpoint | Radar super_res_ref —
using existing pane state (`updateExpertPane`), no new science.
Known limits carried from the Phase 29B design review: overlays are
per-workspace (not per-pane); model panes are latest-run only with
honestly-disabled forecast hour; pane density at small widths is
the operator's tradeoff. Prototype only — refine after real use.

## Camera plan (roadmap only, no implementation)
Priority order (unchanged from Phase 25/26 audits, narrowed):
1. **DOT 511 pilot (one state)** — clearest public terms, highest
   road-weather value (flooding/snow/visibility). Gate: per-state
   ToS review, attribution, link-out fallback where embedding unclear.
2. **Traffic/municipal** — only after the DOT adapter pattern works;
   patchier terms/APIs.
3. **Weather (RWIS/FAA)** — sparse/uneven CONUS coverage; add where
   licensing is clear, same normalized schema.
Tower/private cams remain excluded without explicit licenses.
Status stays `NOT_IMPLEMENTED`; nothing built in this phase.
