# Phase 24B Camera Integration Audit

## Scope
Audit of live DOT/traffic/weather camera feasibility for MesoVortexWX. No camera rendering was wired (not required for P0/P1; status remains honest).

## Current repo state (evidence)
- `lib/data-sources.ts` registers `live-cameras` (category Cameras) with source "Caltrans and Iowa DOT traffic, ALERTCalifornia (UC San Diego) wildfire, USGS river and USGS AshCam volcano cameras; images load from each owner, credited on the card", status `NOT_IMPLEMENTED`, notes "External reference capability; not verified/wired in MesoVortexWX."
- There is no camera layer/component/API route in `components/` or `app/api/` (search: no `live-cameras`/camera feed wiring beyond camera-as-map-view naming such as `onCameraChange`/pitch). `docs/CAPABILITY_MATRIX.md` lists it as NOT_IMPLEMENTED.

## Candidate sources / feasibility

| Source | What it covers | Access/licensing (practical) | Coverage | Feasibility | Notes |
|---|---|---|---|---|---|
| State DOT 511 / traffic cams (e.g., Caltrans, Iowa DOT, others via 511) | Roadway/traffic, some weather visibility | Varies by state; many expose public image URLs/feeds but terms differ; some require key/agree-to-terms | State-by-state, strongest on highways/metros | MEDIUM (per-state adapters) | Good for road/visibility confirmation; not a uniform national API. Needs per-state endpoint/ToS review and attribution. |
| ALERTCalifornia (UC San Diego) | Wildfire/terrain cameras, CA | Public-facing camera pages/images; program has its own terms/attribution | California, wildfire-prone terrain | MEDIUM | Valuable for fire weather/smoke; CA-only. Must confirm embed/image hotlink terms and credit. |
| USGS (river/volcano AshCam) | River gauges visuals, volcanic ash cams | USGS public domain/USGS terms (generally permissive with credit) | Selected rivers/volcano sites | MEDIUM-HIGH for a small curated set | Sparse but trustworthy; easy to attribute; not dense weather coverage. |
| NWS/FAA weather cams (where available) | Airport/weather visibility | Public (aviationweather/NWS) where published | Limited/uneven | LOW-MEDIUM | Coverage is patchy; many locations lack stable public stills. |
| Private aggregators (Windy cams, etc.) | Mixed global webcams | Licensing restrictive/paid; embed limits | Broad | LOW for product integration | Licensing/redistribution risk; avoid as a core dependency. |

## Recommendation
- Keep `live-cameras` NOT_IMPLEMENTED until a specific, licensed feed is wired end-to-end (catalog -> layer toggle -> markers/cards -> attribution -> refresh/error states).
- Best first real slice: a small curated set with clear terms + attribution (USGS river/ash cams or one state's DOT 511) behind a capability-gated layer, not a blanket "all cameras" claim.
- Do not hotlink or scrape sources with unclear redistribution terms; store only metadata/URLs needed for display and show per-owner attribution (already noted in source registry).

## Verdict
Audit complete; no safe/verified national camera integration is wired in this pass. Status remains NOT_IMPLEMENTED/honest.
