# Phase 13 Outlook Restoration Report

## Scope

Restore and verify the Outlooks workspace for:

- SPC Convective Outlooks
- SPC Fire Weather Outlooks
- WPC Excessive Rainfall Outlooks
- U.S. Drought Monitor

Verified sources only. No fabricated outlook geometry. No synthetic missing data. An empty risk area from a verified source is reported as “no active areas”, not as fabricated data.

## Status

| Product | Status | Verification |
|---|---|---|
| SPC Convective Outlooks | **WORKING** | Real SPC Day 1-3 categorical GeoJSON rendered in Outlooks workspace. Day 1 returned 3 real areas. |
| SPC Fire Weather Outlooks | **WORKING** | Real NOAA `SPC_firewx` MapServer layers rendered for Days 1-8. Current Day 1 returned 0 active areas because no fire weather risk areas were active upstream. |
| WPC Excessive Rainfall Outlooks | **WORKING** | Real WPC Day 1-5 ERO GeoJSON rendered in Outlooks workspace. Day 1 returned 2 real areas. |
| U.S. Drought Monitor | **WORKING** | Real NDMC/NOAA/USDA USDM polygons rendered through Iowa Environmental Mesonet GeoJSON. Latest map returned 5 real drought-category areas. |

## Changes

### Product registry

- Added `lib/outlooks.ts`
  - Defines verified Outlooks products and their day ranges.
  - Maps Outlooks selections to existing/proven API endpoints.
  - Normalizes labels and colors from real upstream fields.
  - Convective: Days 1-3
  - Fire Weather: Days 1-8
  - WPC ERO: Days 1-5
  - Drought Monitor: current weekly map, no day selector

### API sources

- `app/api/spc/fire-outlooks/route.ts`
  - Replaced stale 404-based fire-outlook assumption with real NOAA `SPC_firewx` MapServer queries.
  - Supports Days 1-8 using the service’s paired child layers.
  - Filters upstream no-area placeholder features with null geometry.
  - Returns real upstream emptiness as `ok: true` with zero features and a clear note.

- `app/api/drought/usdm/route.ts`
  - New route for the real U.S. Drought Monitor GeoJSON service from Iowa Environmental Mesonet.
  - Explicit attribution: NDMC, NOAA, USDA via Iowa Environmental Mesonet.
  - Honest error payload remains `DATA UNAVAILABLE` if the source fails.

### Map and workspace

- `components/RadarMap.tsx`
  - Added `mv-outlook-*` source and layers.
  - Renders the selected Outlooks product in `Outlooks` mode.
  - Popup shows real product label, period, agency/source, and “not a warning”.
  - Outlook status surface shows loading, available count, no-active-areas, and `DATA UNAVAILABLE`.

- `app/page.tsx`
  - Added an Outlooks product selector: SPC Convective, SPC Fire Weather, WPC ERO, Drought Monitor.
  - Day buttons adapt to the selected product’s real day range.
  - Drought Monitor hides day selection because the product is current-week.
  - Banner shows the selected product label and period.

- `components/ProductInfoBanner.tsx`
  - Outlooks banner now shows the selected product label instead of assuming SPC convective only.

### Capability honesty

- Updated `lib/capabilities/severe-capabilities.ts`
  - `spc_convective`: `WORKING`
  - `spc_fire`: `WORKING`
  - `wpc_ero`: `WORKING`
  - Added `usdm_drought`: `WORKING`

### Regression contract

- Added `scripts/test-phase13-outlook-restoration.mjs`
- Included in `npm run test:verify`
- Verifies verified endpoints, Outlooks map wiring, product selector, fire Day 1-8 route, drought source, and capability statuses.

## Screenshots

Before:

- `docs/phase13-outlook-screenshots/phase13-before-outlooks.jpeg`

After:

- `docs/phase13-outlook-screenshots/phase13-after-spc-convective.jpeg`
- `docs/phase13-outlook-screenshots/phase13-after-spc-fire-no-areas.jpeg`
- `docs/phase13-outlook-screenshots/phase13-after-wpc-ero.jpeg`
- `docs/phase13-outlook-screenshots/phase13-after-drought-monitor.jpeg`

## Verification

### Source/API verification

- `/api/spc/outlooks?day=1`: HTTP 200, `_meta.ok: true`, 3 features
- `/api/spc/fire-outlooks?day=1`: HTTP 200, `_meta.ok: true`, 0 features, real no-active-areas result
- `/api/wpc/ero?day=1`: HTTP 200, `_meta.ok: true`, 2 features
- `/api/drought/usdm`: HTTP 200, `_meta.ok: true`, 5 features

### Localhost workspace verification

- SPC Convective: `SPC Convective Outlook: 3 areas`
- SPC Fire Weather: `SPC Fire Weather Outlook: no active areas`
- WPC ERO: `WPC Excessive Rainfall Outlook: 2 areas`
- Drought Monitor: `U.S. Drought Monitor: 5 areas`
- Day controls adapted correctly:
  - Convective: Day 1-3
  - Fire: Day 1-8
  - ERO: Day 1-5
  - Drought: no day buttons

### Automated verification

- `npm run typecheck`: PASS
- `npm run test:verify`: PASS
- `npm run build`: PASS
- `node scripts/test-phase13-outlook-restoration.mjs`: PASS
- `node scripts/test-tropical-route-webpack.mjs`: PASS

## Honesty Notes

- No new satellites, models, or weather products were invented.
- Fire weather “no active areas” is real NOAA output, not suppressed data.
- Drought data remains large because the verified source ships full campaign polygons; no geometry was clipped or synthesized.
- If any upstream endpoint fails, the Outlooks status surface shows `DATA UNAVAILABLE` rather than a fabricated product.