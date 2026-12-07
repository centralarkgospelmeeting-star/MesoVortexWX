# Phase 18 Visualization Report

Rotation overlays are drawn in `components/RadarMap.tsx` from the GeoJSON
returned by `rotationMarkersGeoJson(result)` in
`lib/radar/rotation-detection.ts`. The engine supplies data; the map supplies
paint.

## Source and layer ids

| Purpose | Id | Type |
|---|---|---|
| Marker centers | `mv-rotation-detection-source` | GeoJSON `Point` |
| Rotation ring stroke | `mv-rotation-detection-ring-line` | GeoJSON `LineString` |
| Rotation polygon / ring fill | `mv-rotation-detection-ring-fill` | GeoJSON `Polygon` |
| Rotation track | `mv-rotation-detection-track-source` / `mv-rotation-detection-track-line` | GeoJSON `LineString` |
| Rotation label | `mv-rotation-detection-label` | `symbol` |
| Marker halo | `mv-rotation-detection-halo` | `circle` (subtle opacity/blur pulse) |
| Marker dot | `mv-rotation-detection-circle` | `circle` |
| Scan notice badge | `data-radar-scan-notice` | DOM |

The rotation polygon is the same closed ring geometry as the ring fill, exposed
under both names (`rings` and `polygons`) so callers can use either label. No
additional geometry is generated.

## Marker duration and geometry

- `rotationMarkersGeoJson()` emits one feature per merged marker, up to 12.
- Each ring uses `ringCoordinates(lon, lat, radiusKm, 36)` on a spherical earth.
- Point properties: `id`, `classification`, `level`, `label` (`L3 STRONG 69`),
  `strength`, `confidence`, `trend`, the four rotation metrics, and `why`.
- Track features carry `levels` and `strongestLevel`; a track feature is emitted
  only when at least two observed positions exist.

## Highlight behavior when rotation is detected

1. The analysis panel computes the deterministic result from the live Level II
   payload and forwards it upward via `onRotationChange`.
2. The page passes it to `RadarMap` as `rotationAnalysis`.
3. `asRotationDetection()` accepts either a precomputed
   `RotationDetectionResult` (detector id `DETERMINISTIC_ROTATION_DETECTION_ONLY`)
   or a raw storm-analysis payload; it never re-runs detection on a precomputed
   result, so the map and the panel always agree.
4. Every marker's region is highlighted: ring + polygon fill + halo + colored
   marker dot + text label.
5. The halo alternates opacity 0.14/0.24 and blur 0.9/0.6 every 1100 ms while
   the page is visible. This is a visibility nudge only; it never changes any
   detection value and never implies increasing tornado threat.
6. The region is clickable to see shear, velocity delta and trend immediately.

## Click explainability (marker popup)

Clicking the marker dot, halo, ring, polygon, track area or label opens a popup
containing, in order:

| Field | Source |
|---|---|
| `LEVEL n · CLASS ROTATION` | `marker.level`, `marker.classification` |
| Analyte | `marker.analyte` (`circulation` → "Detected circulation") |
| Strength | `marker.strength` / 100 |
| Confidence | `marker.confidence` (`LOW`/`MEDIUM`/`HIGH`) and `confidenceScore` |
| Recent trend | `marker.trend` and `trendDelta` |
| **Velocity delta** | `metrics.velocityDeltaKt` (kt) |
| **Max rotation (NROT-style)** | `metrics.normalizedRotation` (unitless) |
| **Azimuthal shear** | `metrics.azimuthalShearS1` (s⁻¹) |
| **Gate-to-gate shear** | `metrics.gateToGateShearS1` (s⁻¹) |
| Storm-relative velocity | `metrics.stormRelativeVelocityKt` (kt) |
| **Reason for detection** | `marker.whyFlagged` |
| Limit statement | `marker.disclaimer` |

Any metric that the radar volume did not measure renders `DATA UNAVAILABLE`.
Nothing is estimated to fill a blank.

## Label styling

`text-color` is a `match` on classification:

| Classification | Color |
|---|---|
| INTENSE | `#fecaca` |
| STRONG | `#fca5a5` |
| DEVELOPING | `#fcd34d` |
| other (WEAK) | `#fde047` |

Labels use `text-allow-overlap` and `text-ignore-placement` so dense marker
clusters remain readable, with a dark halo for contrast.

## Radar scan notification (active weather only)

`hasActiveWeather()` returns true when either:

- any visible alert feature is category `warning`, or its event matches
  tornado / severe thunderstorm / flash flood / storm surge / hurricane /
  typhoon / emergency; **or**
- a rotation detection is available with at least one marker.

When both conditions hold and a *verified new scan* arrives (requires
`scanTimeAvailable`, the same product/site/tilt context, a changed scan key, a
changed tile URL, and FastScan enabled):

- the active radar pill receives class `ww-radar-pill--scan-arrival` for 1.8 s
  (one-shot keyframe `ww-radar-pill-scan-arrival`, `border-color` change only);
- a `NEW SCAN · <SITE> · <TIME> UTC` badge is displayed next to the existing
  `FASTSCAN READY · VERIFIED …` status;
- switching radar sites clears the notice.

There is no looping animation, no flashing, and no notification during quiet
weather. `prefers-reduced-motion: reduce` removes the animation while keeping the
timestamp badge.

## Screenshots

| File | Shows |
|---|---|
| `phase18-01-rotation-detection-panel.png` | Live KLZK Level II detection panel: Level L4, 12 detections, strength 75/100, HIGH confidence, track/history counters, max rotation column, HSI exposure line |
| `phase18-02-map-rotation-ring-label.png` | Expert-mode map with rotation rings, halos, labels (`L4 INTENSE 75`, `L3 STRONG 63`) around the analyzed region |
| `phase18-03-marker-explainability-popup.png` | Clicked marker popup: velocity delta, max rotation, azimuthal shear, gate-to-gate shear, trend, reason for detection and the detection-only disclaimer |
| `phase18-04-new-scan-notification.png` | Active-weather scan arrival: `NEW SCAN · LZK · 17:13:00 UTC` badge beside `FASTSCAN READY · VERIFIED …` |
| `phase18-05-scan-arrival-pulse.png` | One-shot pill pulse on the active LZK site pill, captured while the `ww-radar-pill--scan-arrival` class is applied (computed animation `ww-radar-pill-scan-arrival`) with the 17:17:00 UTC badge |