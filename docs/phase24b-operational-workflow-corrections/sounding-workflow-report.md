# Phase 24B Sounding Workflow Report

## Phase 24A finding
Point sounding required leaving the normal workflow and the analysis point was effectively fixed to the point used when opened; there was no in-panel re-point action that refreshed sounding + hodograph in place.

## Fix
- `components/sounding/AtmosphericAnalysisPanel.tsx`: added `onPickPoint`/`pickingPoint` props, a `Pick point` header control (`data-sounding-pick-point="true"`), and an in-panel instruction while armed ("Click anywhere on the map: the observed profile and the hodograph will rebuild for that point."). The panel already fetches on `[open, lat, lon, kind]` and rebuilds the skew-T + hodograph + indices from the fetched levels, so a lat/lon change refreshes the whole analysis.
- `app/page.tsx`: holds `soundingPickArmed` state. `Pick point` arms the map's existing `sounding` tool (`setToolMode('sounding'); setSoundingPickArmed(true)`) so the next map click is routed as a sounding pick. The map click handler (`onSoundingPoint`) sets the new `analysisPoint`, clears tool mode, and disarms. Closing the panel also disarms.
- `components/RadarMap.tsx`: shows a crosshair cursor while `toolMode === 'sounding'` so the armed state is visible on the map.

## Workflow (operator)
1. Open Atmospheric Analysis (existing entry points). Panel shows observed/forecast toggle and current point.
2. Click `Pick point` -> button shows "Click the map…" and the map cursor becomes crosshair.
3. Click the map -> `analysisPoint` updates to the clicked lat/lon, the tool disarms, and the panel refetches/rebuilds sounding + hodograph for that point. No workspace/navigation change.

## Real-data / no-fabrication
Unchanged and explicit: observed profiles load from `/api/sounding/nearest?lat=&lon=` (IEM RAOB nearest observed sounding). Forecast profiles load from `/api/sounding/forecast?lat=&lon=` (public model profile route). On failure the panel shows the error/DATA UNAVAILABLE state; it does not synthesize profiles or index values. Indices are computed from parsed real levels (`computeEnvironmentalIndices`).
