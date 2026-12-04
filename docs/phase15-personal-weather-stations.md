# Phase 15 Personal Weather Station Report

## Source

- Public verified source: `https://atmowx.net/xrpc/net.atmowx.queryStations`
- App endpoint: `/api/surface/pws`
- Adapter: `lib/surface/atmowx.ts`
- Source response handler: `lib/surface/pws-response.ts`

This is a keyless public AT Protocol station feed. It is not a global PWS aggregator.

## Classification

| Item | Status |
|---|---|
| PWS source | **WORKING** as verified, but **sparse** |
| PWS ingestion | **WORKING** |
| PWS rendering | **WORKING** |
| PWS visibility | **WORKING** through the PWS layer and OBSERVATIONS master toggle |
| PWS classification | **WORKING** from real upstream station kind |
| PWS coverage | **PARTIAL** — only 5 stations at Phase 15 probe time |
| Weather Underground, Tempest, Davis | **UNAVAILABLE** — no verified keyless feed |

## Current Inventory

Verified request: `/api/surface/pws`

Total returned features: **5**

| Station id | Site | Coordinates | Elevation | Temp | RH | Wind speed | Observed |
|---|---|---|---:|---:|---:|---:|---|
| 3mslizizw3k24 | pdxhackerspace.org - Kenton, Portland | 45.578101, -122.681824 | 52 m | 7.6°C | 85% | 0.0 kt | 2026-12-04T04:15:00Z |
| 3mtlxz4m4hkpe | Eext, Drenthe | 52.982, 6.653 | 14 m | 2.5°C | 97% | 1.9 kt | 2026-12-04T04:13:59Z |
| 3msli2n5s722r | romkey.com — Arbor Lodge, Portland | 45.57, -122.69 | 52 m | 7.2°C | 89% | 0.0 kt | 2026-12-04T04:17:00Z |
| 3mtimo3bg6c22 | Timber-Orchards Vancouver | 45.70, -122.56 | 80 m | 6.3°C | 99% | 0.0 kt | 2026-12-04T04:15:00Z |
| 3mremies2t222 | Boise, Portland, Oregon | 45.55, -122.67 | 61 m | 7.5°C | 87% | 0.0 kt | 2026-12-04T04:17:03Z |

Station type is emitted from the real upstream `kind` field as `PWS (amateur)`.

## Bbox Verification

| Bbox | Returned stations |
|---|---:|
| Global | 5 |
| Portland-area `44,-124,47,-122` | 4 |
| Jacksonville-area `30,-85,36,-80` | 0 |

The zero result for Jacksonville is real upstream coverage, not a rendering failure.

## Ingestion

- Station id is derived from the real upstream URI.
- Latitude and longitude must be finite and geographically valid.
- bbox filtering uses the real requested geographic bounds.
- Temperature, dew point, relative humidity, wind direction, wind speed, wind gust, elevation, precipitation hour, and observed time are decoded from the real latest observation.
- Scaled Lexicon integers are decoded with the real `scale` exponent.
- Missing values remain unavailable; no value is inferred or fabricated.

## Rendering and Visibility

- PWS features receive `surfaceLayer: 'pws'` and `surfaceNetwork: 'pws'`.
- These real tags drive classification and network-priority resolution.
- `RadarMap` renders PWS stations through the same canvas station-model workflow.
- PWS visibility is controlled by:
  - `OBSERVATIONS` master toggle
  - advanced `PWS` layer toggle
- Stale observations remain honest through the station-model quality logic.

## Honesty Statement

No synthetic PWS stations were added. The source network is sparse and the report states that limitation explicitly.