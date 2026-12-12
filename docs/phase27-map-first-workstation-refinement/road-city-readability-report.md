# Phase 27 Road/City Readability Report

##Finding (before)
Radar competed with roads and city labels. Code tracing found the
structural cause:

- The radar raster layer was inserted with
  `beforeId = WARNINGS_FILL_ID` — i.e. on top of **every basemap
  layer**, including road line layers and all place-label (`symbol`)
  layers. At the default radar opacity (0.88 in persisted prefs),
  labels and roads under returns were dimmed/covered.

##Investigation
- Basemap (custom-weather) style defines roads then `mv-place-label-*`
  symbol groups and water labels (`lib/map/basemap-styles.ts`).
- Warning polygons are app layers added after the style, so they sit
  above style layers regardless.
- Radar opacity is user-controlled (0.2–1.0); lowering the *default*
  would not help persisted profiles and would wash out radar.

##Fix implemented
Radar raster is now inserted **below the first basemap symbol
(label) layer** (`firstLabelId` from `map.getStyle().layers`):
stack becomes basemap fills/roads → radar → labels → warnings.
Roads remain under radar (correct — radar is the primary data), but
city/road **labels render over returns** with their halos, and
warnings stay on top. Fallback to the previous warnings anchor if a
style exposes no symbol layer.

##Measure before/after
- Before: label layers below a 0.88-opacity raster (code order).
- After: label layers above the raster (code order, same insertion
  point verified in the built bundle path `updateRadar`).
- Screenshot at default view confirms basemap labels remain legible
  at the map edges over terrain/returns in the custom basemap.
- Pill clutter compound factor was already removed in Phase 26B
  (203→0 pills at national zoom), so labels are no longer buried
  under markers either.

##Not changed
- Default radar opacity (user preference, persisted) — readability is
  now achieved by layer order, not by fading the primary data.
- Road contrast values in the basemap style (audited: casing/halo
  present; no change needed once labels sit above radar).
