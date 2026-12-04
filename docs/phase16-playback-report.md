# Phase 16 Playback Report

## Scope

Determine playback feasibility from verified GOES archive sources without fabricating loops.

## Root Cause Fixed

`fetchGoesArchiveInventory()` previously used the bare S3 product prefix when no start date was supplied. S3 ListObjectsV2 returns keys lexicographically, so that produced the oldest archive objects instead of the latest archive. Example before fix:

- prefix `ABI-L2-CMIPC/`
- first frames from `2024`

Phase 16 now defaults to the current UTC day:

- prefix `ABI-L2-CMIPC/2026/338/04`
- first frames from `2026-12-04`

S3 parsing was also corrected to pair each `<Key>` with its `<Size>` from the same `<Contents>` element. Previously, separate key and size scans could misalign sizes if a common-prefix key appeared.

## Archive Inventory Verified

| Product | Bird | Result |
|---|---|---|
| `CMIPC` | GOES-East | 12 objects listed for current UTC day |
| `CMIPC` | GOES-West | 8 objects listed for current UTC day |
| `GLM-L2-LCFA` | GOES-East | 8 objects listed for current UTC hour |
| `CMIPC` with explicit `start=2024-10-10T21:00:00Z` | GOES-East | 4 historical objects listed |

Current-day CMIPC example range:

- start: `2026-12-04T04:01:18.000Z`
- end: `2026-12-04T04:51:18.000Z`

## Playback Controls Verified

`SatelliteHistoryPanel` implements:

- archive inventory display
- frame inventory list
- timeline range slider
- play/pause
- step previous/next
- first/last frame
- speed selection
- loop toggle

The panel advances only over real listed frames. There is no generated intermediate frame.

## Playback Classification

| Capability | Status |
|---|---|
| Archive inventory | **WORKING** |
| Archive timestamps | **WORKING** |
| History timeline | **WORKING** |
| Frame stepping | **WORKING** |
| Inventory playback metadata | **PARTIAL** |
| On-map historical frame rendering | **UNAVAILABLE** |
| Historical loop tiles | **UNAVAILABLE** |
| Synthetic loop creation | **UNAVAILABLE** and prohibited |

## Why on-map playback is UNAVAILABLE

The verified archive objects are raw NetCDF inventory entries. The browser map pipeline does not render historical NetCDF frames. The app therefore does not present raw S3 object listings as an on-map satellite animation.

## Screenshot

- `docs/phase16-satellite-screenshots/phase16-after-goes-history-latest-day.jpeg`

The screenshot shows the latest UTC day inventory, timestamps, and playback controls.