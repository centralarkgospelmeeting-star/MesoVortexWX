# Phase 26 — WeatherWise UX Alignment Report

## Rule applied
No new panels/clicks/duplicates/clutter without reconsideration. Every
component below is classified **KEEP / SIMPLIFY / MOVE / REMOVE** against
the eight principles. Audit was live (prod browser screenshots + DOM
metrics) plus code ownership tracing. Two audit-proven cleanups were
implemented in this phase; the rest are classified recommendations.

## Principle scores (live evidence)

| # | Principle | Verdict | Evidence |
|---|---|---|---|
| 1 | Map first | **PARTIAL** | Map is the background surface and default view, but header + pill nav consume ~25–45% of height at small/portrait widths (test viewport 510×593: canvas 53% of viewport). Drawers/panels overlay on open. |
| 2 | Radar visible | **PASS** | Radar tab default, SR product + legend + bottom site/product card always on screen; previous scan stays visible during updates. |
| 3 | Roads visible | **PARTIAL** | Basemap roads render under radar, but at national zoom tower pills + globe curvature bury them; at weather zoom labels/roads are clear. |
| 4 | City labels visible | **PASS** | OpenFreeMap labels visible at operational zooms. |
| 5 | Warnings obvious | **PASS** | Amber alert-count pill (424 alerts), severity-grouped panel, map polygons. Strongest principle. |
| 6 | Controls discoverable | **PARTIAL** | Top pill nav + ☰ menu expose everything, but ⚙ is icon-only, menu mixes destinations with toggles/modes in one long scroll, and Fast Scan/palette/model controls are scattered (see duplicates). |
| 7 | No duplicate ownership | **FAIL → fixing** | Palette selection exists in **three** places (Radar Workspace radios, WeatherWise card select, Settings select — all wired to the same handler). Model selection in two (card list + Models panel selects). Fast Scan in two (card + workspace, added Phase 25B for expert-mode reach — single state, but two surfaces). |
| 8 | No AI-generated-feeling layouts | **PARTIAL → fixing one case** | ForecastWorkspace opened with four dead label-only boxes ("Model selection", "Run selection"…) that looked like controls but did nothing. Removed in this phase. Long menu with mixed item types also reads generated; classified SIMPLIFY below. |

Live defect reproduced during audit: opening Fast Alerts while the
hamburger drawer was open stacked both panels (drawer over alerts, and
the drawer persisted across tab switches). The existing panel-stack
manager covered right-rail/left-drawer panels but not `menuOpen`.

## Component classifications

### Header / top navigation — **KEEP, SIMPLIFY**
Keep: map-first pill tabs (Radar default), search, alert count,
Phase 25A AUTO/LOCKED/MANUAL indicator. Simplify: at narrow widths the
pill row wraps to two rows — keep primary tabs (Radar, Composite,
Satellite, Outlooks, Models) inline and move Expert/Quad into the ☰
menu or an overflow; label the ⚙ button "Settings" (text or tooltip
plus aria-label) instead of icon-only.

### Hamburger menu — **SIMPLIFY**
Keep the drawer pattern. Split its single long scroll into three
groups with distinct affordances: **Go to** (Radar, Lightning,
Satellite, Models, Outlooks…), **Workspaces** (Radar, Lightning,
Forecaster, Toolbox), **Toggles/Modes** (Dark/Light, MesoAI, HSI,
Broadcast, Tropical). Destinations should close the drawer on select;
toggles should not. Panel exclusivity vs alerts/drawer stack fixed
this phase (below).

### Radar Workspace — **KEEP (single owner), SIMPLIFY duplicates**
Keep as the one owner for site/lock/products/tilts/overlays/display/
color tables. Simplify by removing duplicate surfaces elsewhere
(palette select in Settings → deep-link to Color Tables section, which
already exists; model selects → Models panel owns, card mirrors only
on the Models tab).

### Workspace launcher (menu entries) — **MOVE**
"Radar Workspace / Lightning Workspace / Open Forecaster Workspace"
are buried mid/bottom-menu among toggles. Move a Workspaces group to
the top of the drawer. (No behavior change needed.)

### Alert panel — **KEEP**
Warnings-obvious principle is fully met (count pill, severity groups,
expiry, one-click polygon navigation). Exclusivity vs hamburger fixed
this phase; pinned-sidebar behavior preserved.

### Model panel (Models tab) — **SIMPLIFY**
Working selectors (model/product/run/F0–F48) in the Models panel are
the owner. The WeatherWise-card model list duplicates them — keep it
only as the Models-tab surface and remove model controls from the
card's Radar mode. Raw source URL text at the map bottom should become
a short attribution ("Source: ECCC GeoMet") with the URL as link.

### Forecast panel (ForecastWorkspace) — **REMOVE (dead parts, done), MOVE (matrix)**
Removed: four dead placeholder boxes that mimicked controls.
Move/collapse: capability matrix + model-comparison tables sit *above*
the working selectors, pushing daily controls down — move them below
the selectors or behind a collapsed "Capabilities" disclosure.

### WeatherWise card (main bottom card) — **KEEP, SIMPLIFY**
Keep: site/product/tilt/playback/Fast Scan quick access on the main
view is the map-first fast path. Simplify: its palette `<select>`
duplicates the workspace owner — keep as quick-mirror only if the
Settings duplicate is removed (net surfaces: 2 → 1 owner + 1 mirror).

### Settings panel — **SIMPLIFY**
Keep ⚙ entry point, label it. Remove the duplicate Reflectivity
Palette select (deep-link to Radar Workspace → Color Tables instead).
Preferences that duplicate workspace toggles should deep-link, not
re-implement.

### Tower pills (map overlay) — **SIMPLIFY**
At national zoom the pill field is the largest clutter source
(screenshot: pills dominate, roads/labels buried). Fade pills out
below a zoom threshold or cluster them; they are a zoomed-out
navigation aid that currently fights principle 3/4.

### Lightning unavailable strip — **SIMPLIFY**
A persistent "LIGHTNING DATA UNAVAILABLE" strip crossed the map even
when lightning was not the operator's focus. Only show it when the
lightning layer is enabled/requested.

## Implemented in this phase (audit-proven only)

1. **Panel exclusivity (hamburger vs alerts):** opening Fast Alerts
   closes the hamburger drawer; opening the drawer closes Fast Alerts
   unless the alert sidebar is pinned (`app/page.tsx` panel-stack
   manager). Reproduced stacking no longer possible.
2. **Dead ForecastWorkspace boxes removed**
   (`components/model/ForecastWorkspace.tsx`).

Everything else is classified above as the roadmap for future UI work;
per the Phase 26 rule, those changes should be taken one at a time and
re-audited, not bundled.

## Verification

See `verification.md`. Contract:
`scripts/test-phase26-weatherwise-ux.mjs`.
