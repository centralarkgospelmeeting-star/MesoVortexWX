# Phase 4F — Localhost Operational Review

**Build reviewed:** production build of `ec2b19c` (`Phase 4E: workstation quality audit`)
**URL:** `http://localhost:3000`
**Review date:** 2026-12-01
**Primary viewport:** 1440 × 900, with a second pass at 514 × 587
**Method:** real browser interactions (Chrome DevTools protocol) against the running
production build. No code was changed. Findings below are observations from the
running application, not static code review.

> This phase is audit-only. No fixes are included in this commit. Screenshots are
> evidence, not mockups.

---

## 1. What feels professional

- **Honesty is the strongest part of the product.** Unsupported data reads
  `DATA UNAVAILABLE` instead of a plausible-looking value. Composite sources,
  satellite products, alert fields, and station fields all carry explicit
  availability states.
- **Provenance is visible where it matters.** The composite source list shows
  provider, refresh, latency, scope, and selected state. Alerts show source,
  update time, and auto-refresh cadence. Radar controls expose the exact product
  code and tilt.
- **Alert rows carry real operational fields**: event, WFO, severity, urgency,
  certainty, area, issue time, expiry, and remaining time.
- **The map is the product.** Panels are on demand; there is no fake dashboard
  chrome and no decorative animation.
- **The Phase 4E improvements hold up**: grouped menu, human panel titles,
  Escape hints, one pane-layout owner, one spoken-alert owner, selectable
  composite sources, and two-column overlay grids.
- **Station model legend is correct and explicit**: temperature upper-left, dew
  point lower-left, pressure upper-right, sky cover centre, wind barb, ID
  lower-centre; stale observations are amber/dashed and missing fields are not
  inferred.
- **Alert Settings has a sensible shape**: notification behaviour, collapsed
  categories, test audio, profiles, spoken alerts, custom audio, and a local-only
  storage note.

---

## 2. What feels unfinished

1. **Warning detail is structurally empty.** For both a marine warning and a
   CONUS Flood Warning, the detail card showed:
   `VTEC: Unavailable`, `IMPACTS: DATA UNAVAILABLE`,
   `INSTRUCTIONS: DATA UNAVAILABLE`,
   `FULL NWS WARNING TEXT: DATA UNAVAILABLE`,
   plus unavailable population, schools, hospitals, storm motion, and storm
   track. The alert feed itself carries a description sentence, so the most
   useful text is present upstream but absent from the detail surface.
   Evidence: `11-warning-full-detail.jpg`, `12-warning-detail-bottom.jpg`,
   `27-conus-warning-detail.jpg`.
2. **A blank radar can persist after using Composite.** Selecting a composite
   source leaves the shared product as `COMP_REF`. Reloading restores that
   product into the Radar workspace: the legend reads `COMP_REF`, the bar reads
   “Composite Reflectivity (National N0Q)”, and the map has no single-site
   radar. Clicking the Radar tab silently repairs it to N0B. Expert/Triple also
   displayed `Product "COMP_REF" is unavailable.` from the same state.
   Evidence: `24-radar-invalid-product-on-load.jpg`, `19-expert-mode.jpg`.
3. **Panels do not have a stacking policy.** The Radar/Satellite drawer, the
   Alert Details card, Fast Alerts, Settings, and Observations can all be open
   at once and overlap. The Alert Details card hid the header and first half of
   the Radar and Satellite drawers; Settings sat on top of Fast Alerts.
   Evidence: `03-radar-product-catalog.jpg`, `16-satellite-drawer.jpg`,
   `30-settings-middle.jpg`.
4. **Station selection is a dead end.** Clicking a station in the Observations
   list zooms the map but opens no station card, no highlight, no metadata, and
   no history. At that zoom the plots overlap into unreadable text.
   Evidence: `18-station-selected.jpg`.
5. **HSI can hang forever.** In a timed cold load the panel remained on
   “Loading verified inputs…” for more than 40 seconds, with no timeout,
   retry, or partial-data fallback. In another run it resolved to
   `DATA INCOMPLETE` only after interaction.
6. **The alert feed is enormous and repetitive.** The Fast Alerts list measured
   `scrollHeight = 67,548px` for 381 alerts. Marine-zone warnings appear as one
   row per zone (seven consecutive “Heavy Freezing Spray Warning” rows were
   observed).
