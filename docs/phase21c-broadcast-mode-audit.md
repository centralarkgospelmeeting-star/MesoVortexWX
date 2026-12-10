# Phase 21C — Broadcast Mode Audit

Part 8. "Does not significantly change the workstation."

## 1. What actually changed before this phase

Measured against the source and the running app:

| Change | Where | Class |
|---|---|---|
| Base font 18 px, and 10/11 px/xs/sm bumped | `app/globals.css:227-231` | **WORKING** (type only) |
| One box-shadow removed | `globals.css:233` | cosmetic |
| `presenter-mode` hides the footer, the alert location monitor and the settings nav — **only when presenter mode is separately enabled** | `globals.css:235-238` | **WORKING but manual** |
| Overlay profile switches to `broadcast` (warnings on, observations/forecast/satellite/spotters/reports off) | `app/page.tsx:1051` + `lib/overlay-profiles.ts:64` | **WORKING** |
| `BroadcastControls` toolbar appears | `app/page.tsx:2566-2577` | **WORKING** |
| `BroadcastAlertGraphic` full-screen alert | `app/page.tsx:2578-2582` | **WORKING** |

**Classification: PARTIAL.** Type and layer gating were real; the workstation
chrome was untouched — the header (hamburger, basemap pill, brand lockup, search,
5 mode tabs, Expert, 2×/3×/4×, Quad), the footer, and every open panel stayed on
screen. Presenter mode was a second, manual switch.

## 2. What changed this phase (implemented + measured)

Broadcast mode now removes operator chrome from the screen:

```css
.broadcast-mode [data-broadcast-chrome] { display: none !important; }
.broadcast-mode footer { display: none !important; }
```

`data-broadcast-chrome` marks the four header clusters that only an operator
needs: the hamburger, the basemap picker, the brand lockup + search, and the mode
tabs / pane pickers.

Measured live (headless, production build):

```
broadcast mode on:
  [data-broadcast-chrome] elements: 4      hidden: 4
  footer display: none
  map still rendering: yes
  broadcast toolbar present: yes
```

What stays visible by design: the map, the alert rail (a broadcaster wants
warnings on screen), the Broadcast Controls toolbar, the ProductInfoBanner
legend, and any panel the operator opened deliberately.

## 3. Implementation plan for the rest (not built)

| Item | Plan | Risk |
|---|---|---|
| Auto-close open panels on broadcast entry | on entering broadcast mode, close the Settings/Surface/Toolbox/MesoAI/HSI surfaces and remember them for restore | needs a "restore on exit" stack; moderate |
| Broadcast graphics: a full-screen lower-third with the current alert + radar site + clock | reuse `BroadcastAlertGraphic` chrome and the time-display proposal | new component; medium |
| Type scale completeness | `.broadcast-mode` currently leaves `text-[9px]`, `text-[12px]`, `text-base`, `.font-mono` unscaled, so 11 px and 18 px mix on screen | a single `rem`-based scale on the root; low |
| A "clean screen" one-key toggle | hide all map chips + banners while keeping data | low |
| Make presenter mode automatic | entering broadcast already hides chrome; presenter could become a sub-mode that also hides panels | low |