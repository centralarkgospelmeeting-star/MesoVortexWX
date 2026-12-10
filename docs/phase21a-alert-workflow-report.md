# Phase 21A — Alert Workflow Report

Part 1. Question: after clicking a warning, does the nearest radar become
active?

## 1. Answer: no (before this phase) — measured

Live test, production build on localhost, headless 1600×1000. Preferences seeded
with `radarSite: "KLZK"`, `autoRadar: false`, alerts panel open.

| Step | Before this phase |
|---|---|
| Click a Fairbanks AK warning in the alert rail | camera flies to the polygon (`[-166.23, 66.19]`, zoom 6) — **verified** |
| Warning selected + details card opened | **verified** |
| Radar site | **still `KLZK`** (`sitePref` in prefs = `KLZK`; map source = `site=KLZK`; radar readout = `RADAR SITE KLZK`) |
| Radar tiles requested for the warning's area | 0 |

The operator was looking at a warning in Alaska with Little Rock's radar loaded.
Auto radar (`autoRadar`) was off, so nothing corrected it, and `openAlertOnMap`
never touched radar-site state at all — its four documented steps were center,
zoom, select, open details.

## 2. Implemented

`app/page.tsx`:

- `activateRadarForLocation(lat, lon)` — picks the nearest site with
  `nearestRadarSite`, refuses to switch when no radar can see the location
  (> 2 × `RADAR_RANGE_KM[NEXRAD]`), defers to auto radar when it is on, and in
  Expert mode writes only the addressed pane (`updateExpertPane(activeExpertPane, …)`)
  so a sibling pane's radar is never rewritten.
- `openAlertOnMap` now calls it with the focused polygon's centre, so every alert
  entry point (map polygon, alert rail row, banner, details card, `?alert=` deep
  link — all four call the same helper) runs the full chain.
- `warmRadarSite(siteId)` — fires one low-zoom tile request for the new site the
  moment the alert is clicked, so the Level II volume fetch overlaps the camera
  flight instead of starting after it.
- A `LOADING <site> RADAR` chip in `RadarMap` ("First scan fetch for this site
  takes a few seconds") armed only when the raster tile URL actually changes, so
  the previous site's radar can never be mistaken for the new location's data.

## 3. Verified after

```
BEFORE  site=KLZK                 camera=[-98.6, 39.8]        tiles={KLZK: 48}
CLICK   (Heavy Freezing Spray Warning, NWS Fairbanks AK)
T+0.9s  site=PAEC   camera=[-167.2, 61.8]   chip="LOADING AEC RADAR"
T+7.0s  site=PAEC   camera=[-167.4, 61.9]   tiles={KLZK: 48, PAEC: 13}
```

The alert details panel, the selection, the camera, the radar site and the radar
product all agree, and the map says "loading" while the volume arrives.

## 4. Remaining gaps in this workflow

- **The ~6.6–7.9 s cold volume fetch is unchanged** (see the Responsiveness
  Audit). Warming hides part of it; the fetch itself is the dominant cost.
- **Only one tile is warmed**, so the operator still sees the loading chip for
  the first few seconds of a brand-new site.
- **In quad/expert layouts the alert centering moves every pane's camera** (all
  panes share `syncGroup`); only the addressed pane's radar follows.