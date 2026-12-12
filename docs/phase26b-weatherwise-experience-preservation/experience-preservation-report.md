# Phase 26B — WeatherWise Experience Preservation Report

Rule: feature count may increase; workflow complexity may not. Audit
targets: anything that hides the map, duplicates controls/ownership,
adds clicks, reduces readability, or covers roads/city labels.
Method: live browser operation + DOM measurement on prod :3000.

## Findings & fixes (implemented this phase)

### 1. Tower pills bury the basemap at national zoom — FIXED
- **Measured:** 203 `.ww-radar-pill` DOM markers at the default
  (globe/national) zoom; screenshot shows pills dominating the map,
  roads/city labels underneath. Pills rendered for every site at every
  zoom, unconditionally.
- **Fix:** pills are a weather-zoom site picker now — they render only
  at zoom ≥ 6 (`renderTowerPills` early-return + threshold-crossing
  toggle in the `moveend` handler, no per-pan rebuilds). National view
  is clean basemap + radar; zooming in brings pills back for clicking.
- **Expected/Actual/Root cause:** Expected site switching aid without
  covering roads/labels; actual unconditional 203-marker overlay;
  root cause: no zoom gating in pill rendering.

### 2. Persistent unavailable-lightning chip — FIXED (dismissible)
- **Measured:** "LIGHTNING DATA UNAVAILABLE…" chip present every
  session (default `showLightning` on; GLM interpreter unavailable in
  this deployment) over the map's lower-left.
- **Fix:** chip is dismissible (×) while unavailable; auto-returns
  when lightning data becomes ready. Honesty preserved: still shown
  until dismissed, and whenever the Lightning mode is requested.

### 3. Raw model source URLs across the map — FIXED (short label)
- **Measured:** Models chip printed
  `Source https://geo.weather.gc.ca/geomet?service=WMS&request=…`
  (also in the Models panel source line).
- **Fix:** display label shortened to the host
  (`shortSourceLabel` → `geo.weather.gc.ca`); full provenance remains
  in `data-model-source` and the registry.

## Audit inventory (documented, classified — not rebuilt this phase)

| Issue | Evidence | Classification |
|---|---|---|
| Duplicate palette ownership | Workspace radios + card select + Settings select, same handler (Phase 26) | SIMPLIFY: workspace owns; Settings deep-links (future one-at-a-time change) |
| Duplicate model selection | Card model list + Models panel selects | SIMPLIFY: panel owns on Models tab |
| Duplicate Fast Scan surfaces | Card checkbox + workspace toggle (single state, Phase 25B) | KEEP both (expert-mode reach) — intentional mirror, one owner state |
| Extra clicks to sounding | ☰ → Forecaster Workspace (buried mid-menu) or toolbox tool | MOVE: promote a visible Sounding/toolbox entry (future) |
| Panels hiding map | Drawer/workspace/alerts each overlay ~45% width at small viewports; stacking fixed Phase 26 | KEEP with exclusivity; consider bottom-sheet at portrait widths (future) |
| Long mixed hamburger menu | Destinations + toggles + modes in one scroll (Phase 26) | SIMPLIFY (grouped sections) (future) |
| Header pill wrap at narrow width | Two-row nav at 510px test viewport | SIMPLIFY (priority tabs inline, rest overflow) (future) |

## Success criterion check
"A WeatherWise user should immediately understand how to use
MesoVortexWX": default view is map + labeled tabs (Radar first) +
alerts pill + RADAR mode indicator + bottom site/product card — a
WeatherWise user finds radar, products, and warnings without opening
anything. Remaining learnability gaps are the buried sounding entry
and duplicated settings surfaces above; neither blocks first use, and
both are now classified for one-at-a-time fixes rather than bundled
redesigns.

## Verification
See `verification.md` (build/test + live pill-count re-measurement).
