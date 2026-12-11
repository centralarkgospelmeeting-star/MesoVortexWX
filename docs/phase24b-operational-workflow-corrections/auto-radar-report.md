# Phase 24B Auto Radar Report

## Phase 24A finding (measured)
The Mar 20 drag proof (`docs/phase24a-operational-closure/screenshots/24-auto-radar-drag.json`) recorded `changeCount: 23` across 24 camera positions and zero A→B→A oscillation in the opposite-pass test. The cause was structural: `components/RadarMap.tsx` selected the nearest site on every camera settle (`moveend`) with no hysteresis, no settle window, and no operator lock, so normal panning across a metro area re-addressed the radar on almost every stop.

## Fix
- `lib/radar/auto-radar-policy.ts` (new, pure): `decideAutoRadarSite(...)` keeps the current site unless a nearer site is at least `AUTO_SWITCH_MIN_GAIN_KM = 25 km` closer AND the last auto switch was at least `AUTO_SWITCH_MIN_INTERVAL_MS = 1200 ms` ago. The function also refuses to switch while `locked` is true or when the nearest site is already current. Reasons are explicit: `locked | disabled | no-site | same-site | metro-stability | settle-cooldown | switch`.
- `app/page.tsx`: auto-radar now routes through the policy. It computes distance to the current site (`haversineKm`) and passes `locked`, `lastSwitchAtMs` (ref), and `nowMs`. The settle clock (`lastAutoSwitchAtRef`) is written only when the decision is `switch`.
- `components/RadarWorkspace.tsx`: a Radar Site `Lock radar` checkbox (`data-radar-lock="true"`) is exposed next to Auto Radar. When locked the workspace explains "Radar locked on {site}. Auto-follow is off and the site will not change while you pan. Jumps from warnings, search, and tower pills still work because those are explicit actions." Auto Radar is disabled while locked.
- `app/page.tsx`: `radarLocked` state/ref/default/persisted pref. Locking sets `radarLocked=true` and forces `autoRadar=false`; unlocking clears the lock but leaves follow off until the operator re-enables it. Warning/search/tower-pill/explicit site jumps still call `setSelectedSiteId` directly (unchanged).
- `components/WeatherWiseRadarCard.tsx`: shows a `LOCKED` badge (`data-radar-lock-badge`) when the site is held.

## What this changes in the measured case
A 25 km gain threshold means a site change requires a materially nearer radar, not a marginal nearest-neighbour flip during a metro drag. The 1200 ms settle window prevents rapid follow during camera motion. The lock gives the operator a hard stop. The opposite-pass oscillation case remains protected because a return to the previous site must also clear the gain+settle gates (and is impossible while locked).

## Verification
- `node scripts/test-phase24b-workflow-corrections.mjs` asserts policy thresholds, settle rule, metro-stability reason, page wiring, lock control/badge/persistence, and that locking turns follow off.
- `npx tsc --noEmit` passed. `npm run build` compiled successfully.
