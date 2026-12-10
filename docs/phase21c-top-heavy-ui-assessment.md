# Phase 21C — Top-Heavy UI Assessment

Part 9. "The interface feels increasingly top-heavy."

## 1. Measured: how much of the screen is header and header-adjacent

At 1600×1000, headless, production build:

| Element | Position | Size |
|---|---|---|
| Top nav (`data-top-nav`) | full width, top | **56 px tall** → 90,000 px² ≈ **5.6%** of the viewport |
| ProductInfoBanner / scale strip | directly under the nav | ~24 px |
| Panel headers (left rail, right rail, warnings) | below the nav | 28–32 px each |
| Radar control card (bottom bar) | bottom-left | ~90 px |
| Map chips (fastscan, lightning, scan notice, tile error) | `top-16`–`top-28`, `bottom-24`–`bottom-40` | 10 separate absolutely-positioned chips |

So the top of the screen carries the nav **plus** the banner, and the
header/middle band is where three control clusters compete (mode tabs in the
centre, brand + basemap on the left, search + alerts on the right).

## 2. Audit of each surface

| Surface | Could it move closer to use context? | Assessment |
|---|---|---|
| **Header mode tabs** | No — one home for workspace switching is the Phase 21 lesson; moving them per-workspace is the split-control failure | **KEEP** |
| **Hamburger** | Partly — it is a full-height drawer, so it already covers the map; the button itself is 40×40 | **KEEP** |
| **Workspace launcher** (workspace buttons inside the drawer) | Yes — the drawer is now 15 items in 4 groups; the most-used entries (Radar, Lightning) are also one click away in the header status line and the top tabs | **KEEP, simplified** |
| **Floating controls** (workspaces: Radar Workspace, Lightning Workspace) | They are already map-attached right-edge panels — the correct pattern | **KEEP** |
| **Radar controls** (bottom control card) | Yes — they duplicate the Radar Workspace, which is the owner. The card is a *shortcut*, not an owner | **MERGE candidate**: keep the compact rail, drop the expanded drawer's duplicate sections (already the case: the workspace reuses the card) |
| **Settings** | It is a full-height rail, not top-heavy | **KEary** |
| **Footer** (Psalm + credits + install button) | It is 24 px at the bottom and hidden in broadcast/presenter mode | **KEEP** |

## 3. What was reduced this phase

- Menu entries 17 → 15, groups 5 → 4 (the drawer is shorter).
- Settings → Severe: 7 duplicate checkboxes and 2 paragraphs removed; 6 links
  added that go straight to the owning control.
- View status stub (a whole panel of restated header state) removed.
- Dead drawer buttons (MesoAI, Toolbox, HSI) now work instead of doing nothing.

## 4. Recommendation (ordered by measured payoff)

1. **Auto-retract the top nav on map interaction** (the Phase 21A header review's
   top recommendation): hide it while panning/zooming, restore on top-edge hover
   or `Escape`. Frees 5.6 % of the viewport exactly when the operator is working
   the map, with no loss of discoverability.
2. **Move the reflectivity scale strip into the map corner** next to the existing
   status chips, so the top band stops being a full-width coloured bar.
3. **Make the header translucent** (`bg-[#050a12]/85` + blur) instead of opaque.
4. **Do not** convert the mode tabs into floating pills: Phase 21 measured what
   split controls cost, and the tabs are the one element whose position must
   never move.
5. Keep the Radar Workspace / Lightning Workspace as right-edge panels — they are
   already the "controls near the use context" pattern this audit recommends.