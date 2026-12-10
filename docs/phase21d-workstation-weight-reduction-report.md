# Phase 21D — Workstation Weight Reduction Report

Part 9. Still feels top-heavy.

## 1. Measured viewport weight

At 1600×1000, headless, production build:

| Element | Position | Size |
|---|---|---|
| Top nav (`data-top-nav`) | full width, top | 56 px → **5.6 %** of the viewport |
| ProductInfoBanner / scale strip | under the nav | ~24 px |
| Map chips | `top-16`–`top-28`, `bottom-24`–`bottom-40` | 10 separate absolutely-positioned chips |
| Radar control card | bottom-left | ~90 px |
| Footer | bottom | ~24 px (now hidden in broadcast mode) |

So the top band is the nav **plus** the banner, and the header's centre competes
with the left brand cluster and the right search/alerts cluster.

## 2. Audit by surface

| Surface | Space recoverable | Verdict |
|---|---|---|
| **Header mode tabs** | none without losing the single home for workspace switching | **KEEP** — Phase 21 measured what split controls cost |
| **Hamburger** | 40×40 button; the drawer is now 15 items / 4 groups (was 17 / 5) | **KEEP (simplified in Phase 21C)** |
| **Workspace launcher** | the drawer is shorter; Radar and Lightning also live in the header status line and top tabs | **KEEP** |
| **Floating controls** (Radar/Lightning Workspaces) | already map-attached right-edge panels — the correct pattern | **KEEP** |
| **Radar controls** | the expanded card duplicates the Radar Workspace, which owns the state | **MERGE (already done: the workspace reuses the card)** |
| **Scale strip** | 24 px full-width coloured bar that could be a map-corner chip | **MOVE (recommended)** |
| **Footer** | hidden in broadcast/presenter mode; 24 px otherwise | **KEEP** |

## 3. Implemented this phase

- **Broadcast mode now removes operator chrome** (`data-broadcast-chrome` across
  the menu, basemap picker, brand lockup + search, mode tabs and pane pickers)
  **and the footer**. Measured live: 4/4 chrome clusters hidden, footer
  `display: none`, map still rendering, broadcast toolbar present. Before this
  phase broadcast mode was font-size CSS only.
- The Phase 21C menu simplification (17 → 15 items) is the other measurable
  reduction.

## 4. Recommendation, ordered by payoff

1. **Auto-retract the top nav on map interaction** — hide while panning/zooming,
   restore on top-edge hover or `Escape`. Frees 5.6 % exactly when the operator
   is working the map, with no discoverability loss.
2. **Move the reflectivity scale into the map corner**, beside the existing
   status chips, so the top band stops being a full-width coloured strip.
3. **Make the header translucent** (`bg-[#050a12]/85` + blur) instead of opaque.
4. Keep the Radar and Lightning Workspaces as right-edge panels — they already
   are "controls near the use context".