7. **Hydration errors on every load.** The production console emitted React
   errors #425, #418, and #423 (six uncaught exceptions in one load), indicating
   server/client text mismatches. Users do not see them, but they point at
   unstable first paint.
8. **Composite mode hides its own controls.** See §3 and §6; the source
   selector is injected into the top navigation and pushes controls off-screen.
9. **Menu actions below the fold are undiscoverable.** The drawer is 1080px tall
   in an 813px viewport, with no visible scrollbar. Broadcast/Tropical/Forecaster
   entries and Credits only appear after scrolling.
10. **Native file input in Settings** (“Choose File / No file chosen”) is
    unstyled and looks unfinished next to the custom controls.

---

## 3. What feels confusing

- **Two “Satellite” controls.** The top-left `Satellite` button switches the
  basemap style; the top navigation `Satellite` switches the workspace. The
  menu separately offers `Dark / Satellite / Light`, and the toolbar also has
  `Custom`. Basemap ownership is split across three places.
- **Two expand affordances.** `Controls ▴` opens the compact bar; a separate
  `▴` opens the full drawer. The same drawer is titled “Radar Controls” /
  “Satellite Controls” and has its own `✕`.
- **Alert audio lives in three places.** Fast Alerts has an off banner with
  `Enable`, a category test row, and `Test tone`; Alert Settings has
  `Restore Default Alert Sounds`, seven test buttons, Spoken Alerts, and custom
  audio. It is not obvious which one is authoritative.
- **Overlay ownership is split four ways**: Settings → Layers, Settings →
  Overlay Profiles by Mode, Settings → Workspace Panels, and the menu’s MAP /
  Show toggles. The settings copy says “Profiles only hide layers; global
  switches remain the outer gate”, but the UI does not show that hierarchy.
- **Stale mode labels.** Triple view still displays
  `Expert Mode · Radar + Satellite · synced pan/zoom`. Quad displays the correct
  `Quad View · 4 panes synced · camera synced`.
- **Global legend vs pane content.** In Quad the top legend still read
  `VISIBLE (CH 02 RED)` while the visible panes were Radar.
- **Two-step warning drill-down.** Clicking an alert opens a separate
  `ALERT DETAILS` card; the useful content requires a second click on
  `Show details`. The card is detached from the list and covers the map.
- **“Open Tropical Mode” vs “Tropical cyclones”**, **“Show Forecaster Toolbox”
  vs “Open Forecaster Workspace”**, and **“Enter Broadcast Workspace”** use
  different verbs and unclear distinctions for overlapping destinations.
- **`0 alerts` while loading** looks identical to a genuine zero-alert day.

---

## 4. What feels unnecessary

- The full **30+ item satellite catalog** (most marked ⛔ or ⚠) is always
  expanded in the satellite drawer. It overwhelms the five usable products.
- **16 per-workspace panel toggles** (Alerts/HSI/MesoAI/Toolbox × four
  workspaces) repeat the same four switches in Settings.
- **Repeated per-pane mode tabs** in Expert/Triple/Quad (`Radar Satellite
  Composite Models` four times) add clutter without adding a per-pane product
  choice.
- **One alert row per marine zone** duplicates the same event text and WFO.
- **Duplicate audio test controls** across Fast Alerts and Alert Settings.
- **The `Show details` step** for a warning that already has a summary.
- **Red numeric badges on every radar site** are not explained anywhere and
  overlap/clip at national zoom; some labels are cut at the viewport edge.
- **The install-app button** floats over the map’s source attribution and the
  bottom control area on every screen.
- **Per-pane attribution boxes** consume roughly 50px of each pane in
  Triple/Quad.

---

## 5. What feels slow

- **Alert population is slow and inconsistent.** Across runs the badge stayed at
  `0 alerts` for several seconds; one timed cold load reached 383 alerts at
  **30.3s**. The panel shows no skeleton or “checking” state, so `0` reads as
  “no alerts”.
- **HSI can stall indefinitely.** One timed load never left
  “Loading verified inputs…” in 40s. The panel has no timeout or failure copy.
- **The alert list is a 67,548px scroll** with only one to two rows visible
  because the filter/audio block occupies ~330px of a 585px panel.
