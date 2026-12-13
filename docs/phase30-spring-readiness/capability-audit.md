# Phase 30 Capability Audit (Milestone 1)

Dev server running on :3000 throughout (live recompilation).

## Registry vs reality (data-sources: 57 entries)
Live-probed representative routes this milestone. Corrections made
where the registry was stale vs verified behavior:

| Entry | Was | Now | Evidence |
|---|---|---|---|
| radar-hrrr-future-reflectivity | NOT_IMPLEMENTED | **PARTIAL** | HRRR REFD-F0000 IEM tile HTTP 200; single field wired in Models |
| spc-convective-outlooks | PARTIAL | **IMPLEMENTED** | Cat Day1-3 + hazards Day1-2 fashion verified with UI picker (27B); Day3 hazards don't exist upstream |
| soundings-raob-iem | PARTIAL | **IMPLEMENTED** | Nearest-RAOB → Skew-T/hodograph/indices verified repeatedly (29A/29B) |
| afd-api-weather-gov | NOT_IMPLEMENTED | **PARTIAL** | `/api/afd?office=OUN` HTTP 200 with AFD product text |
| obs-mping | PARTIAL | PARTIAL (key-gated) | OU API now token-required; route supports `MPING_API_KEY`, honest 503 without it (was opaque 502) |

Unchanged honest statuses: GLM lightning (env python/netCDF unavailable
in this deployment — chip says so), terrain-3D/volumetric
(NOT_IMPLEMENTED, see 3D foundation milestone), cameras (next
milestone — DOT pilot), WeatherPower legacy sounding route (no UI
callers; honest 503 without key; primary sounding paths are key-free
RAOB + Open-Meteo), Gemini copilot/assistant routes (key-gated AI,
out of scope, fail honestly without `GEMINI_API_KEY`).

## API-key dependencies (complete inventory)
- `MPING_API_KEY` (new support) — mPING reports.
- `GEMINI_API_KEY` — weather-assistant + copilot/mcd routes (AI features; gated, not core weather paths).
- `WEATHERPOWER_API_KEY` — legacy `/api/sounding` only (no UI callers).
- `GLM_PYTHON`/`GLM_PYTHON_BASE` — GLM decoder interpreter (unavailable here, labeled).
Everything on the primary weather path (radar, alerts, SPC, models,
sounding observed/forecast, observations, satellite) is key-free.

## Defects found in this audit
1. mPING keyless endpoint dead (404→502 opaque) → fixed (above).
2. Registry staleness (4 entries) → corrected (above).
3. No other broken primary-path endpoints found in probes
   (frames/tiles/alerts/outlooks/afd/sounding routes all 200).
