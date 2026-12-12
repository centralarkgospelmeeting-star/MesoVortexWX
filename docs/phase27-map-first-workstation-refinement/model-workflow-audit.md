# Phase 27 Model Workflow Audit

##User report
"Models exist but often do not feel usable." Audited model
visibility, layer presentation, forecast workflow, and point
forecast workflow against the live Models tab + registry.

##Findings

### Model visibility — PARTIAL
- Models tab works end-to-end live: selecting Models renders verified
  WMS layers (e.g. GDPS-GEML Temperature, "VERIFIED" chip, short
  source attribution after Phase 26B).
- But model *selection* is duplicated: WeatherWise-card model list
  (Models mode) and Models-panel selects both drive `modelId`/
  `modelField` (Phase 26 duplicate-ownership finding). A user changing
  model in one surface must trust the other followed.
- Registry mixes READY_NOW fields (21 `READY_NOW` occurrences across
  fields) with unavailable ones marked ⛔ in selectors — honest, but
  the long flat lists read as "everything is broken" at a glance.

### Layer presentation — PARTIAL
- Verified fields render as WMS/tile layers at 0.75 opacity under the
  model status chip (source/run/hour). Unavailable fields produce a
  `DATA UNAVAILABLE` status instead of a blank map — correct honesty.
- Presentation flaw found Phase 26/27: the status chip printed the
  full source URL with query string across the map. Fixed display-side
  (short host label; Phase 26B), full provenance stays in attributes.
- Forecast hour/run selectors exist only in the Models panel, not on
  the map surface where the layer is viewed — extra clicks to change
  F-hour while watching the map.

### Forecast workflow — PARTIAL
- Working path: ☰ → Model data (panel) → pick model/field/run/hour →
  map layer updates; ForecastWorkspace capability matrix + comparison
  above the selectors is informational only (dead boxes removed
  Phase 26) and still pushes the working controls below the fold.
  Classified MOVE (matrix below selectors / collapsed).
- No run-to-run or multi-model overlay workflow on the map itself;
  comparisons are text rows, not visual diffs. Documented limit, not
  silently implied.

### Point forecast workflow — PARTIAL
- There is no standalone point-forecast panel (temperature/precip at a
  clicked point). The point workflow that exists is the sounding
  forecast profile at the clicked point (real model profile,
  PARTIAL parity vs SPC — Phase 25/25A trust chip now says so in
  place) plus the location-context card. A WeatherWise user expecting
  "click → point forecast numbers" will not find them; classify the
  expectation gap honestly rather than implying the sounding profile
  is a point forecast.

##Classification summary
| Area | Class |
|---|---|
| Model layer rendering (verified fields) | WORKING |
| Model/field/run/hour selection | PARTIAL (duplicated surfaces) |
| Forecast workflow (panel) | PARTIAL (controls below info matrix) |
| Point forecast | PARTIAL (sounding profile only; no point series panel) |

##Recommendations (one-at-a-time, not bundled)
1. Single owner for model selection (Models panel); card mirrors
   read-only on Models tab or deep-links (Phase 26 classification).
2. Move Forecast Hour/Run mini-controls onto the map model chip.
3. Move capability matrix below selectors or collapse it.
4. If a point-forecast panel is ever built, it must reuse the
   sounding trust-chip honesty pattern from day one.
