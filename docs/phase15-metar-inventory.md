# Phase 15 METAR Inventory Report

## Source

- Upstream: `https://aviationweather.gov/api/data/metar`
- App endpoints:
  - `/api/metar/geojson`
  - `/api/asos/geojson`
- Ingestion module: `lib/metar/surface-feed.ts`
- App request wiring: `app/page.tsx`

## Requested Stations

Verified through the local application API during Phase 15.

`/api/metar/geojson?ids=KLRF,KJAX,KNIP,KCRG,KVQQ,KLIT`

| Station | Site | Lat | Lon | Obs time | Flight category |
|---|---|---:|---:|---|---|
| KLRF | Little Rock AFB, AR, US | 34.92000 | -92.13100 | 2026-12-04T03:55:00Z | LIFR |
| KLIT | Little Rock/Clinton Natl, AR, US | 34.72726 | -92.23582 | 2026-12-04T03:53:00Z | IFR |
| KJAX | Jacksonville Intl, FL, US | 30.49529 | -81.69373 | 2026-12-04T04:11:00Z | LIFR |
| KVQQ | Jacksonville/Cecil Arpt, FL, US | 30.20353 | -81.87254 | 2026-12-04T04:15:00Z | LIFR |
| KCRG | Jacksonville/Executive at Craig Arpt, FL, US | 30.33708 | -81.51276 | 2026-12-04T04:06:00Z | VFR |
| KNIP | Jacksonville, FL, US | 30.23464 | -81.67463 | 2026-12-04T03:53:00Z | VFR |

The real `KLRF` report was a METAR with `AUTO 14010KT 7SM RA OVC004`, rain remarks, altimeter `29.8932 inHg`, and temperature `16.2°C`.

## Jacksonville Area Inventory

`/api/metar/geojson?bbox=30.0,-82.5,31.0,-81.0`

Returned 7 real unique stations:

| Station | Site | Coordinates | Obs time | Flight category |
|---|---|---|---|---|
| KVQQ | Jacksonville/Cecil Arpt, FL, US | 30.20353, -81.87254 | 2026-12-04T04:15:00Z | LIFR |
| KFHB | Fernandina Beach Muni, FL, US | 30.61306, -81.46233 | 2026-12-04T04:15:00Z | LIFR |
| KJAX | Jacksonville Intl, FL, US | 30.49529, -81.69373 | 2026-12-04T04:11:00Z | LIFR |
| KCRG | Jacksonville/Executive at Craig Arpt, FL, US | 30.33708, -81.51276 | 2026-12-04T04:06:00Z | VFR |
| KNEN | Whitehouse Naval, FL, US | 30.34900, -81.86700 | 2026-12-04T03:56:00Z | DATA UNAVAILABLE |
| KNIP | Jacksonville, FL, US | 30.23464, -81.67463 | 2026-12-04T03:53:00Z | VFR |
| KNRB | Mayport, FL, US | 30.39600, -81.42300 | 2026-12-04T03:52:00Z | VFR |

`KNEN` carries `DATA UNAVAILABLE` flight category because the upstream report lacks the required visibility/ceiling pairing used by the honest category calculator.

## Little Rock Area Inventory

`/api/metar/geojson?bbox=32.184,-97.035,37.488,-87.489`

- Before fix: 67 unique stations, no `KLRF`.
- After fix: 125 unique stations, includes `KLRF`.

Close view:

`/api/metar/geojson?bbox=34.451,-92.975,35.389,-91.287`

Returned 7 unique stations:

`KLRF`, `KLIT`, `KSGT`, `KSUZ`, `KSRC`, `KCXW`, `K4M3`.

## Ingestion Contract

- Real station id is taken from upstream `id`, `icaoId`, `stationId`, or feature id.
- Real coordinates are taken from upstream geometry.
- Features without a usable station id or coordinates are dropped.
- The newest real report per station id is kept.
- `source=asos` filters genuine `AUTO`, `AO1`, and `AO2` reports only.
- No station or reported field is synthesized.

## Filters and Zoom Thresholds

- Camera zoom computes an observation bbox.
- Overview requests remain world-scale.
- The request bbox determines the upstream AviationWeather zoom through `upstreamBboxZoom()`.
- Canvas declustering remains zoom-aware; every station is individually drawn at zoom ≥ 9.
- Map clustering is density-only; it does not invent or delete stations from the underlying feed.

## METAR Classification

| Item | Status |
|---|---|
| METAR source and ingestion | **WORKING** |
| METAR inventory after fix | **WORKING** |
| ASOS subset view | **PARTIAL** |
| Station rendering | **WORKING** |
| Missing station reports | Honest `DATA UNAVAILABLE` |