- **Six uncaught hydration errors** on load force React to recover, which can
  delay first interaction and contributes to the “unsettled” feel.
- **96 network responses** on a cold load (map tiles, alerts, HSI inputs), with
  the external `mPING` endpoint returning 502 and OpenFreeMap font 404s.
- **Many workflows need extra clicks**: warning → card → Show details;
  Controls → Expand; Composite → source → Source details (off-screen);
  station row → zoom only.

---

## 6. Specific focus areas

### Composite menu

- The source selector is rendered **inside the top navigation row**. At 1440px
  its flex container measured **1674px** wide starting at x=275. The select
  itself is 432px; the `Composite source details` button lands at **x=1656**,
  completely off-screen.
- The overflow pushes `Expert`, `Triple`, and `Quad` to **x=1733–1936**, also
  off-screen, and removes the alerts badge and Alert Settings gear from view.
  A user in Composite cannot switch layouts or reach alerts without leaving
  Composite.
- Evidence: `14-composite-source-overlap.jpg`,
  `03-radar-product-catalog.jpg` (narrow viewport).

### Alert settings

- The modal is 768 × 765 and contains nine sections in 3,786 characters:
  notification behaviour, categories, test audio, fallback colours, sidebar
  display, notification profiles, spoken alerts, custom audio.
- Only the first two sections are visible without scrolling; `Spoken Alerts`
  and `Custom Audio` are below the fold, with no section navigation.
- `Reset all…` and `Restore Default Alert Sounds` are adjacent but their scopes
  are not stated.
- The page behind the modal still shows the invalid `COMP_REF` product and the
  radar bar, which makes the modal feel detached from a healthy workspace.
- Evidence: `22-alert-settings.jpg`.

### Station plots

- Observations panel: `1071 plotted` vs `OBSERVATIONS 390` in the same header;
  counts changed between runs (1126 / 389).
- Rows show many `DATA UNAVAILABLE` fields, especially pressure for MESONET.
- Two PWS IDs rendered as random strings (`3msli2n5s722r`, `3mremies2t222`),
  which look like broken identifiers rather than station names.
- Clicking a row zooms to a station-dense area; the plots become overlapping
  text along the top edge, and no station detail opens.
- Evidence: `17-observations-panel.jpg`, `18-station-selected.jpg`.

### Warning detail panels

- The detail is a **292 × 420** floating card at top-left, separate from the
  Fast Alerts panel at right. It is not a modal, does not close on Escape, and
  survives workspace changes.
- Content is clipped at “Remaining time” until an inner scroll area is used;
  the scrollbar is not visible.
- For a Flood Warning in Inyo, CA, the map stayed at the national view: there
  is no “zoom to warning” action and no visible polygon highlight.
- Evidence: `12-warning-detail-bottom.jpg`, `27-conus-warning-detail.jpg`.

### Overlay controls

- Four owners: Settings Layers, Settings Overlay Profiles (Radar/Satellite/
  Forecast/Broadcast), Settings Workspace Panels, and the menu MAP/Show toggles.
- The menu’s basemap row (`Dark / Satellite / Light`) duplicates the toolbar’s
  `Satellite / Custom` style buttons.
- Radar site pills gain unexplained red count badges when alerts are loaded.
- Evidence: `06-settings-panel.jpg`, `30-settings-middle.jpg`,
  `29-menu-bottom.jpg`, `04-radar-catalog-clean.jpg`.

### Expert mode

- The Radar Controls drawer opens over the left pane and covers most of it.
- The left pane inherited `COMP_REF` and displayed
  `Product "COMP_REF" is unavailable.` while labelled `RADAR`.
- Pane tabs are repeated per pane; the only product selector is the global
  drawer/bar, so “which pane am I changing?” is ambiguous.
- The attribution boxes are large and white, and the sync claim is only in the
  top pill; no sync control is visible.
- Evidence: `19-expert-mode.jpg`, `20-triple-mode.jpg`, `21-quad-mode.jpg`.

---

## 7. Workflow results

