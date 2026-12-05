# CPC Outlook Status Report

**Product:** NOAA Climate Prediction Center outlooks
**Classification:** **WORKING**
**Restoration:** Phase 22

## Audited product coverage

| CPC product | Route product id | Live status |
|---|---|---|
| 6-10 Day Temperature | `6-10-day` | AVAILABLE, 22 areas |
| 6-10 Day Precipitation | `6-10-day-precip` | AVAILABLE, 15 areas |
| 8-14 Day Temperature | `8-14-day` | AVAILABLE |
| 8-14 Day Precipitation | `8-14-day-precip` | AVAILABLE, 15 areas |
| Monthly Temperature | `monthly-temp` | AVAILABLE, 15 areas |
| Monthly Precipitation | `monthly-precip` | AVAILABLE, 21 areas |
| Seasonal Temperature | `seasonal-temp` | AVAILABLE, 14 areas |
| Seasonal Precipitation | `seasonal-precip` | AVAILABLE, 21 areas |

## Source

All products are served from verified NOAA MapServer services under
`https://mapservices.weather.noaa.gov/vector/rest/services/outlooks/`:

- `cpc_6_10_day_outlk` layer 0 = temperature, layer 1 = precipitation
- `cpc_8_14_day_outlk` layer 0 = temperature, layer 1 = precipitation
- `cpc_mthly_temp_outlk`
- `cpc_mthly_precip_outlk`
- `cpc_sea_temp_outlk`
- `cpc_sea_precip_outlk`

## What was restored

- The CPC route previously mapped both temperature and precipitation to layer 0
  for 6-10 Day and 8-14 Day products.
- `app/api/cpc/outlooks/route.ts` now serves precipitation separately from
  temperature using the real upstream layer indexes.
- All eight CPC products are registered in `lib/outlooks.ts`.
- CPC labels and colors now derive from real upstream `cat` and `prob` fields
  instead of the SPC/Drought/ERO logic.

## Verification evidence

- Live route checks on the production server returned `_meta.ok = true` and the
  area counts listed above.
- Screenshot `03-cpc-6-10-temp-overlay.jpeg` shows the CPC 6-10 temperature
  overlay with 22 areas rendering in the Outlooks workspace.

## Honest limits

- Seasonal outlooks currently expose the active lead period returned by the
  NOAA seasonal service; seasonal lead-month selection is not exposed as a
  separate UI control yet.
- No estimated outlook areas are generated. If a CPC service returns no
  features, the overlay reports no active areas rather than inventing one.