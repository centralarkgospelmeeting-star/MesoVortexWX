# Phase 21 — Expert Mode 2.0 Report

Part 3. Expert mode grew from two hand-written panes (plus a boolean "Triple")
to 2–4 independently configurable panes labelled A–D, each of which can hold
Radar, Satellite, Composite, Models, **Lightning** or **Outlooks**.

## 1. What was broken (measured)

| Defect | Before | Evidence |
|---|---|---|
| Pane mode list lacked Lightning and Outlooks | `PANE_MODES = ['Radar','Satellite','Composite','Models']` | a Lightning pane was impossible; Outlooks worked only as a single-view tab |
| `PaneMode` declared twice | `app/page.tsx` and `components/RadarWorkspace.tsx` each declared the same 4-string union | the two could drift silently |
| Quad panes declared but never wired `tilt`, `radarSite`, `radarOpacity` | panes fell back to the workstation globals | `docs/phase18e-expert-mode-report.md:85-87` |
| Quad panes declared `modelId`/`modelField` and never sent them | changing one pane's model changed every pane's | same |
| Pane-mode questions read only panes A and B | `hasSatellitePane` used `leftPane === 'Satellite' \|\| rightPane === 'Satellite'` | a Satellite pane C hid the satellite panel |
| Lightning was a global flag | `paneProps.showLightning` for every pane | one lightning pane forced lightning onto its siblings |
| Panes were written out by hand | three near-identical `renderPane(...)` blocks | a 4th pane meant a 4th copy of 25 lines |
| A 4-pane layout had no identity | `tripleMode` boolean; Quad was a different mode with different rules | panes could not be labelled or reasoned about |

## 2. What was built

### One pane-mode source of truth

`lib/ui/pane-modes.ts` now owns `PaneMode`, `PANE_MODES`,
`paneModeHasRaster`, `PANE_MODE_LABELS`, `ExpertPaneId`, `EXPERT_PANE_IDS` (A–D)
and `EXPERT_PANE_LABELS`. Both former declarations were deleted; `page.tsx` and
`RadarWorkspace` import the shared type. The mode list is now
`Radar · Satellite · Composite · Models · Lightning · Outlooks`.

### Panes A–D generated from one definition

The expert branch renders `EXPERT_PANE_IDS.slice(0, expertPaneCount)` through a
single `renderPane` call, so panes C and D get byte-for-byte the same per-pane
controls as A and B instead of hand-copied variants:

- mode, product, tilt, radar site, satellite selection, model + field,
  radar opacity, **outlook product + day**, focus ring, A–D badge.
- Storage ids keep their original names (`left/right/third/fourth`), so a saved
  3-pane layout still loads; only the on-screen labels are new.
- Defaults are the workflows the brief named: A reflectivity, B velocity,
  C satellite, D lightning.

Layout is structural: 2 panes `grid-cols-1 grid-rows-2 md:grid-cols-2`, 3 panes
`lg:grid-cols-3`, 4 panes `grid-cols-1 grid-rows-4 md:grid-cols-2 md:grid-rows-2`,
all `gap-px bg-slate-800` so separators are the grid gap rather than per-pane
border arithmetic.

### A Lightning pane is a data pane

`RadarMap.updateRadar` removes the raster layer and stops tile loading for
`mode === 'Lightning'` (same branch as Models and Outlooks), so a Lightning pane
never requests `/api/nexrad/frames`. The GLM effect runs when
`showLightning || mode === 'Lightning'`, and the status chip follows the pane;
because that is a per-instance prop, turning lightning on for pane D leaves
panes A–C on the operator's global preference rather than forcing it on.

### An Outlooks pane is independent

`updateOutlook` already early-returns unless `mode === 'Outlooks'`, and
`outlookProduct` / `outlookOpacity` / `spcDay` are per-instance RadarMap props.
Panes now receive their own values through the pane record, so pane C can hold
Day 1 convective while pane D holds ERO or a Day 2 outlook. The Outlooks
product/day controls render inside the pane's own mode bar (not the top toolbar,
which is gated on `tab === 'Outlooks'`).

### Pane-mode gating reads the pane list

`visiblePaneModes` is computed once from `quadPanes` or
`expertPanes.slice(0, expertPaneCount)`; `hasSatellitePane`, `hasModelsPane`,
and the new `hasLightningPane` / `hasOutlookPane` all read it. A Satellite or
Lightning pane C or D now opens its side panel, which the old two-pane gate
could not do.

### Quad panes are real panes

Quad panes declare and pass `tilt`, `radarSite`, `radarOpacity`, `modelId`,
`modelField`, `outlookProduct`, `spcDay`. The declared-but-dead fields documented
in Phase 18E are wired.

## 3. Independence contract

A pane writes only its own id:

```
updateExpertPane(paneId, { mode })
updateExpertPane(paneId, { product: nextProduct })
updateExpertPane(paneId, { satelliteSelection: nextSat })
setActiveExpertPane(paneId)
```

Quad writes `setQuadPanes(prev => prev.map((p, i) => i === idx ? {...p, field} : p))`
— an index-scoped patch that cannot touch its siblings. There is no shared
product/site/opacity write path in either layout.

## 4. Live verification (headless, 1600×1000)

```
paneCount: 4
panes:     ["A", "B", "C", "D"]
badges:    [{A,"Radar"},{B,"Radar"},{C,"Satellite"},{D,"Lightning"}]
modeButtons(A): ["Radar","Satellite","Composite","Models","Lightning","Outlooks"]
after selecting Lightning in pane D:
paneModes:  ["Radar","Radar","Satellite","Lightning"]
lightning panel open: false        ← a pane's mode did not open a global panel
```

Two simultaneous maps are not renderable by headless software-GL, so the
four-canvas count is verified structurally (one `renderPane` → one `RadarMap`)
and by the DOM badges above rather than by pixel inspection.

## 5. Verification

`scripts/test-phase21-workstation.mjs` asserts the single pane-mode source, the
six modes, the generated A–D panes with their override block, the Lightning
data-pane branch, per-pane outlook state reaching the map, and that the old
two-pane `hasSatellitePane` gate is gone. `scripts/test-phase18e-advanced-radar-tools.mjs`
was updated from literal pane ids to the generated `paneId` write path — a
stronger check, since it covers pane D by construction.

## 6. Known limits

- Four panes are four MapLibre contexts. `lib/perf/visibility.ts` and
  `lib/perf/shared-fetch.ts` keep the feed count at one request per feed, not
  per pane; the GLM poll remains 120 s.
- The Radar Workspace panel is not mounted in paned layouts (see the Radar
  Workspace report §6).
- SPC Outlook state product catalogue (convective/fire/ERO/drought/CPC/NHC) is
  shared code; each pane keeps its own selection.