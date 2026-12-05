# Product Overlay Status Report

**Feature:** WWA, SPC Outlooks, Mesoscale Discussions, ERO, Drought, CPC,
Tropical, tropical outlooks
**Classification:** **PARTIAL → restored to WORKING for the overlay controls in
product scope; NHC/JTWC details are documented in their own reports**
**Restoration:** Phase 20

## Toggle behavior

- `showWarnings` and `showWatches` independently add/remove NWS warning and
  watch geometry.
- `showMCD` adds/removes SPC mesoscale discussion polygons.
- `showHurricanes` adds/removes official NHC/CPHC tropical cyclone layers.
- Outlook overlays are driven by the Outlooks workspace product selector.
- Satellite-over-radar opacity remains an independent control.

## Layering and rendering order

- Outages stay data-driven:
  - WWA, MCD, outlook, GLM, tropical model and tool layers are inserted
    relative to stable layer ids.
  - Outlook polygons render below MCD polygons.
  - Tropical cyclone layers have their own source/layer stack.
- `components/RadarMap.tsx` separates fill, line and label layers for outlooks
  so labels remain legible without washing out fills.

## Opacity

- New `outlookOpacity` prop is wired from `app/page.tsx` into the map.
- New outlook opacity slider range is **5%–80%**.
- Changing opacity updates the existing polygon layer without recreating the
  map source.

## CPC restoration in overlays

- CPC temperature/precip outlooks were previously routed but not registered in
  the Outlooks workspace.
- `lib/outlooks.ts` now registers eight CPC products:
  - 6-10 Day Temperature
  - 6-10 Day Precipitation
  - 8-14 Day Temperature
  - 8-14 Day Precipitation
  - Monthly Temperature
  - Monthly Precipitation
  - Seasonal Temperature
  - Seasonal Precipitation
- CPC labels and colors derive from real upstream `cat` and `prob` fields:
  - Temperature: `Above` red, `Below` blue, neutral gray.
  - Precipitation: `Above` green, `Below` brown, neutral gray.
- Labels show `Above (60%)`, `Below (50%)`, or the raw category.
- `components/ProductInfoBanner.tsx` no longer labels every Outlooks tab as
  `SPC OUTLOOK`; CPC, fire, ERO and drought products now use their real
  product label and keep the banner neutral when no verified scale exists.

## Verification evidence

- Live CPC overlay: `GET /api/cpc/outlooks?product=6-10-day` returned 22
  temperature areas on the production server.
- Screenshot `03-cpc-6-10-temp-overlay.jpeg` shows:
  - Product selector set to `CPC 6-10 Temp`
  - Opacity set to `30%`
  - On-map status `CPC 6-10 Day Temperature Outlook: 22 areas`
  - CPC `Above` areas rendered over the United States

## Honest limitation

The overlay system is working, but the exact weather scene changes with live
data. No synthetic polygons, placeholder areas, or estimated outlook
categories are created.