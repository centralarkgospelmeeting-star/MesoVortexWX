# Phase 21 — Radar Workspace Report

Part 1 of the Phase 21 workstation experience redesign. Deliverable: one
unified radar workspace replacing the radar controls that were previously split
across three unrelated surfaces.

## 1. Problem statement (measured before)

`docs/phase18b-radar-workstation-quality-audit.md` recorded the split, and the
Phase 21 exploration audit counted it precisely. Before this phase the same
radar decisions lived in three places:

| Control | Radar control card | Settings | Other |
|---|---|---|---|
| Product / tilt | ✔ | ✘ | — |
| Palette (color table) | ✔ | ✔ (Settings → Palettes) | — |
| `.pal` import | ✘ | ✔ | — |
| Radar opacity | ✔ | ✘ | — |
| Smoothing | ✔ | ✘ | — |
| Clutter filter | ✔ | ✘ | — |
| Range rings | ✔ | ✔ (Settings → Layers) | — |
| Tower pills | ✔ (compact rail ⌖) | ✔ (Settings → Layers) | — |
| Lightning | ✘ | ✔ (Settings → Layers) | lightning panel |
| Auto radar | ✘ | ✔ (Settings → Layers) | — |
| Counties | ✘ | ✔ | — |
| Tile fade | ✘ | ✘ (preference existed, unwired) | — |

Three facts drove the design rather than the aesthetic:

1. `showRadarSites` was a write-only twin of `showRadarPills` — three controls
   wrote both flags and no consumer read the second one (now removed).
2. `radarFade` was persisted as a preference but never passed to the renderer,
   so the "fade" the operator could not see was a setting that could not change
   anything.
3. `WeatherWiseRadarCard` is heavily pinned by 6 existing test suites
   (`test-product-catalog`, `test-tilt-workflow`, `test-rotation-workflow`,
   `test-phase18c`, `test-phase18d`, `test-phase18e`). Reimplementing its
   behaviour instead of reusing it would have been a regression risk with no
   benefit.

## 2. What was built

`components/RadarWorkspace.tsx` — one panel, ordered the way a radar decision is
actually made, with a scope line naming the surface it addresses.

| Section | Contents | Source of truth |
|---|---|---|
| **Site** | Radar ID, radar name, tower visibility, auto radar selection | `RADAR_SITES` entry for `controlSiteId`; `showRadarPills`; `autoRadar` |
| **Products · Tilts · Playback** | the verified `WeatherWiseRadarCard` rendered as a child section | unchanged, existing state |
| **Overlays** | Warnings, Watches, SPC MDs, Lightning, Range Rings, Counties, Spotters | the seven existing boolean layer states |
| **Display** | Radar fade; pointer to where opacity/smoothing/clutter live | `radarFade` |
| **Color Tables** | palette radio list with swatches, per-family honesty labels, Import `.pal`, Export `.pal` | `TILE_PALETTES`, `lib/pal.ts` |
| **Scope** | which pane-mode surface and site the panel addresses | `workspaceMode`, `controlSiteId` |

Two deliberate omissions, stated in the panel itself rather than left silent:

- **SPC Outlooks and ERO are not listed as overlays.** They are outlook products
  rendered in the Outlooks workspace; adding toggles here would have created
  controls that flip a layer the same app draws from a different product
  catalogue. The panel says so in one sentence.
- **Opacity, smoothing and the clutter filter are not duplicated.** They move
  with the product section (inside the reused card) because they are properties
  of how the radar reads, not independent switches.

### Embedded card layout defect found and fixed

The first build rendered the card *inside* the workspace as a second floating
surface: its root is `absolute bottom-14 left-3 z-30`, so it covered the Site and
Overlay sections. Fixed by giving the card an `embedded` flag
(`data-radar-controls-card` / `data-embedded`) and one scoped CSS rule in
`app/globals.css` that neutralises absolute positioning *only* inside
`[data-radar-workspace]`. Measured after the fix (headless, 1600×1000):

```
cardPosition: "static"
site        top=157  height=155
overlays    top=320  height=165
display     top=492  height=111
color-tables top=611 height=278
products    top=896  height=947
scope       top=1852 height=69
```

Every section is strictly below the previous one — no overlap, no double
scrollbars.

## 3. Color tables: Level II vs legacy raster

`lib/radar/tile-palettes.ts` defines four tables; `lib/radar/render-config.ts`
applies a selected table only where the app renders the pixels itself. The
workspace states this per palette instead of letting the operator assume:

- **Applied by the Level II renderer** — shown for `super_res_ref`,
  `super_res_vel`, `phi` with the matching family.
- **Legacy raster palette** — shown for every other case: the upstream IEM tiles
  carry their own colours, so the table is not applied to the current product.

Import/export uses the existing `parsePal` / `exportPal` codec, and the import
status string is honest about the limit: the palette is parsed and previewed,
and custom-palette mapping to raster tiles is *not* yet applied.

## 4. Radar fade actually reaches the renderer

`getRadarRasterRenderConfig` gained a `radarFade` parameter; `RadarMap` reads it
through a ref at tile-config time (both call sites) so toggling it cannot
restart the tile pipeline. `radarFade === false` yields
`rasterFadeDuration: 0` — a hard tile swap, not a shorter animation. The
preference is persisted with the rest of `UserPrefs` and validated on load.

## 5. Verification

- `npx tsc --noEmit` — clean.
- `scripts/test-phase21-workstation.mjs` — the Radar Workspace block asserts the
  seven sections, the reuse (not reimplementation) of the verified card, the two
  honesty notes, the Level II/legacy labelling, and that the fade preference
  reaches both call sites.
- Live check (headless, port 3000): the panel opens from the menu entry
  `data-menu-radar-workspace`, Site reads `LZK`, all seven overlay toggles
  render with the correct checked state, four palettes render with 50 swatches,
  Import/Export are present.
- Screenshots: `docs/phase21-screenshots/phase21-01..04`.

## 6. Known limits

- The workspace is mounted for the single view (`!quadMode && !expertMode`). In
  paned layouts the control bar addresses the active pane and the panes carry
  their own mode/product pickers; a paned layout with a *fourth* full workspace
  drawer would cover the panes it is meant to configure. Documented in the
  Expert Mode 2.0 report.
- `.pal` import previews and names the table; it does not yet remap raster tile
  colours. Stated in the UI and unchanged from before this phase.