# Phase 27 Map Visibility Report

## Finding (before)
Map-first was PARTIAL: measured canvas = **53% of viewport**,
top-nav block = **216px of 587px (37%)** in the test viewport
(510×593). Contributors: always-on product banner strip, top-nav
`py-2`, mode pill row wrapping to **two rows** at narrow widths,
bottom radar card, and overlay panels (drawer/workspace/alerts).

##Audit by surface
- **Top bar / header:** largest fixed consumer. Pill tabs wrap → extra
  ~40px row. Mode indicator (Phase 25A) and alerts pill are worth
  their height (state + warnings-obvious principle).
- **Banner (ProductInfoBanner legend strip):** ~30px, always visible
  even when the operator knows the scale. KEEP (legend honesty) but
  it is fixed cost on every view.
- **Floating controls:** map corner controls + bottom-left "Controls"
  toolbox button + legend chip stack — small, acceptable.
- **Radar card (bottom):** dense and useful (site/product/tilt/
  playback); height is justified, not removable without losing
  map-first quick access.
- **Drawer/workspace/alerts:** overlay panels hide map while open by
  design; stacking bug fixed Phase 26 (mutual exclusivity). Persistent
  alertsOpen pref reopens the alerts panel on load if the operator
  left it open — intentional persistence, but it is the single
  largest map-hider in the test profile. Documented, not changed.

##Improvement implemented (no capability removed)
- Mode pill row is now **single-row horizontally scrollable** at
  narrow widths instead of wrapping (`flex-nowrap overflow-x-auto`,
  `shrink-0` children) — all tabs still reachable in one-line swipe/
  scroll, none hidden behind a menu.
- Top-nav vertical padding `py-2 → py-1.5`; center pill `py-1.5`
  kept, column capped at viewport width.

##Measured after (same viewport, prod browser)
| Metric | Before | After |
|---|---|---|
| Canvas share of viewport | 53% (309px) | **62% (366px)** |
| Top-nav block height | 216px | **159px** (−57px) |

Desktop widths were never wrapping, so the gain there is the padding
reduction only (~4px) — the headline gain is at portrait/tablet
widths where the wrap occurred. No capability was removed: every tab
remains one tap/swipe away in the same pill.

##Remaining (recommendations, not bundled)
- Collapsible legend strip (banner) after first use.
- Portrait bottom-sheet panels instead of side drawers when open.
- Auto-collapse alerts panel on narrow screens unless pinned.
