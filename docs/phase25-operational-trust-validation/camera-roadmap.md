# Phase 25 Camera Implementation Plan (Roadmap Only)

## Status
**No camera implementation in Phase 25.** Live cameras remain `NOT_IMPLEMENTED` (per `lib/data-sources.ts`). This is a practical roadmap.

## Goal
Add trusted, attributable camera context for operational awareness without violating source terms or adding noisy/uncertain feeds.

## Candidate source classes

### 1) DOT / 511 traffic cameras (highest practical value)
- **Examples:** state 511 feeds (Iowa 511, Caltrans QuickMap, TXDOT, ODOT, etc.).
- **Coverage:** strong on highways/metros; patchy rural.
- **Licensing/access:** varies by state. Some public JSON/image endpoints; others require key/ToS acceptance; redistribution/hotlink rules differ.
- **Value:** road conditions, flooding/snow/visibility/tornado damage context.
- **Plan:** start with 1-2 states with clear public terms (pilot) via server-side metadata proxy + image URL pass-through where allowed; cache thumbnails/metadata only.

### 2) Weather / RWIS / airport-adjacent cams
- **Examples:** FAA weather cams (where available), RWIS stations.
- **Coverage:** limited/uneven CONUS; better in AK/West.
- **Licensing/access:** often public but fragmented.
- **Value:** visibility/ceiling/icing/snow confirmation.
- **Plan:** phase 2 after DOT pilot; normalize metadata schema.

### 3) Tower / skycams (TV/spotter)
- **Examples:** local TV tower cams, private weather cams.
- **Coverage:** sparse, metro-biased.
- **Licensing/access:** frequently restricted/paid; embedding may be prohibited.
- **Value:** visual storm structure, but legal risk/high maintenance.
- **Plan:** only with explicit permission/licensing; avoid scraping.

### 4) Wildfire/terrain cameras
- **Examples:** ALERTCalifornia.
- **Coverage:** California-focused.
- **Licensing/access:** public imagery with attribution/terms (confirm embed).
- **Value:** high for smoke/fire, low for CONUS severe storms.
- **Plan:** optional regional layer with strict attribution.

## Implementation phases (when approved)

### Phase A — Foundation (no user-facing claims)
- Add camera source registry entries with per-source `terms/attribution/refresh/allowedUse` metadata.
- Capability matrix remains honest (`NOT_IMPLEMENTED` until end-to-end).
- Define normalized schema: `{id,name,lat,lon,bearing,source,owner,license,attribution,imageUrl,thumbnailUrl,updatedAt,status}`.

### Phase B — Pilot (single DOT)
- Pick one DOT with clear public API/terms.
- Server route: fetch catalog metadata (cached), validate coordinates/timestamps, expose normalized GeoJSON.
- UI: opt-in overlay with attribution, stale badge, click-to-open source image/page.
- Safety: no auto-embed if terms unclear; link-out fallback.

### Phase C — Trust/ops hardening
- Health checks/staleness (`DATA UNAVAILABLE`/stale markers).
- Rate limiting/caching; no hotlink abuse.
- Provenance shown on every camera popup (owner, timestamp, license/link).

### Phase D — Expand
- Add more DOT states by adapter.
- Consider RWIS/FAA only where licensing is clear.

## Risks / constraints
- Licensing/ToS variability (biggest blocker).
- Stale/offline cameras create false confidence.
- Image hosting/hotlinking may break or violate terms.
- Privacy/location sensitivities for non-public cams.

## Recommendation
Implement **DOT 511 pilot only after ToS/attribution review**, with link-out-first behavior and explicit provenance. Do not aggregate tower/private cams without permission.
