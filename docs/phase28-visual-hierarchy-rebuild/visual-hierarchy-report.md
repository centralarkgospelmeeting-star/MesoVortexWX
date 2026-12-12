# Phase 28 Visual Hierarchy Rebuild

## Question
What makes WeatherWise feel weather-first, and MesoVortexWX feel
interface-first?

WeatherWise pattern: the map owns the viewport edge-to-edge; controls
are small floating pills over the weather with transparent gaps;
nothing consumes fixed layout height. MesoVortexWX (before): a solid
29px legend banner + a solid top-nav strip (216px at test viewport)
in document flow, pushing the map into the remaining ~53% of the
screen — the interface literally took the first look.

## Measured before → after (prod browser, 510×593 test viewport)

| Metric | Before (Phase 27) | After (this phase) |
|---|---|---|
| Map canvas share of viewport | 53% (309px) | **94% (553px)** |
| Top-nav block | 216px in-flow solid strip (159px after Phase 27 compaction) | **0px layout height** — absolute overlay at top-[29px], transparent gaps |
| Banner | 29px in-flow strip | 29px absolute overlay strip (/95 opacity), pointer-events only on itself |

## Changes (layout/spacing only — no features)
1. **Header overlays the map**: legend banner wrapper and top-nav are
   now `absolute inset-x-0` over the map container (banner top-0,
   nav top-[29px]). The nav strip's solid background/border were
   removed; pills float with transparent gaps between them, through
   which weather shows. All controls/capabilities unchanged and
   still in the same DOM order.
2. **Compact paddings**: menu button 40px→32px, logo pill and mode
   pills `py-1.5→py-1`, nav padding `py-2→py-1.5` (Phase 27).
3. **Radar panel density**: bottom compact card `py-2→py-1.5`.
4. Mode pills remain single-row scrollable at narrow widths
   (Phase 27), now overlaying instead of wrapping into layout.

## Roads/cities
Unchanged layer order from Phase 27 (radar below labels); with the
header no longer consuming layout height, labels have the full map
height to render in. Post-fix screenshot (Models layer over CONUS):
state/city labels legible through the layer, controls float above.

## Risks / notes
- Overlay header covers the top ~180px of map at narrow widths
  (pills only — gaps are transparent). At desktop widths the pill
  rows are one line (~60px incl. banner).
- Alerts panel anchor is measured from the alerts button at runtime
  (`getBoundingClientRect`), so overlay positioning does not break
  its placement (verified live in Phase 26C/27B flows).
- Broadcast/presenter modes use the same header DOM and inherit the
  overlay unchanged.

## Verification
`verification.md` + contract test
`scripts/test-phase28-visual-hierarchy.mjs`.
