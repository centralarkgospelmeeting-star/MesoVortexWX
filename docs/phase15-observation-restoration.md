# Phase 15 Observation Coverage Report

## Scope

Phase 15 restored and verified surface-observation functionality with focus on:

- METAR inventory and ingestion
- Little Rock Air Force Base (`KLRF`)
- Jacksonville-area stations
- METAR filters
- Zoom thresholds
- Station rendering
- Personal Weather Stations

## Root Cause

METAR ingestion was not missing from the upstream feed. `lib/metar/surface-feed.ts` sent a fixed AviationWeather `zoom=6` parameter for every bbox request.

AviationWeather's `zoom` controls station density. A fixed low zoom dropped real stations in small/regional viewports:

- Little Rock AFB `KLRF` was omitted from the app's Little Rock bbox response.
- Jacksonville-area bbox at fixed zoom 6 returned only `KJAX`.
- The app's own bbox at the default Little Rock view returned 67 unique stations before the fix and 125 after.

## Fix

- Added `upstreamBboxZoom(bbox)` in `lib/metar/surface-feed.ts`.
- Derives AviationWeather zoom from the requested bbox extent:
  - span ≤ 0.25° → zoom 10
  - span ≤ 0.5° → zoom 9
  - span ≤ 1.5° → zoom 8
  - span ≤ 8° → zoom 7
  - larger extents → zoom 6
- `buildUpstreamUrl()` now uses that derived zoom instead of hard-coded zoom 6.
- Density and 3-decimal bbox rounding remain explicit to avoid AWC failures.
- No station is fabricated and no station id is invented.

## Status

| Area | Status | Evidence |
|---|---|---|
| METAR source + ingestion | **WORKING** | Real AviationWeather feed returns `KLRF`, Jacksonville-area stations, and 125 Little Rock-area stations after the zoom fix. |
| METAR filters | **WORKING** | `source=metar`, `source=asos`, `ids`, `bbox`, and `hours` remain real upstream filters; latest report per station id is kept. |
| Zoom thresholds | **WORKING** | Upstream zoom is now derived from bbox extent; declustering remains zoom-aware with individual stations at zoom ≥ 9. |
| Station rendering | **WORKING** | Canvas station-model rendering continues to use real normalized station plots. |
| Personal Weather Stations | **PARTIAL** | Verified atmowx source is ingested and classified, but the public network has only 5 stations at probe time. |
| ASOS/AWOS subset views | **PARTIAL** | Real METAR/IEM metadata subsets; not independent networks. |
| Weather Underground/Tempest/Davis PWS vendors | **UNAVAILABLE** | No verified keyless feed. |

## Verification

### Before

Worktree at previous commit `21bc943`:

- `32.184,-97.035,37.488,-87.489` bbox returned 67 unique stations.
- `KLRF` was absent.
- Surface panel search for `KLRF` returned no station and `0/67 plotted`.

### After

Current build:

- `32.184,-97.035,37.489,-87.489` bbox returned 125 unique stations.
- `KLRF` is present.
- Surface panel search for `KLRF` displays `Little Rock AFB, AR, US`, METAR report, location, age, temperature, wind, pressure status, and LIFR category.
- Jacksonville-wide bbox returned 7 unique stations: `KVQQ`, `KFHB`, `KJAX`, `KCRG`, `KNEN`, `KNIP`, `KNRB`.

### Automated verification

- `npm run typecheck`: PASS
- `npm run test:verify`: PASS
- `npm run build`: PASS
- `node scripts/test-phase15-observation-restoration.mjs`: PASS

## Screenshots

Before:

- `docs/phase15-observation-screenshots/phase15-before-map-little-rock.jpeg`
- `docs/phase15-observation-screenshots/phase15-before-metar-klrf-missing.jpeg`

After:

- `docs/phase15-observation-screenshots/phase15-after-map-little-rock.jpeg`
- `docs/phase15-observation-screenshots/phase15-after-metar-klrf-available.jpeg`

## Honesty

- No synthetic stations or observations were added.
- Missing fields remain `DATA UNAVAILABLE`.
- PWS coverage is reported as sparse rather than inflated into a national network.