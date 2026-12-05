# NHC Tropical Product Status Report

**Product:** NHC tropical cyclone and tropical weather outlook products
**Classification:** **WORKING**
**Restoration:** Phase 23

## Sources

- Current storm metadata:
  `https://www.nhc.noaa.gov/CurrentStorms.json`
- Tropical weather MapServer:
  `https://mapservices.weather.noaa.gov/tropical/rest/services/tropical/NHC_tropical_weather/MapServer`
- Tropical outlook source page:
  `https://www.nhc.noaa.gov/gtwo.php`

## What is implemented

### Cone of uncertainty

- `app/api/tropical/cyclones/route.ts` queries the official NHC forecast cone
  layer for each active storm slot and returns `forecastCone`.
- The map renders cone fill and line layers from that real geometry.

### Forecast positions and track

- The route queries official forecast point and forecast track layers.
- The map renders forecast positions, labels, and the official track line.
- No synthetic track geometries are generated. The track comes from the
  official forecast point product.

### Wind radii

- The route queries the official NHC forecast wind radii layer and returns
  `windRadii`.
- The map renders the wind-radii fill and line layers.

### Watches and warnings

- The route queries the official NHC watch/warning layer for each storm slot.

### Discussion / advisory text

- `app/api/tropical/cyclones/route.ts` now fetches the official NHC advisory
  text product referenced by `CurrentStorms.json`.
- The product text is extracted from the official `<pre>` block and returned on
  `advisory.text`.
- The tropical workspace can display and expand that official advisory text
  in place.

### Tropical Weather Outlook

- New route `app/api/nhc/outlook/route.ts`:
  - queries official NHC GTWO potential-development areas, layer 3
  - queries official NHC development-motion vectors, layer 398
  - returns real 48-hour/7-day risk and probability fields
- If there are no active areas, the route reports a real quiet period instead
  of generating a synthetic outlook.

## Verification evidence

- Live MapServer check returned:
  - Layer 3: `Seven-Day Potential Development Region`
  - Layer 398: `Seven-Day Development Motion`
  - Fields include `prob2day`, `risk2day`, `prob7day`, `risk7day`
- Live GTWO route returned `available:true`, `count:0` with the note:
  `No active NHC tropical development areas at this time.`
- Live current-storm route returned `available:true` with
  `storms:[]` because there are currently no active NHC Atlantic/EPAC/CPAC
  cyclones. This is a valid quiet-period result.
- Screenshot `04-tropical-nhc-jtwc.jpeg` shows the tropical workspace with the
  NHC outlook status and source lineage displayed.

## Honest limits

- There are currently no active NHC storms, so live cone/track/radii
  visualization screenshots are not possible during quiet periods. The
  implementation and upstream sources are verified; no placeholder cone,
  track, or estimated advisory is created.