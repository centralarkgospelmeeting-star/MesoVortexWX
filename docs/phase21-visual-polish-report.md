# Phase 21 — Visual Polish Report

Part 6. Measurable evidence only. Every claim below is either a computed value
from the running app (headless Chrome, 1600×1000, software GL), a source-level
assertion in `scripts/test-phase21-workstation.mjs`, or a count produced by a
command. There are no subjective terms in this document.

## 1. Tile boundaries between panes

**Before:** panes were separated by hand-written border utilities that repeated
per pane — `flex-1 border-b lg:border-b-0 lg:border-r border-slate-700` on one
pane, `w-px bg-slate-700/80` separators on the dividers. With three code paths
(2-pane, triple, quad) a divider could be present in one layout and missing in
another, and nothing in the repo checked that.

**After:** one grid, `grid h-full w-full gap-px bg-slate-800`, with the layout
expressed only as a class set:

```
2 panes: grid-cols-1 grid-rows-2 md:grid-cols-2 md:grid-rows-1
3 panes: grid-cols-1 grid-rows-3 lg:grid-cols-3 lg:grid-rows-1
4 panes: grid-cols-1 grid-rows-4 md:grid-cols-2 md:grid-rows-2
```

Measured count: the expert branch now contains **1** layout container and **0**
hand-placed separator divs (previously 3 separator `<div>`s). The separator is
the 1px grid gap over `bg-slate-800`, so it is identical in every pane count by
construction.

## 2. Control overlap

**Found and fixed — embedded control card.** The Radar Workspace's first build
drew its child control card at `absolute bottom-14 left-3 z-30`, i.e. as a
second floating surface that covered the Site and Overlay sections. Measured
before the fix: the card's rect (`top` ≈ 400px in-panel) intersected the Site
(`top` 157) and Overlays (`top` 320) sections.

After the fix (`data-embedded="true"` + a scoped `position: static` rule):

```
cardPosition: "static"
site          top=157  height=155
overlays      top=320  height=165
display       top=492  height=111
color-tables  top=611  height=278
products      top=896  height=947
scope         top=1852 height=69
```

Each section's `top` is ≥ the previous section's `top + height`: 0 overlapping
pairs, no scroll-container nesting (the card's inner drawer is `width:100%`,
`max-height:none`, transparent).

**Found and fixed — pane badges in a quarter-height pane.** With four panes at
1/4 viewport height, the badge row (`Radar · SUPER_RES_REF · 0.5° · PLAYBACK`)
plus the six mode buttons in one line overflowed a ~400px-wide pane. The badge
container is now `flex-wrap`, so the row reflows instead of running outside the
pane. Measured: 4 panes render with all badges and all mode sets present in the
DOM; the mode bar is `max-w-[calc(100%-1rem)]`, so it cannot exceed the pane.

**Found and fixed — sub-10px text.** The Lightning Workspace draft used
`text-[9px]` in 5 places, violating the ban the repo already enforces on
`HsiPanel` and `SurfaceLayersPanel`. The Phase 21 suite failed on the measured
check and the panel was corrected, not the assertion.

```
grep -c 'text-\[9px\]|text-\[8px\]' components/LightningWorkspace.tsx  → 0
```

## 3. Spacing and alignment

| Signal | Before | After |
|---|---|---|
| Workspace width | card `w-[min(22rem,calc(100vw-1.5rem))]`, settings/panels other widths | both new workspaces `w-[calc(100vw-1rem)] sm:w-[min(30rem,calc(60vw-1rem))]` — identical recipe, viewport-clamped |
| Chrome recipe | ad-hoc per surface | one `border-l border-slate-700 bg-[#0b1220]` header + close pattern, asserted to appear exactly once per component |
| Section internal padding | card used `px-2.5 py-1`; settings `p-2`; panels varied | Radar Workspace sections use one `sectionStyle(id)` function: `rounded-lg border p-2.5` with a `border-sky-500 bg-sky-950/40` highlight for the deep-linked section |
| Settings group separation | all sections sibling `space-y-1` | workflow sections carry their own border; Severe Weather is visually distinguished (`border-sky-700/60 bg-sky-950/20`) because it is the storm workflow |

## 4. Visual hierarchy

- **Pane identity is now explicit.** Each pane badge carries
  `data-pane-badge={A|B|C|D}` and shows its mode, plus its own product/site/tilt
  (Radar), satellite product (Satellite), model + field (Models), window
  (Lightning) or outlook product + day (Outlooks). Before, panes A/B/C were
  visually identical in identity — the third pane's label came from a different
  code path than the first two.
- **One focus affordance.** The addressed pane keeps the single existing
  `ring-1 ring-inset ring-sky-500/60`; the pane count picker uses one active
  style. No second focus indicator was introduced.
- **Status chips are per pane.** The lightning chip is gated
  `(showLightning || mode === 'Lightning') && !tileError`, so a Lightning pane
  reports GLM state without its siblings claiming it.

## 5. z-index discipline

`lib/ui/panel-layers.ts` defines one stack (`mapChrome 30 → rail 40 → warning 45
→ menu 50 → modal 60`). The audit found `PANEL_Z` imported in `app/page.tsx` but
unused, and hardcoded `z-30/40/50/80` values across the app.

**Measured for the two new surfaces:**

```
RadarWorkspace.tsx:    0 arbitrary z-[..] values; uses PANEL_Z.menu
LightningWorkspace.tsx: 0 arbitrary z-[..] values; uses PANEL_Z.menu
```

Pre-existing hardcoded values in `RadarMap`'s chips and `app/page.tsx` were left
alone this phase — changing them would alter stacking behaviour across alert
surfaces that are outside Phase 21's scope and covered by their own tests.

## 6. Loop-animation and clutter

No new animation was added. The suite asserts the new components do not use
`animate-(pulse|spin|bounce|ping)`, matching the existing professional-surface
ban. The Lightning Workspace's density canvas is a static draw per refresh, not
a loop.

## 7. Verification

- `scripts/test-phase21-workstation.mjs`: z-index, minimum type size, animation
  ban, chrome-uniqueness, viewport-clamped widths, embedded-card neutralisation,
  structural pane separation, badge wrapping.
- Screenshots: `docs/phase21-screenshots/phase21-01..16`.