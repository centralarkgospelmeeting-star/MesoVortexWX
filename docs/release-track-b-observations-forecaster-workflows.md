# Release Track B — Surface Observations & Forecaster Workflows

Date: 2026-12-01
Goal: observations as powerful as radar/satellite/alerts; WeatherWise-quality
with MesoVortexWX data honesty. No synthetic data; `DATA UNAVAILABLE`.

Evidence: production build + `next start`, CDP 1440×900, real `/api/surface/*`,
`/api/metar`, `/api/spotter`, `/api/mping`, `/api/lsr`. Screenshots
`docs/release-track-b-observations-forecaster-workflows-screenshots/`.

==================================================
## 1. Station plots — audit & improvements

**Current model.** `StationPlot`, `normalizeStationPlots`, `stationDetailFields`
(`lib/surface/station-model.ts`); `RadarMap` `paintStationPlots`,
`drawStationModels`, `hitTestStationModels`, `declusterStationPlots`
(`lib/surface/draw-station-model.ts`). WeatherWise-style: temp upper-left,
dewpoint lower-left, pressure upper-right, sky center, wind barb, ID
lower-center, present weather; stale amber/dashed; missing `DATA UNAVAILABLE`.

**Readability.** Phase4H min text-[10px]; `FlightCategoryBadge`; name-first;
raw ID demoted; `title` tooltips; `aria-pressed`. 
**Density.** `declusterStationPlots(plots, zoom)`; cluster marker expands on
click (zoom+2.2). `normalizeStationPlots` filters invalid lat/lon, dedupes.
**Zoom behavior.** density markers expand; `hitTestStationModels`; map `easeTo`;
`stationVisibleRef`. **Declustering.** verified `test-observation-decluster`.
No fabrication.

==================================================
## 2. Station details

`data-station-detail`. Includes **station name**, **ICAO**, **IATA**,
**network**, **location** (lat/lon), **elevation**, **observation age**, plus
`stationDetailFields`. `StationPlot` now has `icao`, `iata`, `city`, `name`;
`normalizeStationPlots` extracts `icaoId/icao`, `iata`, `city`, `siteName`.
ICAO for aviation networks; `DATA UNAVAILABLE` otherwise. `formatMinutes`.
`FlightCategoryBadge`. Recenter + close. `aria-pressed`. No synthetic.

==================================================
## 3. Aviation workflow

**VFR / MVFR / IFR / LIFR** badges + color coding; `FlightCategoryBadge`
(`data-flight-category`). `flightCategory(ceilingFt, visSm)` derived only from
reported ceiling/visibility. Prominent in `SurfaceLayersPanel` + `METARPanel`
(`FLIGHT_TONE`) + `stationDetailFields`. `DATA UNAVAILABLE` when no
ceiling/visibility. No fabricated category.

==================================================
## 4. METAR decode

`decodedMetar()`, `rawOb`, `presentWeatherCodes`, `cloudLayers`,
`skyCoverOkta`, `ceilingFt`, `visibilitySm`, `flightCategory`, `reportType`
METAR/SPECI. Station detail shows **Raw METAR** + **Decoded METAR**;
**Weather**; **Clouds** (layers + okta); **Visibility**; **Ceiling**; **Wind**
(dir/speed/gust/VRB); **Pressure** (altimeter/SLP + tendency); **Temperature**;
**Dewpoint**. `METARPanel` raw + `ASOS` + flight. Missing `DATA UNAVAILABLE`.

==================================================
## 5. Station history

`lib/surface/station-history.ts`. **Temperature trend**, **Dewpoint trend**,
**Pressure trend**, **Wind trend**. Only real series in source `raw`
(`temperatureHistory`, `dewpointHistory`, `pressureHistory`, `windHistory`, …);
`rising/falling/steady`; **no synthetic history**; `DATA UNAVAILABLE` when
source lacks a series. `data` honest. `stationHistory`.

==================================================
## 6. Favorites

`lib/surface/favorites.ts`. **Favorite stations**, **favorite airports**,
**favorite observation sites**; `FavoriteStation.kind` =
`station|airport|observation`; `localStorage 'mesovortex_favorite_stations_v1'`;
`loadFavoriteStations`/`saveFavoriteStations`; star toggle; **quick access
toolbar** `data-favorite-stations`; `onFocusFavorite` recenters.
`favoriteKindFor`. No new data.

==================================================
## 7. Station search

`data-station-search`. **ICAO**, **IATA**, **station name**, **city** (+id,
network). `filtered`. `StationPlot.icao/iata/name/city/stationId`. No
fabrication. `DATA UNAVAILABLE` if no match.

==================================================
## 8. Observation workspace

**Observation Mode** + **Surface Analysis** + **Station Inspection**
(`ObservationModeBar`, `data-observation-mode`, `data-observation-submode`).
`observationMode`, `observationSubMode`. Observation Mode `setTab('Radar')`,
`setOpenPanel('Surface')`. `overlayMode`. `SurfaceLayersPanel`. No new product.

==================================================
## 9. Storm report workflow

`lib/surface/storm-reports.ts`. **Spotter reports**, **mPING**, **LSR**;
`stormReportsNearStation(station, reports, 160934)`; `stormReportKind`
(`Spotter|mPING|LSR`); `data-station-storm-reports`. app `spotterReportsForContext`
(spotter + mPING + LSR merged) + `buildLocationContext`. `NearbyReport`.
`DATA UNAVAILABLE`. No synthetic. Integrated with station detail.

==================================================
## 10. Certification review

**vs WeatherWise**: WeatherWise-style station model, decluster, aviation badge,
METAR decode, station card, search, favorites, storm reports; MesoVortexWX adds
source-scoped honesty, `DATA UNAVAILABLE`, `stationDetailFields`, no synthetic
history. **vs operational forecaster**: observation mode, surface analysis,
station inspection, storm report integration, raw+decoded METAR, trends,
favorites. **vs aviation**: VFR/MVFR/IFR/LIFR, ceiling/vis, pressure, wind,
METAR/SPECI, ICAO/IATA. 

**Strengths**: data honesty; rich `StationPlot`; decluster; real sources;
favorites; search; integrated reports; no fabricated history/population.
**Weaknesses**: station history depends on source series (often
`DATA UNAVAILABLE`); population/facilities not sourced; IATA/city only when
source provides; `flightCategory` only with ceiling+vis. Documented, not
faked.

## Verification
`typecheck` clean; `test:verify` 31 PASS; build OK; CDP live; screenshots.

## Screenshots
`docs/release-track-b-observations-forecaster-workflows-screenshots/`:
1. `01-observation-workspace.png` 2. `02-station-detail-aviation.png`
3. `03-station-search.png` 4. `04-observation-mode.png`

Commit: `Release Track B: observations and forecaster workflows`
