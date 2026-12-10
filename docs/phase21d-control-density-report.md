# Phase 21D — Control Density Report

Part 5. Higher information density, lower reading burden.

## 1. Method

Every surface was classified KEEP / CONDENSE / MOVE / REMOVE against two
measurable tests:
- **reading burden** — how many paragraphs a user must read to act;
- **vertical cost** — how many separate blocks separate related controls.

## 2. Per surface

| Surface | KEEP | CONDENSE | MOVE | REMOVE |
|---|---|---|---|---|
| **Radar Workspace** | Site, Products, Tilts, Playback, Overlays, Display, Color Tables — the section *structure* (one owner per decision) | the disclaimer sentences inside each section: they repeat what the section title already says; they are now one line each and the palette honesty note is a per-palette label, not a paragraph | — | the "Opacity, smoothing and clutter live below" pointer paragraph (the Display section holds them) |
| **Lightning Workspace** | the four sections and the metrics grid | the "Nothing here is a forecast" footer line (the disclaimer already appears in the status block when unavailable); the density legend is a single row | — | — |
| **Forecaster Workspace** | — | the four placeholder boxes in `ForecastWorkspace.tsx:18-23` that repeat the live selects below them | — | the placeholders **should be removed** (they are inert chrome; change is one commit but touches a heavily-asserted component, so it is listed here rather than done silently) |
| **Tools (Toolbox)** | measure/draw/export controls | — | — | — |
| **Settings** | the seven workflow sections | the per-section explanatory sentences: Severe/Flooding/Winter/Tropical each carried one; the deep-link buttons replaced them | duplicated display toggles → the Radar Workspace | the duplicated toggles themselves (done in Phase 21C) |
| **Hamburger** | the four groups | group labels are shorter ("Weather", "Tools & settings") | GLM lightning → Lightning Workspace | View status, METAR/ASOS split |

## 3. Measured density change (Phase 21C, carried here as the baseline)

| Metric | Before | After |
|---|---|---|
| Menu items / groups | 17 / 5 | **15 / 4** |
| Settings → Severe checkboxes | 7 | **1** |
| Paragraphs in Settings → Severe | 2 | 1 |
| Lightning toggle surfaces | 5 | **2** |

## 4. Remaining low-value text (measured)

| Text | Why it is low value |
|---|---|
| "Warnings, watches and mesoscale discussions are toggled per event type in Alert Settings…" (now a button) | replaced by the Alert Settings button |
| "Profiles only hide layers; global switches remain the outer gate." (Settings → Workspaces) | explains an abstraction the operator never touches |
| "Map is primary. Open other panels only when needed." | advice with no control attached (was part of the removed View status stub) |
| The 19 "DATA UNAVAILABLE" index chips in the sounding panel | correct honesty, but at 19 chips the *pattern* reads as noise; collapsing unavailable indices behind a count would halve the visual weight |

## 5. Recommendation order

1. Collapse the sounding index chips: show the available indices, and one
   `+N DATA UNAVAILABLE` affordance that expands them.
2. Remove the four inert placeholder boxes in `ForecastWorkspace.tsx`.
3. Trim the two abstraction sentences in Settings → Workspaces.