| # | Workflow | Result | Notes |
|---|----------|--------|-------|
| 1 | Radar | Partial | Product/tilt/site work; drawer is hidden behind HSI; product name truncated; composite product can pollute radar state. |
| 2 | Satellite | Partial | Platform/product switch works; Visible at night yields a black map; drawer is dominated by unavailable catalog and is hidden by the Alert Details card. |
| 3 | Composite | Blocked | Source select works, but overflows the nav, hides layout/alerts/settings, and pushes Source details off-screen. |
| 4 | Alerts | Partial | List/filters/sort work; only 1–2 rows visible; duplicates; audio ownership split; detail is a separate card with mostly DATA UNAVAILABLE and no zoom-to. |
| 5 | Observations | Partial | Stations plot; counts disagree; many unavailable fields; no station detail; panel overlaps top-right controls. |
| 6 | Station | Blocked | Row click only zooms; no detail, no highlight; plots collide. |
| 7 | Settings | Partial | All controls exist but form a four-screen wall with no section navigation and duplicated overlay owners. |
| 8 | Expert | Blocked | Invalid product + error toast; drawer covers left pane; repeated tabs; no visible sync control. |
| 9 | Triple | Blocked | Stale “Expert Mode” pill; drawer covers first pane; error toast persists. |
| 10 | Quad | Partial | Four panes render; bottom-left header hidden by drawer; attribution boxes crowd panes; global legend can disagree with pane content. |

---

## 8. Top 20 UX improvements

1. Move the Composite source selector out of the nav (into its own control bar
   or drawer) so Expert/Triple/Quad and the alerts controls never leave the
   viewport.
2. Introduce a panel stack manager: one left slot and one right slot, explicit
   z-order, and opening one panel closes or docks the previous one.
3. Make HSI collapsed by default or dock it; never let it cover the radar or
   satellite drawer.
4. Open warning detail with one click, inside the alert rail, and close it with
   Escape.
5. Add “Zoom to warning” and a visible polygon highlight to warning detail.
6. Prioritise hazard/instructions/full NWS text in the detail; hide empty
   population/schools/hospitals rows unless data exists.
7. Compact the Fast Alerts header: one row of filters, one audio state, 6–8
   visible rows.
8. Remove duplicate audio controls from Fast Alerts; keep one authoritative
   audio panel and link to it.
9. Group alerts by event/VTEC and show “N zones”, instead of one row per zone.
10. Fix default priority so convective/severe warnings outrank routine marine
    products, or add a region filter.
11. Add “only in view” and state/WFO filters to alerts.
12. Replace `0 alerts` during loading with a skeleton or “Checking alerts…”.
13. Add an HSI timeout with partial data, last-checked time, and a retry action.
14. Give Settings a section nav (Workspaces / Display / Alerts / Tools / Export)
    and deep links from related panels.
15. Collapse the 16 per-workspace panel toggles behind a single workspace
    editor.
16. Consolidate basemap controls into one labelled “Basemap” control; remove
    the toolbar/menu duplication.
17. Hide unavailable satellite catalog entries behind a “Show unavailable (24)”
    disclosure.
18. Add a station detail card (all fields, source, age, nearest radar) and a
    selected-station highlight.
19. Add a station search/filter and repair the random PWS identifiers.
20. Replace the per-pane attribution boxes with one global attribution plus an
    optional pane hover label.

---

## 9. Top 10 workflow improvements

1. **Alert triage in one action**: click alert → detail + zoom + polygon
   highlight, without a second “Show details” click.
2. **Warning → radar jump**: “Open this area in Radar/Satellite/Composite” with
   the warning polygon retained.
3. **Region presets**: home WFO/CWA, state, or “only in view” for the alert
   feed.
4. **Station-first inspection**: search a station, click it, see a card, then
   optionally jump the radar to that site.
5. **Per-workspace memory**: preserve product, site, tilt, and overlays
   independently for Radar, Satellite, Composite, and each Expert pane.
6. **Layer presets**: save/restore a named set of overlays and basemap.
7. **Keyboard path**: mode switch, open alerts, next/previous alert, close all
   panels.
8. **Return to previous workspace** after a warning or station jump.
9. **One export/share surface** for the current view with provenance, instead
   of Settings-only export controls.
10. **Global audio state** in the top bar with one mute control that reflects
    every alert surface.

---

## 10. Top 10 workstation improvements

