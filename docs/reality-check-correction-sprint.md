# Reality Check and Correction Sprint

**Application tested:** live production build served from `http://localhost:3000`
**Sprint goal:** verify actual localhost behavior before adding new features.
**Rule applied:** no synthetic products, no fabricated model tiles, no "restored"
status without verified live interaction.

This sprint corrected real discrepancies between earlier restoration claims and
the actual workstation behavior. The biggest discrepancy was **models**: the
app already says most models are unavailable, but they were not automatically
moving the user to a verified field, so HRRR/RAP/GFS/NAM looked broken.

## Reality Check summary

| Area | Actual status | Evidence |
|---|---|---|
| Outlooks | **WORKING** | All four products returned live overlay status |
| Models | **MIXED** | HRRR is PARTIAL; RAP/GFS/NAM are UNAVAILABLE; GDPS fields render |
| Satellites | **MIXED** | GeoColor/Visible/IR/WV render; True Color and RGB products are UNAVAILABLE |
| Composite | **WORKING but messy** | Clean after closing side panels; duplicate controls remain |
| Footer | **FIXED** | Now carries the requested Psalm 135:7 text |
| Radar defaults | **Legacy remain primary** | Default is Base Reflectivity; Super-Res is not verified |

## Outlooks verification

Interactions were performed in the live Outlooks workspace.

| Product | Reported overlay status | Classification |
|---|---:|---|
| SPC Convective Outlook | `SPC Convective Outlook: 1 area` | **WORKING** |
| SPC Fire Weather Outlook | `SPC Fire Weather Outlook: no active areas` | **WORKING** |
| WPC Excessive Rainfall Outlook | `WPC Excessive Rainfall Outlook: 1 area` | **WORKING** |
| U.S. Drought Monitor | `U.S. Drought Monitor: 5 areas` | **WORKING** |

The previous user report that Outlooks were broken was not reproduced. The
outlook overlays rendered and reported live upstream area counts.

## Models verification

The Model Data panel and map status were exercised directly.

| Model | Live map status | Field coverage | Classification |
|---|---|---:|---|
| HRRR | `Available (verified map tiles)` for HRRR reflectivity | 1/34 fields renderable | **PARTIAL** |
| RAP | `DATA UNAVAILABLE — No verified map-tile/WMS rendering pipeline...` | 0/34 | **UNAVAILABLE** |
| GFS | `DATA UNAVAILABLE — No verified map-tile/WMS rendering pipeline...` | 0/34 | **UNAVAILABLE** |
| NAM | `DATA UNAVAILABLE — No verified map-tile/WMS rendering pipeline...` | 0/34 | **UNAVAILABLE** |
| GDPS / GDPS-GEML | `Available (verified WMS)` for verified fields | GDPS 16/34, GDPS-GEML 3/34 | **WORKING for verified fields; field catalog is PARTIAL** |

### Real defect found

Before the fix, selecting HRRR/RAP/GFS/NAM kept the previously selected field,
often `temp`, even when that field had no verified source. This produced an
immediate `DATA UNAVAILABLE` map message and made the models workspace look
broken.

### Fix applied

`app/page.tsx` now uses `modelFieldForSelection()` when changing models:

- Keep the current field only when it is `READY_NOW`.
- Otherwise select the first verified field.
- If no verified field exists, keep the selection and let the honest
  `DATA UNAVAILABLE` status remain.

Verified live: selecting HRRR now automatically selects `ref`, and the map
status becomes `Available (verified map tiles)`.

## Satellite verification

| Satellite product | Actual status | Classification |
|---|---|---|
| GeoColor | Rendered live imagery | **WORKING** |
| True Color | `DATA UNAVAILABLE — IEM serves an identical placeholder image...` | **UNAVAILABLE** |
| Visible | Rendered live imagery | **WORKING** |
| Infrared | Rendered live imagery | **WORKING** |
| Water Vapor | Rendered live imagery | **WORKING** |
| RGB products | AirMass and other RGB products are explicitly `DATA UNAVAILABLE` | **UNAVAILABLE** |

### Fix applied

