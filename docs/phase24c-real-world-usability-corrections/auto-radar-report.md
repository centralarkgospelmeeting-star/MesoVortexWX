# Phase 24C Auto Radar Report

## P0 question
Metro areas (DFW, Oklahoma City, Chicago) could still trigger excessive switching.

## Evidence (measured geometry)
Nearest-site distances (haversine, from `lib/radar-config.ts` coords):

### DFW downtown (32.78, -96.8)
- TDAL (TDWR Dallas Love): 22.6 km
- TDFW (TDWR DFW): 33.5 km
- KFWS (NEXRAD Dallas/Fort Worth): 52.4 km
- KTLX (NEXRAD OKC/Norman): 287.3 km

### DFW airport area (32.9, -97.04)
- TDAL (TDWR Dallas Love): 7.3 km
- TDFW (TDWR DFW): 21.6 km
- KFWS (NEXRAD Dallas/Fort Worth): 43.9 km

### OKC (35.47, -97.52)
- TOKC (TDWR OKC): 21.6 km
- KOUN (NEXRAD Norman research): 26.5 km
- KTLX (NEXRAD OKC/Norman): 26.7 km

### Chicago (41.88, -87.63)
- TORD (TDWR O'Hare): 21.0 km
- TMDW (TDWR Midway): 26.8 km
- KLOT (NEXRAD Chicago): 48.7 km

Interpretation: OKC has KOUN/KTLX within ~0.2 km distance delta (26.5 vs 26.7 km) — classic metro thrash case. DFW/Chicago have TDWRs very close to the camera; TDWR handoff would thrash and is not the right default ownership for regional radar.

## Changes (code)
- `lib/radar/auto-radar-policy.ts` (refined): smart ownership + hysteresis + settle + lock.
  - `AUTO_SWITCH_MIN_GAIN_KM = 30`
  - `AUTO_SWITCH_OWNERSHIP_GAIN_KM = 45` (required gain when current site is already in comfortable coverage)
  - `AUTO_SWITCH_OWNERSHIP_RADIUS_KM = 180` (comfortable ownership radius)
  - `AUTO_SWITCH_MIN_INTERVAL_MS = 2000` (settle/cooldown)
  - explicit `locked` / `enabled` reasons; no auto-switch when locked/disabled/same/no-site.
- `app/page.tsx`: auto-handoff now considers **NEXRAD only** (`nearestRadarSite(lat, lon, { network: 'NEXRAD' })`) for automatic ownership. TDWR remains manually selectable (explicit action) but will not be auto-selected/thrashed during pans. Policy decision is applied; site switches only on `action === 'switch'`.
- Existing Phase 24B controls retained: Radar Workspace `Lock radar` (`data-radar-lock`) + card LOCKED badge; locking forces auto-follow off.

## How this addresses the named metros
- **OKC (KTLX/KOUN):** nearest delta is ~0.2 km while both are within 180 km ownership radius => policy requires 45 km gain, so it keeps current site (`metro-stability`). No thrash.
- **DFW/Chicago:** TDWRs are excluded from auto-handoff ownership; NEXRAD owner (KFWS/KLOT) remains stable unless there is real >30-45km gain. Manual TDWR selection still works.
- **Settle:** 2000 ms minimum interval prevents rapid re-switch during camera movement.
- **Lock:** operator can hard-stop all auto handoff.

## Classification
**IMPROVED / WORKING FOR METRO THRASH CASES (policy-verified).** Remaining limitation: ownership is distance/settle heuristic (not a geographic voronoi/storm-object ownership model). Manual/explicit site selection always wins.
