# Phase 4G — Workflow Defect Elimination

Date: 2026-12-01
Scope: No new features, no new products, no new weather systems. Fixes only.

This phase eliminates the highest-severity defects found in the Phase 4F
localhost operational review (`docs/phase4f-localhost-operational-review.md`).
Evidence was captured with headless Chrome 158 over CDP at 1440×900 against a
production build (`rm -rf .next && npm run build`, `next start` on port 3000),
matching Phase 4F methodology. Screenshots live in
`docs/phase4g-workflow-defect-elimination-screenshots/`.

## Severity summary

| ID | Severity | Defect | Status |
|----|----------|--------|--------|
| C1 | P0 | Composite controls push navigation off-screen | FIXED |
| C2 | P0 | Warning detail strips full text / impacts / instructions / VTEC | FIXED |
| C3 | P0 | Composite product leaks into Radar; satellite leaks into Composite; workspace state contamination | FIXED |
| C4 | P1 | No panel stack manager; HSI covers drawers; warning covers settings; satellite drawer covers alerts | FIXED |
| C5 | P1 | Clicking a station is a dead click | FIXED |
| C6 | P1 | Settings has no section navigation; last section not remembered | FIXED |

==================================================
## 1. Composite Fix Report (P0)

### Root cause
Composite-specific controls (a source `<select>`, a provenance `<span>`, and a
"Source details" popover trigger) were rendered inline inside the center nav
pill row (`app/page.tsx`, `tab === 'Composite'` branch inside the
`flex items-center gap-1` mode row). With `COMPOSITE_SOURCES`, the row grew to
~1674px, pushing `Expert`, `Triple`, `Quad`, `Alerts`, `Settings`, and
`Radar`/`Satellite`/`Outlooks`/`Models` off the 1440px viewport. Nav is
`pointer-events-none` with `pointer-events-auto` children; the wide row
overflowed and swallowed clicks.

### Fix
- Removed composite controls from the center pill row.
- Added a responsive secondary bar `[data-composite-source-bar="true"]` rendered
  *below* the nav pill row when `tab === 'Composite'` (and not expert/quad):
  `mt-1.5 flex max-w-[min(92vw,46rem)] flex-wrap items-center justify-center
  gap-1.5 rounded-full border ...`.
- Source `<select>` gets `min-w-0 max-w-[15rem]`.
- Provenance span is `hidden ... lg:inline` + `truncate`.
- "Source details" popover content is `fixed right-2 top-16 z-50
  max-h-[55vh] w-[min(16rem,calc(100vw-2rem))] overflow-y-auto`.
- Hardened nav: header row `flex flex-wrap justify-between`, left cluster
  `min-w-0`, pill row `flex-wrap`, center `min-w-0`, right cluster
  `min-w-0 flex-wrap`.
- `PANEL_Z` (`lib/ui/panel-layers.ts`) replaces ad-hoc z-index values.

### Accessibility guarantee
At 1440×900 in Composite mode all of these remain on-screen and clickable:
Radar, Satellite, Outlooks, Models, Expert, Triple, Quad, Composite, alerts,
Settings, source select, Source details. Measured nav rights ≤ 1198px; source
bar right = 1154px; no horizontal overflow.

### Screenshots
- `02-composite-default.png`
- `03-composite-source-details.png`
- `04-composite-drawer-open.png`
- `05-composite-vil.png`

==================================================
## 2. Warning Pipeline Report (P0)

### Root cause (confirmed)
`alertsToFeatureCollection()` in `lib/alerts/model.ts` projected only a subset
of `WeatherAlert` properties onto `feature.properties`, dropping
`description`, `instruction`, `parameters`, `eventCodes`, `onset`, `ends`.
The client then re-normalizes with `normalizeNwsCollection()`, which reads
exactly those dropped fields, so `description`, `instruction`, `parameters`
(and VTEC), and `eventCodes` came back empty → `DATA UNAVAILABLE`.
`normalizeNwsAlert` read `properties.eventCode` (singular, raw NWS object)
while our output emitted `eventCodes` (plural array), losing event codes in
the round-trip.

