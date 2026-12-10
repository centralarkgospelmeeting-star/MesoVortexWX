# Phase 21A — Header / Floating Pill Design Review

Part 5. User feedback: "Current black header bar reduces visual quality. Floating
controls felt more natural."

## 1. What the current header actually is

`app/page.tsx` renders one persistent `header` element with:

- the MesoVortexWX brand lockup + basemap picker pill,
- the search button,
- the workspace mode tabs (`Radar / Composite / Satellite / Outlooks / Models /
  Expert / 2× 3× 4× / Quad`),
- the alert count pill.

Colour: `bg-[#050a12]`-class dark bar across the full width, ~56 px tall, with a
reflection scale strip above it. Panels then anchor *below* it (top bar) and
*inside* the map area (left column, bottom bar), so the header is the single
element everything else avoids.

## 2. Measured pros and cons

### Current dark header bar

| Pros (measured) | Cons (measured) |
|---|---|
| One place for mode switching: 1 button to reach any of 13 workspace controls | Occupies the full width at all zooms and both basemaps; no map mode puts it away |
| Survives every layout: single view, expert 2/3/4 panes, quad — panes never cover it | Covers ~56 px × 1600 px = ~90,000 px² of viewport at 1600×1000 (9% of the screen) |
| Alert count always visible (measured: `352 alerts` pill renders on load) | Sits between the map and the sky at the top of a satellite basemap; a hard dark band across imagery |
| Tested: `data-top-nav="true"` and `isolate` are asserted by `scripts/test-phase4d.mjs` | Competes with the second control cluster at the same left position (alert rail opens under it) |
| Focus order is stable and keyboard-reachable | Mode tabs are the only always-visible item; everything else is a drawer click away |

### Floating pills (the alternative)

| Pros | Cons |
|---|---|
| Map imagery stays continuous; controls read as instruments over the data | No guaranteed non-overlap region: the map already runs 10+ absolutely-positioned chips (`z-30`–`z-50`) that would collide with floating controls |
| Per-workspace control sets: an Outlooks pane needs outlook controls, a Lightning pane does not | Mode switching loses its single home — the exact split-control problem Phase 21 fixed for radar |
| Natural fit for the pane model: each pane could own its own pill row | Screen readers and keyboard users lose a predictable landmark (the current `header` is a real landmark) |
| Scales down: pills wrap instead of squeezing | Two-surfaces risk: pills over map *and* the left column drawer = three homes again |

## 3. Recommendation

**Keep the header as the single home for mode switching; make it lighter and
let it retract.** Concretely, in priority order (all measurable):

1. **Reduce the band's visual weight without moving it.** A translucent
   (`bg-[#050a12]/85` + blur) bar over imagery instead of an opaque one, and drop
   the reflectivity scale strip to a hover/first-load reveal. Same layout, same
   tests, less black.
2. **Auto-retract on map interaction.** Hide the header while the operator pans
   or zooms (and for 3 s after), restore on `mouseenter` at the top edge or on
   `Escape`. This is the "floating" feel without losing the landmark. Measurable
   target: header covers 0% of the viewport while dragging, and returns in
   < 200 ms.
3. **Move the reflectivity scale into the map corner** next to the other status
   chips (`z-30` band) so the top strip stops being a full-width coloured bar.
4. **Do not** convert the mode tabs into floating pills: the tab row is the one
   control whose position must never move, and Phase 21's audit showed split
   control surfaces are the main source of workflow friction.

## 4. What this would not fix

The left column drawer and the bottom radar control card remain separate
surfaces. A floating-pill redesign would not merge them either; Phase 21's Radar
Workspace already merged the radar half, and the alert rail's home is Alert
Settings.