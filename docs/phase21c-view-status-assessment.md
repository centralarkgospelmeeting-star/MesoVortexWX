# Phase 21C — View Status Assessment

Part 3. Verdict: **REMOVE** (implemented).

## 1. What it was

`app/page.tsx` rendered an 8-line panel for `openPanel === 'Weather'`
(label "View status"):

1. `Active view:` the `activePaneLabel` string
2. `Basemap:` the `basemapStatus` label
3. `Radar site:` `currentSite?.id || radarSite`
4. A static hint: "Map is primary. Open other panels only when needed."

**No fetch, no effect, no data dependency.** Every value was already derived
from UI state that is displayed elsewhere.

## 2. What problem it solved, and for whom

Nothing that is not already solved. Its three values are each visible in a
surface the operator is already looking at:

| Value | Where it is actually shown |
|---|---|
| Active view | header status line (`Expert Mode · A:Radar + B:Satellite · synced pan/zoom`), the `2×/3×/4×` pill state, and per-pane badges (`data-pane-badge`) |
| Basemap | the header basemap pill (`Custom basemap`) |
| Radar site | the radar control card readout, the Radar Workspace Site section, and tower pills |

So "View status" was a *restatement* surface. The only reader it could serve is
someone who had just opened the drawer and wanted a status roll-up — and that
person is served better by the header and the workspaces themselves.

## 3. Was any of it unique? No.

Measured: the panel's three values are string-derived from `tab`,
`expertPanes`/`quadPanes`, `basemap` and `radarSite`
(`activePaneLabel`, `basemapStatus`, `currentSite`). Nothing in it is computed
from data the operator cannot already see.

## 4. Decision and implementation

**REMOVE.** The menu entry and the render block are deleted, and the
`Weather: 'View status'` label is removed from `PANEL_LABELS`.

If a genuine status surface is wanted later it should be built from data, not
from UI state: last verified scan time + age per site, GLM availability, data
source health for the feeds the current view depends on. That is a new feature
(and belongs with the Level II / feed-health work), not a rename of this stub.