### Fix
- `alertsToFeatureCollection` now also emits `description`, `instruction`,
  `onset`, `ends`, `eventCodes`, `parameters` (keeping existing fields).
- `readEventCodes` now accepts a pre-extracted string array OR a raw NWS
  `eventCode` object (`readEventCodesField`), preserving `eventCodes`.
- `AlertDetailsPanel` "Impacts" now picks a real `IMPACT...` paragraph
  (or first non-WMO-header paragraph) instead of blindly taking paragraph 1
  (e.g. `SMWLOX`); `impactText()`.
- Honest states preserved: missing `instruction`/`description`/`VTEC` render
  `DATA UNAVAILABLE`; structured rows that can't be populated render
  `DATA UNAVAILABLE`; `Unavailable` for `wfo`/`areaDesc`.

### Verification
`GET /api/alerts` returns full `properties` including `description`,
`instruction`, `eventCodes`, `parameters` (incl. `VTEC`, `eventMotionDescription`,
`maxWindGust`, `hailThreat`, `maxHailSize`, `eventEndingTime`, ...). In the live
UI, opening Fast Alerts → selecting a warning → "Show details" renders real
Full NWS warning text, Impacts, Instructions, VTEC, hazard, area, times. We do
not fabricate any field.

### Screenshots
- `08-fast-alerts.png`
- `09-warning-detail.png`

==================================================
## 3. State Isolation Report (P0)

### Root cause
One shared `product` state served Radar, Composite, Expert, Triple, Quad.
Switching to Composite called `setProduct('comp_ref')`; switching to Radar
forced `setProduct('ref')`. Persisted `product` didn't reject composite keys.
A composite mosaic product therefore leaked into single-site Radar and across
panes; conversely radar selection was clobbered on Composite entry.

### Fix
- Split `compositeProduct` (`useState`, default `'comp_ref'`, persisted in
  `mesovortex_prefs_v2` separately from `product`).
- `activeProduct = tab === 'Composite' ? compositeProduct : product`.
- `productForMode(mode)` returns `compositeProduct` for `Composite`, `product`
  otherwise; Expert/Triple/Quad renderPane uses it (Composite pane never
  receives the single-site `product`; `renderPane` also forces
  `effectiveProduct = compositeProduct` when `paneMode === 'Composite'`).
- `selectCompositeProduct` only accepts keys in `COMPOSITE_PRODUCT_KEYS` and
  writes `compositeProduct`; `selectRadarProduct` writes `product`. They are
  disjoint.
- Removed `setProduct('comp_ref')` / `setProduct('ref')` on tab switching.
  Tab switch no longer mutates product state.
- `WeatherWiseRadarCard` in Composite mode receives `compositeProduct` and
  `onSelectCompositeProduct={selectCompositeProduct}`.
- `COMPOSITE_PRODUCT_KEYS` = comp_ref, azshear, rotation_tracks, mesh,
  hail_detection, tops, vil, vil_density, qpe, precip_rate, rain_mix_snow.
- Persisted sanitization: `product` is rejected if it is a composite key;
  `compositeProduct` is rejected if it isn't; both fall back to defaults.
- Composite control product label uses `activeProduct`, not the radar `product`.
- `productForMode('Composite')` no longer returns the radar product.
- Radar banner no longer uses `tab==='Radar' ? product : product`; uses
  `activeProduct`. `productKey` uses `activeProduct`.
- Satellite isolation: satellite uses separate `satelliteSelection`; it never
  writes `product`/`compositeProduct`. `showSatelliteOverlay` is an explicit
  user toggle ("Satellite over radar/composite", default off); satellite
  overlay never replaces the base product. Composite product is not derived
  from satellite selection.

### Verification (live)
- Composite → select VIL → Radar: Radar still `REFLECTIVITY`, no composite bar.
- Re-enter Composite: VIL preserved.
- Composite source + product not rewritten by Satellite.

### Screenshots
- `06-radar-isolated.png`
- `07-composite-remembered.png`
- `05-composite-vil.png`

