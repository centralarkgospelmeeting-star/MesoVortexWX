# Phase 16 Satellite Recovery S3 Report

## Scope

Phase 16 continued GOES-only satellite restoration. No new satellite constellations were added. No Meteosat, Himawari, or FengYun work was expanded.

Investigated:

- GeoColor
- True Color
- GLM
- Satellite history/archive inventory
- Playback
- Timeline

## Findings

### GeoColor

NASA GIBS GeoColor was verified, but the app marked it `DATA UNAVAILABLE` because the in-sector availability probe requested the wrong GIBS path order. GIBS WMTS EPSG:3857 uses `z/row/column`, not MapLibre's `z/column/row` order.

Fixed by adding `applySatelliteProbeTile()` and using it for satellite probes. GeoColor now probes and renders successfully.

### True Color

The IEM `goes_*_true_color` tile layer returned one identical PNG for every bird, sector, and sampled coordinate. It is a placeholder, not imagery. NASA GIBS capabilities list GOES GeoColor but no GOES ABI True Color layer.

True Color is now honestly `UNAVAILABLE`.

### GLM

Raw GOES-R GLM-L2-LCFA objects are verified in NOAA AWS S3. The application cannot currently render GLM flashes because its verified GLM parser runtime is absent. The route returns `DATA UNAVAILABLE` without fabricating flashes, density, or FED.

### History and Playback

Satellite history previously listed the bare S3 product prefix, which returned the oldest lexicographic objects instead of the latest archive. Phase 16 changed the default listing to the current UTC day and fixed S3 `Key`/`Size` parsing to pair them from the same `<Contents>` element.

History panel timeline, frame stepping, play/pause, loop, and speed controls are functional over real inventory metadata. On-map rendering of historical NetCDF frames is not implemented and remains `UNAVAILABLE`.

## Status Matrix

| Capability | Status |
|---|---|
| GOES-East imagery for verified channels/sectors | **PARTIAL** |
| GOES-West imagery for verified channels/sectors | **PARTIAL** |
| GeoColor rendering | **PARTIAL** |
| NASA GIBS GeoColor integration | **WORKING** |
| GeoColor night lights | **PARTIAL** |
| True Color | **UNAVAILABLE** |
| GLM raw archive source | **WORKING** |
| GLM app flash points | **UNAVAILABLE** |
| GLM app density descriptor | **UNAVAILABLE** |
| GLM extent density / official FED | **UNAVAILABLE** |
| Satellite archive inventory | **WORKING** |
| Archive timestamps | **WORKING** |
| History timeline + frame stepping | **WORKING** |
| Playback over inventory metadata | **PARTIAL** |
| On-map historical frame playback | **UNAVAILABLE** |

## Screenshots

- `docs/phase16-satellite-screenshots/phase16-before-geocolor-data-unavailable.jpeg`
- `docs/phase16-satellite-screenshots/phase16-after-geocolor-rendered.jpeg`
- `docs/phase16-satellite-screenshots/phase16-after-true-color-data-unavailable.jpeg`
- `docs/phase16-satellite-screenshots/phase16-after-goes-history-latest-day.jpeg`

## Honesty

No new satellite constellations were added. No placeholder tile was renamed into a real product. No synthetic loops, frames, flashes, density, or FED were created.