# Phase 29 WeatherWise Workflow Parity Report

## Why WeatherWise feels cleaner (side-by-side answer)
WeatherWise shows *more* information yet feels cleaner because of
hierarchy, not quantity:
1. **The map owns the viewport edge-to-edge.** Controls are small
   floating pills over the weather; nothing consumes fixed layout
   height, and transparent gaps between pills show weather.
2. **One dominant data layer.** Radar fills the screen; labels/roads
   sit under it legibly (halo), secondary overlays (stations, pills)
   appear only at zooms where they help.
3. **Product switching is surface-level.** Reflectivity/velocity are
   always-visible controls, not behind an expand step.
4. **Chrome is quiet.** Translucent dark pills, thin bottom bar —
   controls recede; saturated color is reserved for weather/warnings.

MesoVortexWX before this phase: full-width solid legend banner,
solid header strip (in-flow until Phase 28, overlay after), bottom
card wider than narrow viewports (buttons clipped), product
favorites hidden until card expansion, station plots drawn at every
zoom (hundreds of red marks at national view).

## Fixes implemented (layout/density/prominence only)

| # | Change | Measured effect |
|---|---|---|
| 1 | Legend banner: full-width strip → floating pill (`w-fit`, rounded-full, /85 bg + blur, margins) | Top strip dominance gone; weather visible right of legend. Nav offset adjusted 29px→38px to match pill+margins. |
| 2 | Header pills translucent (`bg-[#181c22]/85 backdrop-blur-sm`) | Controls recede over bright radar; alerts pill stays solid amber (warnings-obvious) |
| 3 | Bottom card viewport-fit: root `max-w-[calc(100vw-1.5rem)]`, compact bar `max-w-full overflow-x-auto` | Card was 544px wide in a 510px viewport with buttons clipped off-screen; now fits/scrolls within viewport |
| 4 | Quick SR-R / SR-V buttons in compact bar (`data-quick-products`) | Product switch without expanding card (logged L3 in Phase 27B session, deferred then — parity mandate now) |
| 5 | Station plots zoom-gated (<5.5 clears canvas); LSR/spotter report clusters AND spotter position/halo/pulse/trail layers `minzoom: 5.5` | National view no longer buried under hundreds of station/report/spotter marks (live screenshot: red dot field before, clean after); all return on zoom-in |
| 6 | Expanded-card favorite tiles denser: preview h-16→h-9, label min-height removed | More products visible per panel screenful |

## Measured (prod browser, 510×593)
- Canvas share: 94% was already achieved by Phase 28 overlay; banner/
  nav now float with transparent gaps instead of solid bands.
- Bottom card width: 544px (clipped) → fits viewport.
- Station canvas at default zoom: cleared (no marks) vs dense field
  before; returns at zoom ≥5.5.

## Verification
Contract + live checks in `verification.md`.
