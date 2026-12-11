# Phase 25 Auto Radar Field Test

## Scope
Evaluate auto radar in DFW, Oklahoma City, Chicago, Atlanta, Twin Cities. Verify: no radar thrashing, no repeated handoffs, lock mode works. (Policy-level field simulation + code-path verification; no new features.)

## Method
- Distance/ownership simulation using real `RADAR_SITES` coordinates and the actual `decideAutoRadarSite` policy (`lib/radar/auto-radar-policy.ts`).
- Simulated 5-point metro pan paths (3s steps) around each metro center; NEXRAD-only auto-handoff (as wired in `app/page.tsx`).
- Confirmed lock/manual bypass code paths in `app/page.tsx` / `components/RadarWorkspace.tsx`.

## Policy under test
- `AUTO_SWITCH_MIN_GAIN_KM = 30`
- `AUTO_SWITCH_OWNERSHIP_GAIN_KM = 45` (when current site within ownership radius)
- `AUTO_SWITCH_OWNERSHIP_RADIUS_KM = 180`
- `AUTO_SWITCH_MIN_INTERVAL_MS = 2000`
- Lock/disabled => keep. NEXRAD-only auto selection; TDWR manual-only.

## Results

| Metro | Nearest NEXRAD (center) | Switches during 5-point pan | Final | Thrash observed | Notes |
|---|---:|---:|---|---|---|
| DFW (32.78,-96.8) | KFWS 52.4 km | 1 (initial acquire) | KFWS | **No** | Stayed on KFWS across DFW/Airport-area moves; TDWRs excluded from auto. |
| Oklahoma City (35.47,-97.52) | KOUN 26.5 km | 1 (initial acquire) | KOUN | **No** | KTLX was nearer at one step (23.5 km vs KOUN 32.1 km) but gain (8.6 km) < 45 km ownership gain => **kept KOUN** (`metro-stability`). This is the key anti-thrash case. |
| Chicago (41.88,-87.63) | KLOT 48.7 km | 1 (initial acquire) | KLOT | **No** | Stayed on KLOT; O'Hare/Midway TDWRs not auto-selected. |
| Atlanta (33.75,-84.39) | KFFC 46.0 km | 1 (initial acquire) | KFFC | **No** | Stable across downtown pan. |
| Twin Cities (44.98,-93.27) | KMPX 27.4 km | 1 (initial acquire) | KMPX | **No** | Stable across core metro pan. |

## Lock / manual behavior
- Lock control exists (`data-radar-lock`) in workspace and is wired (`radarLocked`/`radarLockedRef`); policy returns `keep/locked` when locked. Lock disables follow (Phase 24B/24C behavior retained).
- Manual site jumps / warnings / tower-pill interactions bypass auto-handoff (explicit actions). 

## Verdict
- **No radar thrashing:** PASS (0 oscillations; only initial acquire).
- **No repeated handoffs:** PASS in simulated metro pans.
- **Lock mode works:** PASS (code/policy contract; UI control present).
- **Overall: WORKING (policy-verified for named metros).** Caveat: real-map live field drag was not browser-recorded in this headless pass; confidence is based on actual policy + real coordinates + prior Phase 24A measurement context.
