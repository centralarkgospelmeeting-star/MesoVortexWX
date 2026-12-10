# Phase 21A — Verification

## 1. Commands

| Command | Result |
|---|---|
| `npm run typecheck` (`npx tsc --noEmit`) | **clean**, 0 errors |
| `npm run test:verify` | **pass**, 48 suites (46 previous + `test-phase21-workstation.mjs` + `test-phase21a-workflow.mjs`) |
| `npm run build` | **pass** (`BUILD=0`) |
| Production server | `HTTP 200` on `http://localhost:3000/` |

New suite: `scripts/test-phase21a-workflow.mjs` — 9 checks, registered at the end
of the `test:verify` chain. It pins the alert→radar activation, the out-of-range
guard, the auto-radar and expert-pane paths, the click-time warm-up, the loading
chip's arming/clearing conditions, the tilt-upgrade affordance, and that the
Phase 18C tilt-probe contract (strikethrough labels, reason tooltip, capability
matrix source) is unchanged.

## 2. Live tests run this phase (headless Chrome 158, CDP, 1600×1000)

| Test | Result |
|---|---|
| Click a Fairbanks AK warning from `radarSite: KLZK` | camera `[-166.23, 66.19]` z6; site stayed `KLZK` (the defect) |
| Same click after the fix | `site=PAEC`, chip `LOADING AEC RADAR` at T+0.9 s, `PAEC` tiles at T+7 s |
| Radar Workspace tilt block, Level II product | `0.5° 0.9° 1.3° 1.8°` all live, none struck |
| Same, legacy `ref` product | `0.9° 1.3° 1.8°` struck; `Use Super-Resolution Reflectivity for all 4 tilts` offered |
| After clicking the upgrade | all four tilts live |
| Tilt probe `KLZK` | `ref`: 0.5° 200, 0.9/1.3/1.8° 503 · Level II: all four available |
| Level II tilt data reality | `sr_ref` 4 tilts → 2322 / 471 / 128 / 3 opaque pixels |
| Cold tile fetch by site | KFWS 6.61 s, KTLX 7.88 s, KSHV 5.98 s; warm 0.03–0.08 s; after the 45 s TTL 5.85 s |
| Cold load | doc-ready 1504 ms, first radar tile 4470 ms, network settle 8020 ms |
| Layer toggle | 36–59 ms |
| Product switch | click 0.2 ms, readout 31 ms, 48 tiles settled 2.9 s |
| Radar switch | click 0.4 ms, camera 1.8 s, first new-site tile 8.3 s |
| Warning jump | click 2.9 ms, details open 240 ms, camera landed 0.9 s |

## 3. Screenshots

`docs/phase21a-screenshots/`

| File | Contents |
|---|---|
| `phase21a-00-before-alert-click.png` | baseline: KLZK loaded, Alaska warnings listed |
| `phase21a-01-alert-workflow-loading.png` | after the click: Alert Details open, `RADAR SITE PAEC`, `LOADING AEC RADAR` chip |
| `phase21a-02-alert-workflow-activated.png` | T+7 s: PAEC radar tiles present |
| `phase21a-03-alert-radar-activated.png` | earlier run of the same chain, radar visible over the warning polygon |
| `phase21a-04-site-switch-search.png` | search-driven site switch to KFWS with no radar yet (the pre-fix symptom) |
| `phase21a-05-responsiveness.png` | app state during the responsiveness measurements |
| `phase21a-06-tilts-legacy.png` | legacy `ref`: only 0.5° live |
| `phase21a-07-tilt-upgrade-offer.png` | the tilt-upgrade offer in the tilt block |
| `phase21a-08-tilt-upgrade-applied.png` | after the upgrade: all four tilts live |

## 4. Not verified here

- Radar tile rendering under a real GPU (headless software-GL only) — tile
  arrival times are therefore upper bounds.
- FastScan's arrival-driven reveal is a **recommendation**, not implemented; the
  6 s timer behaviour is asserted from source, not from a live new-scan event
  (no new scan arrived during the test window).
- Sunrise/sunset maths, the clock and the theme are proposals with a stated
  verification plan; no code was written for them.