# Spring Readiness — Unified Observations

## Deliverable

`GET /api/surface/observations?lat=…&lon=…&radiusKm=…` — a single unified
observations endpoint that fans out to every verified surface observation
network, deduplicates stations, and returns a merged observation collection
with an honest network availability section.

## Parameters

| Parameter | Required | Description |
|-----------|----------|-------------|
| `lat` | yes | Center latitude |
| `lon` | yes | Center longitude |
| `radiusKm` | yes | Search radius in km (1–1000) |
| `network` | no | Optional comma-separated filter (awos, mesonet, pws, buoy, marine) |

## Behavior

- Converts `lat/lon/radiusKm` to a bounding box (spherical-earth approximation)
- Fans out **concurrently** to all five networks:
  - **AWOS/METAR** — IEM AWOS metadata + AviationWeather.gov METAR
  - **Mesonet** — IEM current observations (IA_ASOS network)
  - **PWS** — atmowx public personal weather stations
  - **Buoy** — NOAA NDBC buoy observations
  - **Marine** — NOAA NDBC marine observations
- Each network is treated independently; one network's failure does not affect the others
- Canonicalizes every feature to a common schema: station id, station name, source, location, temperature, dewpoint, wind, pressure, observation time
- Deduplicates by stationId (case-insensitive), keeping the most recent observation
- Returns a network availability section: `available` if the network responded successfully, `unavailable` otherwise
- **No fabricated observations**: missing values are `null`, unavailable networks remain `unavailable`

## Output

GeoJSON `FeatureCollection` with `_meta` containing:
- `count`, `center`, `radiusKm`, `fetchedAt`
- `availability`: `{ awos: "available\|unavailable", mesonet: ..., pws: ..., buoy: ..., marine: ... }`
- `networks`: per-network detail with `ok`, `count`, `error`

## Verification

- `npm run typecheck` — PASS
- `npm run test:verify` — PASS (174 checks, including 17 new unified-observations contracts)
- `npm run build` — PASS
- Live endpoint tests:
  - `GET /api/surface/observations?lat=41.6&lon=-93.6&radiusKm=100` → 200, 31 stations (Des Moines area, all from AWOS)
  - `GET /api/surface/observations?lat=42.4&lon=-70.6&radiusKm=50` → 200, 5 stations (3 buoys + 2 marine near Boston)
  - `GET /api/surface/observations` (no params) → 400
  - `GET /api/surface/observations?lat=1&lon=1&radiusKm=0` → 400

## Files changed

- `app/api/surface/observations/route.ts` (new) — unified observations endpoint
- `lib/surface/awos-feed.ts` (new) — AWOS/METAR feed extracted to shared lib
- `app/api/surface/awos/route.ts` (modified) — refactored to delegate to lib (no behavior change)
- `package.json` (modified) — added unified-observations test to `test:verify`
- `scripts/test-spring-unified-observations.mjs` (new) — 17 contract checks

## Honesty rule

All five networks report `available` (they responded successfully). Networks with no stations in the requested bbox return 0 features — that is honest absence, not fabrication. Unavailable networks would report `unavailable`.