1. Panel stack manager with deterministic left/right slots.
2. Responsive top bar: wrap or condense before controls reach the viewport
   edge; verify at 1280, 1024, and 768.
3. Consistent panel chrome: same header height, title style, close placement,
   scrollbar visibility, and Escape behaviour.
4. Typography pass: raise operational labels above 9–10px and remove truncated
   product names.
5. One global attribution; pane-level attribution on hover only.
6. A shared loading/error system with timeouts, retry, and last-updated
   timestamps (alerts, HSI, observations, satellite).
7. Workspace state isolation so a composite product can never become a radar
   product.
8. A single overlay registry with explicit precedence shown in the UI.
9. Settings information architecture with tabs, search, and section anchors.
10. Remove duplicate legacy entries/components and the below-the-fold menu
    actions that duplicate the main navigation.

---

## 11. Evidence index

All screenshots are 1440 × 900 unless noted.

| File | What it shows |
|------|----------------|
| `01-radar-default.jpg` | Default Radar workspace, HSI open, compact control bar. |
| `03-radar-product-catalog.jpg` | Radar drawer hidden behind HSI; only a sliver visible. |
| `04-radar-catalog-clean.jpg` | National view with unexplained red alert-count badges and overlapping labels. |
| `05-grouped-menu.jpg` | Grouped menu, MAP styles, actions continuing below the fold. |
| `06-settings-panel.jpg` | Settings wall; right panel overlaps top-right controls. |
| `09-alerts-panel.jpg` | Fast Alerts: controls dominate, one alert row visible. |
| `11-warning-full-detail.jpg` | Alert Details card, clipped, with DATA UNAVAILABLE fields. |
| `12-warning-detail-bottom.jpg` | Bottom of warning detail: impacts/instructions/full text unavailable. |
| `14-composite-source-overlap.jpg` | Composite source bar 1674px wide; Expert/Triple/Quad and alerts off-screen. |
| `16-satellite-drawer.jpg` | Satellite drawer hidden behind the Alert Details card. |
| `17-observations-panel.jpg` | Observations list; counts disagree; DATA UNAVAILABLE rows. |
| `18-station-selected.jpg` | Station click zooms; plots collide; no detail. |
| `19-expert-mode.jpg` | Expert: invalid COMP_REF product, error toast, drawer covers pane. |
| `20-triple-mode.jpg` | Triple: stale “Expert Mode” pill, drawer covers pane, error persists. |
| `21-quad-mode.jpg` | Quad: hidden bottom-left header, per-pane attribution, stale legend. |
| `22-alert-settings.jpg` | Alert Settings modal; first sections only. |
| `24-radar-invalid-product-on-load.jpg` | Reload restores COMP_REF in Radar; blank radar. |
| `27-conus-warning-detail.jpg` | Flood Warning selected; map stays national; detail mostly unavailable. |
| `29-menu-bottom.jpg` | Menu below fold: MAP styles, Broadcast/Tropical/Forecaster, Credits. |
| `30-settings-middle.jpg` | Settings mid-scroll: workspace toggles, units, palettes, alerts; Fast Alerts underneath. |

---

## 12. Verification notes and limits

- Production server: `next start -p 3000` on the reviewed commit; no dev overlay.
- Browser: Chrome headless with CDP, 1440 × 900, device scale 1.
- A second pass at 514 × 587 confirmed the Composite overflow is worse on narrow
  viewports (source selector and details entirely off-screen).
- Timed load: map canvas present at first check; alerts 0 → 383 at 30.3s; HSI
  never left “Loading verified inputs…” within 40s.
- Network: 96 responses; `GET /api/mping?minutes=60` returned 502; OpenFreeMap
  font requests returned 404.
- Console: six uncaught React hydration errors (#425/#418/#423) on load.
- Repeated runs may differ because alerts/HSI depend on live upstream APIs;
  where behaviour varied, the doc says so.
- No application code was modified in this phase.

---

## 13. Recommendation

Before adding features, fix the three blockers that prevent operational use:

1. **Composite overflow** (controls leave the screen).
2. **Warning detail** (the panel cannot show the warning text).
3. **Panel stacking + state isolation** (panels hide each other; a composite
   product can blank the radar).

Then address the alert feed density and the Settings information architecture.
Those five changes would remove most of the observed dead ends without adding a
single new data source.
