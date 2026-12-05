# Custom Polygon Status Report

**Feature:** Custom map polygons, lines, points and annotations
**Classification:** **WORKING**
**Restoration:** Phase 19

## Prior state

Drawings existed only in volatile component state. They disappeared on
workspace refresh, could not be edited after creation, and each map pane
could silently discard the shared drawing list.

## Restored behavior

### Creation

- `components/map-tools/ToolboxPanel.tsx` exposes the real drawing tools:
  point, line, polygon, annotation, plus measurement tools.
- `components/RadarMap.tsx` handles tool-mode click/double-click completion and
  renders point, line, polygon and annotation geometry.

### Editing

- New drawing editor in `ToolboxPanel.tsx`:
  - individual color picker
  - editable label
  - per-item delete button
- Labels and colors are propagated back into the map source immediately.

### Deletion

- Individual delete for every drawing.
- Existing `Undo` and `Clear` remain available.
- Delete and undo update the controlled drawing list.

### Persistence

- `app/page.tsx` now owns the drawing list as controlled state under
  `mesovortex_tool_drawings_v1`.
- Drawings are loaded from local storage on workstation start and saved on
  every change.
- Loading validates that each record has a valid id, kind, color, and finite
  lon/lat pairs. Invalid records are ignored instead of crashing the map.
- `components/RadarMap.tsx` accepts controlled `toolDrawings`, so the primary
  map and additional panes render the same operator-owned data.

### Styling

- Drawing polygons use fill + line styling derived from each drawing's color.
- Line, point and annotation styling remain in the shared tool layer stack.
- The toolbox editor and map markers use the same color and label values.

## Verification evidence

- `npm run typecheck` passed.
- `scripts/test-phase17-23-operational-products.mjs` verifies:
  - storage key and load/save behavior
  - controlled prop wiring
  - individual drawing update/delete handlers in the page and toolbox
- Screenshots are not included for this item because the feature is interactive
  and the production map screenshot `01-wwa-radar-alerts.jpeg` already shows
  the shared map surface where the toolbox renders.