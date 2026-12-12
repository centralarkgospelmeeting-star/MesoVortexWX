# Phase 25 Camera Implementation Plan (Roadmap Only — No Implementation)

## Current state
`live-cameras` is `NOT_IMPLEMENTED` in `lib/data-sources.ts:541`. No
camera layer, API route, or UI exists. This roadmap prioritizes future
work; nothing here is implemented or claimed.

## Priority order

### P1 — DOT / 511 traffic cameras (first slice)
- **Sources:** state 511 systems (e.g. Iowa 511, Caltrans QuickMap, TXDOT).
- **Why first:** best coverage-per-effort on highways/metros; highest
  operational value (road flooding, snow/ice visibility, storm damage,
  debris). Many publish public JSON/image endpoints.
- **Gate:** per-state ToS review (hotlink/embed/redistribution varies);
  attribution on every marker/popup; link-out fallback where embedding is
  unclear. Start with ONE state with explicit public terms as a pilot.

### P2 — Traffic / municipal cameras
- Metro DOT/tollway cams. Value for urban flash-flood/road impacts.
- Patchier APIs and terms than state 511; add state-by-state only after
  the P1 pilot proves the adapter + attribution pattern.

### P3 — Weather cameras (RWIS / FAA / airport-adjacent)
- Visibility/ceiling/snow confirmation where coverage exists (uneven in
  CONUS, better in AK/West). Fragmented feeds; normalize into the same
  schema after P1/P2.

### P4 — Tower / skycam / private weather cams (last, permission-only)
- TV-tower and private cams: visually appealing for storm structure but
  licensing is frequently restrictive/paid and coverage is sparse.
- **Rule:** explicit permission/licensing only — no scraping, no
  aggregator embeds without redistribution rights. (ALERTCalifornia and
  narrow USGS cams are possible curated exceptions with attribution.)

## Implementation phases (when approved)

- **A. Foundation:** per-source registry entries (`terms`, `attribution`,
  `allowedUse`, refresh/staleness); normalized schema
  `{id,name,lat,lon,bearing,source,owner,license,attribution,imageUrl,updatedAt,status}`;
  capability stays `NOT_IMPLEMENTED` until end-to-end.
- **B. DOT pilot (one state):** server metadata proxy with cache +
  coordinate/timestamp validation; opt-in overlay; stale/offline markers;
  click-through to owner image/page.
- **C. Hardening:** health/staleness surfacing (`DATA UNAVAILABLE`),
  rate-limit/cache discipline, provenance on every popup.
- **D. Expand:** more DOT states (adapter per state), then RWIS/FAA;
  tower/private only with licenses.

## Risks
Licensing variance (primary blocker), stale cameras creating false
confidence, hotlink breakage/ToS violations, sparse rural coverage.

## Recommendation
Approve a single-state DOT 511 pilot only after ToS/attribution review,
link-out-first. Do not build a broad camera layer speculatively.
