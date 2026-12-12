# Phase 25 Auto Radar Validation (Field Test)

## Scope
Oklahoma City, DFW, Chicago, Atlanta, Twin Cities. Verify: no excessive
handoffs, lock-mode usability, metro-area stability. Method: actual
`decideAutoRadarSite` policy (`lib/radar/auto-radar-policy.ts`) driven over
5-point metro pan paths (3 s steps) using real `RADAR_SITES` coordinates;
NEXRAD-only auto ownership as wired in `app/page.tsx`. Re-run fresh for
this phase (2026-12-11).

## Policy under test
- `AUTO_SWITCH_MIN_GAIN_KM = 30`, `AUTO_SWITCH_OWNERSHIP_GAIN_KM = 45`
  (when current site within `AUTO_SWITCH_OWNERSHIP_RADIUS_KM = 180`),
  `AUTO_SWITCH_MIN_INTERVAL_MS = 2000` settle, `locked`/`enabled` keeps.

## Field results

| Metro | Nearest NEXRAD | Switches in 5-point pan | Key event |
|---|---|---|---|
| Oklahoma City | KOUN | 1 (initial acquire) | At step 3 KTLX was nearer (23.5 km vs KOUN 32.1 km) but gain 8.6 km < 45 km ownership gain → **kept KOUN (`metro-stability`)**. The classic KTLX/KOUN near-tie thrash case does not occur. |
| DFW | KFWS | 1 (initial acquire) | Stable across downtown/airport-area moves; TDWRs (TDAL/TDFW, 7–33 km) never auto-selected. |
| Chicago | KLOT | 1 (initial acquire) | Stable; O'Hare/Midway TDWRs not auto-selected. |
| Atlanta | KFFC | 1 (initial acquire) | Stable across downtown pan. |
| Twin Cities | KMPX | 1 (initial acquire) | Stable across core-metro pan. |

Lock check each metro: `decideAutoRadarSite(..., locked:true)` with a
deliberately tempting 1 km candidate → `keep/locked` in all five cases.

## Lock-mode usability
- Control exists in the Radar Workspace (`data-radar-lock`, "Lock radar")
  and the site card shows state; locking holds the site and disables
  follow, unlocking does not silently re-enable auto-follow.
- **Friction found:** the lock lives inside the workspace controls. With
  the workspace closed there is no persistent top-bar indicator that the
  radar is locked (only the site card when visible). A forecaster can
  reasonably wonder why the radar "stopped following".

## Recommended refinements (not implemented in this validation phase)
1. Persistent locked badge in the top chrome when `radarLocked` is on.
2. Surface the last handoff reason (e.g. "kept KOUN — metro stability")
   near the site selector so stability reads as intentional, not stuck.
3. Longer-term: storm-aware ownership (distance-only heuristic can hold a
   site whose beam overshoots fast-moving storms near the edge).

## Verdict
**WORKING (policy-verified).** No excessive handoffs or thrashing in any
tested metro; lock semantics correct. Residual risk is usability
(discoverability), not stability.
