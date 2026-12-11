# Phase 24C Point Sounding Report

## Goal
Click map → point sounding → Skew-T → Hodograph → Forecast diagnostics, without leaving workspace.

## Implementation (evidence)
- `components/sounding/AtmosphericAnalysisPanel.tsx`
  - `Pick point` button (`data-sounding-pick-point="true"`) with armed state (`Click the map…`) and instruction: “Click anywhere on the map: the observed profile and the hodograph will rebuild for that point.”
  - Shows selected point coords, station/source/time/model provenance.
  - Fetches on `[open, lat, lon, kind]` from real endpoints:
    - observed: `/api/sounding/nearest?lat=&lon=` (IEM RAOB)
    - forecast: `/api/sounding/forecast?lat=&lon=` (model profile)
  - Renders Skew-T canvas + hodograph canvas + derived indices from real parsed levels; missing => `DATA UNAVAILABLE`.
- `app/page.tsx`
  - `soundingPickArmed` state.
  - Pick point handler: `setToolMode('sounding'); setSoundingPickArmed(true);` (arms map click tool).
  - `onSoundingPoint`: sets `analysisPoint` to clicked lat/lon, clears tool mode, disarms pick. Panel remains open; no tab/workspace navigation change.
  - Closing panel disarms pick.
- `components/RadarMap.tsx`
  - Crosshair cursor while `toolMode === 'sounding'` for clear affordance.

## Workflow result
- **Click map:** yes (when Pick point armed).
- **Point sounding:** yes (`analysisPoint` updates).
- **Skew-T / Hodograph / Forecast diagnostics:** re-render from refetched real levels for that point.
- **Remain inside workspace:** yes (no route/tab switch; state-only update).
- **No workflow jumps:** yes.

## Trust/safety
Real data only (IEM RAOB / Open-Meteo model profile). Errors/unavailable shown; no fabricated profiles/indices.