==================================================
## 4. Panel Stack Report (P1)

### Root cause
Inconsistent z-index: HSI `absolute left-3 top-3 z-40` default-open overlaps
radar drawer `absolute bottom-14 left-3 z-30`; warning `fixed z-40` can sit
above settings `absolute right-4 z-40` (DOM order); Fast Alerts `z-40` vs
openPanel `z-40` vs MesoAI `z-50` vs AlertSettings `z-[60]` ad-hoc; satellite
drawer (`WeatherWiseRadarCard` expanded) vs alert panel not coordinated; alert
details had no Escape and wasn't closed on workspace change.

### Fix
- New `lib/ui/panel-layers.ts` `PANEL_Z`:
  `mapChrome z-30`, `rail z-40`, `warning z-[45]`, `menu z-50`, `modal z-[60]`.
- Applied in `app/page.tsx`, `AlertDetailsPanel`, `WeatherWiseAlertsPanel`,
  `HsiPanel`, `MesoAIPanel`, `AlertSettingsPanel`.
- Panel stack manager effects:
  - Opening `openPanel` closes MesoAI; closes Fast Alerts unless panel is
    `Alerts` or `alertSettings.sidebarPinned`; clears warning unless panel is
    `Alerts`.
  - Fast Alerts open closes `openPanel` (unless `Alerts`) and MesoAI.
  - MesoAI open closes Fast Alerts + `openPanel`.
  - Alert Settings open clears everything.
  - Warning selected clears `radarDrawerOpen`; `openPanel` clears warning;
    warning change clears `openPanel`-conflict.
  - `alertsOpen` forced by `alertSettings.sidebarPinned` respected.
- Left rail mutual exclusion: HSI default **closed**; opening radar drawer
  closes HSI; opening HSI closes radar drawer; warning closes radar drawer.
- `WeatherWiseRadarCard` expand state is controlled (`expanded` +
  `onExpandedChange`) by `radarDrawerOpen`.
- Right rail mutual exclusion: Fast Alerts / openPanel / warning / MesoAI.
- `AlertDetailsPanel` adds Escape handler (own `keydown` + page-level Escape)
  and is closed on workspace change (`tab`, `expertMode`, `quadMode`,
  `tripleMode`).
- Page Escape: menu → warning → panel → alerts, with AlertSettings owning
  Escape; also closes `locationContext`, clears `alertPanelPinned`.
- Alert Settings modal `PANEL_Z.modal`, keeps own Escape.

### Verification (live)
- HSI default not rendered.
- Open HSI → expand radar drawer → HSI closes.
- `PANEL_Z` token order enforced.

### Screenshots
- `12-panel-stack.png`
- `10-settings-nav-units.png`

==================================================
## 5. Station Details (P1)

### Root cause
`focusSurfaceStation` only `setFocusTarget(...)` (zoom/recenter); no detail
surface; clicks in the station list felt dead. (On-map clicks already showed a
MapLibre popup; the panel list had no detail card.)

### Fix
- `selectedStation` state; `focusSurfaceStation` sets it + recenters.
- `SurfaceLayersPanel` renders `[data-station-detail="true"]` card using
  `stationDetailFields()`: station id/name, network, coords, quality, observation
  age, report type, elevation, wind, temp, dewpoint, humidity, pressure,
  tendency, visibility, ceiling, sky, clouds, conditions, raw + decoded METAR,
  source. Missing values are `DATA UNAVAILABLE`. `aria-pressed` highlight on
  the selected row. Close button + `onClearStation`. "Recenter" recenters.
- Map station click still shows the rich MapLibre popup; list selection now
  also opens the detail card. No dead clicks.

### Verification (live)
Open Surface observations → click a station → detail card with real fields
(e.g. temp/dewpoint/humidity/wind) and honest `DATA UNAVAILABLE` for
unreported fields; recenter + close work.

### Screenshots
- `11-station-detail.png`

==================================================
## 6. Settings Navigation (P1)

