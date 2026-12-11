# Phase 24C Camera Integration Feasibility Audit

## Current state
- `lib/data-sources.ts`: `live-cameras` = NOT_IMPLEMENTED (Caltrans/IA DOT traffic, ALERTCalifornia wildfire, USGS river/ash cam; images load from owner; attribution required). No camera layer/API/UI in `components/` or `app/api/`.
- Capability matrix lists live cameras as NOT_IMPLEMENTED.

## Audit

| Source class | Examples | Coverage | Licensing / access | Feasibility | Operational value |
|---|---|---|---|---|---|
| State DOT 511 / traffic cams | Caltrans QuickMap, Iowa 511, state 511 APIs | Good on highways/urban corridors; varies by state | Mixed: public images often viewable; API terms/keys vary by state; hotlinking/redistribution terms differ | MEDIUM (per-state adapter + attribution + ToS review) | High for road impacts, visibility, snow/ice, tornado damage roads; moderate for storm structure |
| Traffic/municipal cams | city DOT, tollway | Metro-specific | Often restricted/contracted; inconsistent APIs | LOW-MEDIUM | Situational, patchy |
| Tower/web weather cams | private/weather station cams | Sparse | Usually permission/paid; licensing restrictive | LOW | Nice-to-have, not reliable system-wide |
| Weather/alert cams | ALERTCalifornia | California-focused wildfire/terrain | Public imagery with attribution/terms; must confirm embed rules | MEDIUM (single-network integration) | High for wildfire/smoke/terrain visuals in CA only |
| USGS river/volcano cams | USGS HIVIS/ash cams | Sparse national | Generally public/USGS; attribution straightforward | MEDIUM-HIGH for curated small set | Niche but trustworthy; low severe-storm value |
| FAA/NWS/airport cams | FAA weather cams (AK/HI/limited CONUS) | Limited/uneven | Public where available | LOW-MEDIUM | Useful for aviation/visibility where present |

## Recommendation
- Do NOT claim live cameras implemented. 
- Best feasible first slice: curated layer with explicit owner attribution and per-source terms (start with USGS + one DOT 511 pilot), capability-gated, no scraping behind unclear terms.
- Avoid private aggregators with restrictive redistribution.

## Verdict
**FEASIBLE IN SLICES, NOT READY AS A BROAD FEATURE.** Keep NOT_IMPLEMENTED until a licensed/attributed source is wired end-to-end.
