# Phase 16 GeoColor Report

## Source

- Product: NASA GIBS WMTS
- Layers:
  - `GOES-East_ABI_GeoColor`
  - `GOES-West_ABI_GeoColor`
- Tile endpoint:
  - `https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/{layer}/default/default/GoogleMapsCompatible_Level7/{z}/{y}/{x}.png`
- Projection: EPSG:3857
- Tile matrix set: GoogleMapsCompatible_Level7
- Authentication: none

## Verified

- GIBS `WMTSCapabilities.xml` returned HTTP 200 and listed both GOES GeoColor layers.
- Live GetTile requests returned HTTP 200 `image/png` for GOES-East and GOES-West.
- The tile matrix set contains zoom levels 0-7 only.
- Requesting zoom 8 returned HTTP 400, so GeoColor maxzoom is capped at 7 in the app.
- App GeoColor now requests real GIBS tiles after the probe-order fix.

## Root Cause Fixed

The in-sector availability probe previously replaced the wrong template pattern for GIBS:

- Old behavior: `tileUrl.replace('{z}/{x}/{y}', probeTile)`
- GIBS path order: `{z}/{y}/{x}`
- Result: the probe requested literal `{z}`/`{y}`/`{x}` text, received HTTP 400, and incorrectly marked GeoColor `DATA UNAVAILABLE`.

The new `applySatelliteProbeTile()` swaps the stored `z/x/y` probe into GIBS `z/row/column` order.

## Rendering and Transitions

- Renders through the existing satellite raster pipeline.
- MapLibre receives GIBS row/column order correctly.
- Product-level maxzoom prevents false unavailability at zoom 8.
- GOES-East and GOES-West selections use their real GIBS layers.
- Mesoscale sectors and non-GOES birds do not emit a GeoColor tile URL.

## Night Lights

NASA/CIRA GeoColor uses static night lights for the nighttime side of the product. Those background lights are not real-time observations, so night-light behavior remains a documented limitation.

## Status

| Capability | Status |
|---|---|
| NASA GIBS integration | **WORKING** |
| EPSG:3857 rendering | **WORKING** |
| Day/Night transition | **PARTIAL** |
| Night lights | **PARTIAL** |
| GeoColor overall | **PARTIAL** |
| Mesoscale GeoColor | **UNAVAILABLE** |
| Himawari/Meteosat GeoColor | **UNAVAILABLE** |

## Verification

- Before screenshot showed `DATA UNAVAILABLE` for GeoColor.
- After screenshot showed GeoColor selected with real GIBS tile requests returning HTTP 200.
- Regression contract verifies the GIBS template, maxzoom 7, and probe row/column swap.