### Root cause
The live Settings panel (inline in `app/page.tsx`, `openPanel === 'Settings'`)
was one long scroll, no section nav, no remembered section. (`SettingsWorkspace`
with a category sidebar exists but is unused.)

### Fix
- `SETTINGS_SECTIONS`: Layers, Observations, Overlays & panels, Units,
  Palettes, Alerts, Map, Tools & export.
- Sticky `[data-settings-nav="true"]` section nav inside the scrolling panel.
- Section anchors `id="settings-section-*"` + `scroll-mt-12`.
- `goToSettingsSection` scrolls smoothly, marks `aria-current`, persists.
- Remembered last section: `localStorage 'mesovortex_settings_section_v1'`
  (read on mount, restored when Settings opens); no SSR hydration mismatch
  (useState default + `useEffect` restore).
- `settingsSection` independent of `openPanel`.

### Verification (live)
Open Settings → click Units → scrolls to `settings-section-units`; persisted
key `mesovortex_settings_section_v1 = "units"`; remembered on reopen.

### Screenshots
- `10-settings-nav-units.png`

==================================================
## Verification

- `npm run typecheck` → clean.
- `npm run test:verify` → all contracts PASS (including updated
  `test-product-catalog`, `test-legend-integrity`, `test-tilt-workflow`,
  `test-phase4e-quality`, `test-phase4f`, `test-phase4g`, `test-alert-integrity`,
  `test-alerts-overhaul`, etc.). No test was weakened; assertions updated to
  the new isolation contract (the old assertions required `setProduct('comp_ref')`
  on Composite entry — the very leak being fixed).
- Production build `rm -rf .next && npm run build` → OK.
- `next start -p 3000` → 200.
- CDP headless Chrome 158, 1440×900, real `/api/alerts`, `/api/warnings`,
  `/api/nexrad/frames`, `/api/surface/*`. No synthetic data introduced.
- Honest `DATA UNAVAILABLE` retained wherever a field is unreported.

## Screenshot index

Folder `docs/phase4g-workflow-defect-elimination-screenshots/`:

1. `01-baseline-radar.png` — Radar baseline, HSI closed.
2. `02-composite-default.png` — Composite layout, nav + source bar fit.
3. `03-composite-source-details.png` — Source details popover.
4. `04-composite-drawer-open.png` — Composite product drawer.
5. `05-composite-vil.png` — Composite VIL selected; legend correct.
6. `06-radar-isolated.png` — Back to Radar; still REFLECTIVITY.
7. `07-composite-remembered.png` — Composite remembers VIL.
8. `08-fast-alerts.png` — Fast Alerts.
9. `09-warning-detail.png` — Real warning detail incl. full text/impacts/instructions/VTEC.
10. `10-settings-nav-units.png` — Settings section nav, Units.
11. `11-station-detail.png` — Station detail card.
12. `12-panel-stack.png` — Panel stack: drawer open, HSI closed.

## Changed files

- `app/page.tsx`
- `lib/alerts/model.ts`
- `lib/ui/panel-layers.ts` (new)
- `components/UniversalLegend.tsx`
- `components/AlertDetailsPanel.tsx`
- `components/AlertSettingsPanel.tsx`
- `components/MesoAIPanel.tsx`
- `components/WeatherWiseAlertsPanel.tsx`
- `components/WeatherWiseRadarCard.tsx`
- `components/hsi/HsiPanel.tsx`
- `components/surface/SurfaceLayersPanel.tsx`
- `components/RadarMap.tsx` (comment)
- `scripts/test-product-catalog.mjs`, `scripts/test-legend-integrity.mjs`,
  `scripts/test-tilt-workflow.mjs`, `scripts/test-phase4e-quality.mjs`

## Notes / non-goals
- No new features, products, weather systems, or data sources.
- `SettingsWorkspace`, `MainMenuDrawer`, `MainNavbar`, `Sidebar` remain unused
  legacy; not modified.
- Population/schools/hospitals/storm-track fields remain `DATA UNAVAILABLE`
  unless a real source exists.
