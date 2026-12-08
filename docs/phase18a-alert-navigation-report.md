# Phase 18A Alert Navigation Report

## Requirement

Clicking an alert must:
1. center the map,
2. zoom to the polygon,
3. select the warning,
4. open the warning details.

## Before Phase 18A

| Step | Status | Where |
|---|---|---|
| 1. Center map | **MISSING** | no alert handler ever called `setFocusTarget` |
| 2. Zoom to polygon | **MISSING** | no `LngLatBounds` / `fitBounds` / bbox helper existed anywhere in the app or `lib/` |
| 3. Select the warning | **PARTIAL** | worked from the alert list, the warning banner, and the details card — but a **map polygon click deselected** the warning (`setSelectedAlertId(null)`) and only opened a point-location summary |
| 4. Open warning details | **WORKING** | `AlertDetailsPanel` rendered whenever `selectedAlert \|\| alertLocationContext` |

Additional defect: the map's warning click handler was bound only to the fill
layer, so clicking a warning outline (which is what operators often hit on a
large county polygon) did nothing.

## After Phase 18A

All four steps run through one helper — `openAlertOnMap(alertId)` in
`app/page.tsx` — so every entry point behaves identically and cannot drift:

```ts
const openAlertOnMap = useCallback((alertId: string) => {
  const alert = styledAlerts.find((a) => a.id === alertId) || null;
  setLocationContext(null);          // step 0: drop stale point context
  setSelectedAlertId(alertId);       // step 3: select the warning
  setAlertsOpen(true);               // step 4: open the alert list/details
  const target = alert ? alertFocusTarget(alert) : null;
  if (target) {                      // steps 1 + 2: center + zoom to polygon
    setFocusTarget({ lat: target.center[1], lon: target.center[0], zoom: target.zoom, ts: target.ts });
  }
}, [styledAlerts]);
```

Entry points wired to the helper:

| Surface | Code |
|---|---|
| Alert list (Fast Alerts sidebar) | `onSelectAlert={(a) => openAlertOnMap(a.id)}` |
| Warning banner | `onClick={() => openAlertOnMap(styledBanner.id)}` |
| Warning card inside AlertDetailsPanel | `onSelectAlert={(a) => openAlertOnMap(a.id)}` |
| Map warning polygon | `onSelectWarningFromMap` → `openAlertOnMap(id)` |

## Camera behavior

`alertFocusTarget(alert)` (new, in `lib/map-tools/geo.ts`) computes the
geographic bounds of the alert geometry and returns a center plus a zoom:

```ts
export function alertFocusTarget(alert: any): { center: LngLat; zoom: number; ts: number } | null
```

| Alert span | Zoom |
|---|---|
| > 8° | 5 |
| > 4° | 6 |
| > 2° | 7 |
| > 0.75° | 8 |
| > 0.2° | 10 |
| otherwise | 12 |

This uses `geometryBounds()` (handles Polygon, MultiPolygon, LineString, Point,
and nested Feature/FeatureCollection shapes) and `geometryCenter()`. An alert
without usable geometry still selects and opens its details; the camera stays
where the operator put it rather than being moved to a fabricated location.

The existing `focusTarget` machinery performs the actual `flyTo`, so the
animation behavior of the app is unchanged.

## Map click handler

The click handler now covers the fill **and both outline layers**, so a warning
can be selected by clicking its border:

```ts
map.on('click', [WARNINGS_FILL_ID, WARNINGS_LINE_OUTER_ID, WARNINGS_LINE_INNER_ID], (e) => { ... });
```

The handler still uses the single shared `onSelectWarningRef` path, so no second
raw MapLibre popup is opened for the same click.

## Fallback for unresolvable polygons

If a polygon feature cannot be resolved to a live feed alert (for example a
stale feature after a refresh), the handler falls back to the point-location
summary instead of a dead selection — the previous, honest behavior for that
case only.

## Verification

| Check | Result |
|---|---|
| `node scripts/test-phase18a-radar-products.mjs` | PASS — helper, all four call sites, bounds/center/focus-target pure functions, MultiPolygon spans, degenerate-geometry guards |
| `node scripts/test-alert-integrity.mjs` | PASS (updated to assert the invariant on the helper rather than on duplicated inline sequences) |
| `npm run typecheck` | PASS — clean |
| `npm run test:verify` | PASS — 42 scripts |
| `npm run build` | PASS |

Tests assert, among others:
- `geometryBounds` / `geometryCenter` / `alertFocusTarget` exist and are exported;
- a Polygon at `[-93..-92, 34.5..35]` centers at `(-92.5, 34.75)`;
- a MultiPolygon bounds box spans all parts;
- an empty coordinate array and a null bounds box return `null`, never a NaN
  camera target;
- a resolvable polygon must select and open the alert, and an unresolvable one
  still falls back to the location summary.