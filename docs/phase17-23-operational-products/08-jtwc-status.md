# JTWC Tropical Product Status Report

**Product:** Joint Typhoon Warning Center public products
**Classification:** **PARTIAL**
**Restoration:** Phase 23

## Verified official source

- Public RSS:
  `https://www.metoc.navy.mil/jtwc/rss/jtwc.rss`
- Official product text files linked by that RSS, for example:
  `https://www.metoc.navy.mil/jtwc/products/sh0527web.txt`
  `https://www.metoc.navy.mil/jtwc/products/sh0527prog.txt`

JTWC's public page states that this RSS is the official public source for
JTWC tropical cyclone products.

## What was restored

### Product metadata

`app/api/tropical/jtwc/route.ts` now parses the official RSS and extracts:
- product title
- basin category
- storm identifier
- warning number
- issue time
- official product links
- warning text, prognostic reasoning, warning graphic, JMV data, Google Earth
  overlay and satellite imagery links

Items whose RSS description says `No Current Tropical Cyclone Warnings` are
excluded from the active list.

### Discussion products

- New official-text reader route:
  `app/api/tropical/jtwc/product/route.ts`
- It is host-restricted to `metoc.navy.mil` and file-restricted to `.txt`.
- `components/tropical/TropicalWorkspace.tsx` renders an expandable official
  product reader for:
  - TC Warning Text
  - Prognostic Reasoning
- Warning graphic links remain external official links.

### Forecast information currently available

JTWC's public RSS exposes warning text and prognostic reasoning products.
Those official text files include:
- warning position
- position accuracy and fix basis
- present wind distribution and quadrant wind radii
- forecast positions for 12/24/48/72 hours
- vector to next forecast position
- peak intensity and removal/landfall notes
- prognostic reasoning discussion

## Verification evidence

- Live RSS parse on the production server returned:
  - `available:true`
  - `activeCount:1`
  - storm: `05S (BERTRAND)`
  - warning: `05S`
  - issued: `04/2100Z`
  - warning text:
    `https://www.metoc.navy.mil/jtwc/products/sh0527web.txt`
  - prognostic reasoning:
    `https://www.metoc.navy.mil/jtwc/products/sh0527prog.txt`
- Live official text reader returned `ok:true` and 4397 characters of
  prognostic reasoning text.
- Screenshot `04-tropical-nhc-jtwc.jpeg` shows the active JTWC product block
  with warning text, prognostic reasoning, source links, and the official
  product-reader controls.

## Why PARTIAL, not WORKING

The official warning text and discussion products are retrieved and displayed
inside the workstation. However, the in-app JTWC product list is not yet
converted into map-rendered forecast-track geometry. A separate public ArcGIS
aggregator exists, but it is not an official JTWC source, so no geometry is
created from it. No synthetic JTWC track, cone, or forecast track is drawn.