The Satellite Data product selector previously let users choose unavailable
products and then showed a warning. The selector now disables unavailable
products while keeping the `⛔` marker and the explicit unavailable reason.

## Composite usability audit

Observed issues:

1. Side panels remained open when switching workspaces; a Satellite panel could
   remain visible over the Composite workflow.
2. Composite source selection and composite product selection live in different
   controls, so the same workspace can appear duplicated between the top
   composite bar and the bottom selection card.
3. The bottom selection label truncates long product names, which makes it
   harder to confirm which composite is active.

Completed correction:

- Switching a top workspace tab now closes the previous mode-specific side
  panel.

Remaining cleanup recommendations:

- Keep the top composite source bar as the single composite product control and
  make the bottom composite card auto-hide when no composite-specific playback
  control is available.
- Show the current composite product label in full in the status area, or add
  `title` text for truncated labels.
- Keep unavailable composite sources disabled in the selector so users do not
  select a DATA UNAVAILABLE source.

## Footer verification

Expected:

> He sends forth the lightning with the rain and brings forth the wind from His
> storehouses.  
> Psalm 135:7

Actual before sprint: `Weather data first. Source-scoped, verified, and non-operational.`

Fix applied immediately in `app/page.tsx`. Verified on live localhost:

```text
He sends forth the lightning with the rain and brings forth the wind from His
storehouses. Psalm 135:7 Credits & About
```

## Radar products verification

| Requested preferred default | Actual default | Honest status |
|---|---|---|
| Super Resolution Reflectivity | Base Reflectivity | Super-Res reflectivity is **UNAVAILABLE / UNVERIFIED** in this build |
| Super Resolution Velocity | Base Velocity / legacy velocity path | Super-Res velocity is **UNAVAILABLE / UNVERIFIED** in this build |

Legacy Level II/raster products remain the primary radar path because the
capability matrix records no verified raw super-resolution gate renderer. The
preferred defaults cannot be selected without claiming unverified data.

## Required Fix / Correction List

Completed:

1. Footer corrected to the requested Psalm 135:7 text.
2. Model field selection fixed to prefer verified fields.
3. Workspace tab switches close mode-specific panels.
4. Unavailable satellite products are disabled in the satellite selector.
5. Correction contracts added to `npm run test:verify`.

Still required before claiming these as WORKING:

1. Integrate verified RAP, GFS and NAM map tiles/WMS sources, or keep them
   explicitly UNAVAILABLE in real sources and reports.
2. Implement verified raw Super-Resolution Level II decoding before changing the
   radar default to Super-Resolution products.
3. Integrate a verified GOES ABI True Color tile product if True Color is
   expected to render.
4. Integrate verified RGB tile products before enabling AirMass, Dust, Cloud
   Phase, Nighttime Microphysics, Day Convection, Fire Temperature or Sandwich
   RGB.

## Verification commands

```bash
npm run typecheck
npm run test:verify
npm run build
```

All commands passed. New test:

```text
scripts/test-reality-check-corrections.mjs
```

Screenshots:

- `reality-check-correction-sprint-screenshots/01-radar-default-alerts.jpeg`
- `reality-check-correction-sprint-screenshots/02-outlook-spc-convective.jpeg`
- `reality-check-correction-sprint-screenshots/03-outlook-drought-monitor.jpeg`
- `reality-check-correction-sprint-screenshots/04-models-status-matrix.jpeg`
- `reality-check-correction-sprint-screenshots/05-models-hrrr-field-fallback.jpeg`
- `reality-check-correction-sprint-screenshots/06-satellite-geocolor.jpeg`
- `reality-check-correction-sprint-screenshots/07-satellite-true-color-unavailable.jpeg`
- `reality-check-correction-sprint-screenshots/08-satellite-visible.jpeg`
- `reality-check-correction-sprint-screenshots/09-satellite-water-vapor.jpeg`
- `reality-check-correction-sprint-screenshots/10-satellite-airmass-unavailable.jpeg`
- `reality-check-correction-sprint-screenshots/11-composite-clean-workflow.jpeg`