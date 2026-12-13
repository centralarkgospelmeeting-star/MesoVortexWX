# Phase 29E Live Operations Polish Report

Constraint honoured: no new features/datasets/AI/3D — only fixes to
existing workflows, each traced to a reproduced annoyance.

## 1. Radar control pill growth — FIXED
Measured: header overlay wrapped to **3 rows / 142px** at 510px wide
(left group, center pill, alerts pill alone on row 3).
Fix: outer nav `flex-nowrap` + center `flex-1 min-w-0`; responsive
label hiding below sm (basemap text, logo text, "RADAR ·" prefix,
alerts word below 480px — titles/aria remain); tabs scrollbar hidden.
Header controls remain reachable in one row at phone widths.

## 2. Overlay disappearance at zoomed-out levels — FIXED (fades, not cliffs)
Hard minzoom cutoffs (5.5) made stations/reports/spotters/pills
vanish abruptly when zooming out past the threshold.
- Station canvas: alpha ramp over zoom 4.5–5.5 (clear only <4.5).
- Report clusters/points/icons + spotter layers: `minzoom 4.5` +
  paint `circle/text-opacity` interpolate 4.5→6.
- Tower pills: gate 6→5 with per-pill opacity fade 5→6, updated on
  moveend crossings.

## 3. Sounding freshness — FIXED (two parts)
- Route ordering bug: nearest station's 2-day-old profile could beat
  a fresh profile from the 2nd station (station-outer loop). Now
  freshest cycle first across all tried stations; response carries
  `ageHours`.
- Panel: freshness chip under the trust chip (`data-sounding-freshness`):
  "<1h old" / "6.5h old" / amber **STALE** beyond 18h, with valid time.

## 4. Right-click weather inspection — BUILT (existing data only)
Right-click map → inspection card (`data-weather-inspect`):
coordinates, nearest radar + distance (click jumps), active warnings
at the exact point (point-in-polygon, click opens details), and
"Open sounding here" (sets analysis point). Browser context menu
suppressed on the map; existing left-click warning clear unchanged.

## 5. Expert Mode → meteorological layering — CONVERTED
- Top-nav **Expert** now toggles single-map layering
  (`layeredMode`, `data-layered-expert`): satellite overlay ON +
  model overlay ON over live radar, controlled from Radar Workspace
  → Display (satellite toggle/opacity, model toggle/opacity —
  model field/model chosen in the Models panel: CAPE, dewpoint,
  temp… verified WMS fields only).
- Split panes remain reachable via Forecaster Workspace / Quad
  (existing code paths retained); the menu preset (29C) still builds
  the 4-pane variant. Reports/boundaries overlays layer as before
  (workspace overlays toggles).

## 6. Model workflow simplification
- Forecast Hour select **hidden entirely** when the field template
  cannot vary by hour (all verified layers today), replaced by a
  one-line "Latest run (F0)" note — no dead control.
- Capability matrix + VTX briefing moved **below** the working
  selectors in the Models panel (were pushing daily controls down).

## Verification
See `verification.md`.
