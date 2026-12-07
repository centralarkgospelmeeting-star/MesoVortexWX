# Phase 18 Rotation Detection Report

## Mission

Build an **explainable rotation detection engine** that identifies and visualizes
areas of meaningful radar-indicated rotation.

This engine is explicitly **not** tornado prediction, **not** AI forecasting, and
**not** an EF/tornado rating system. It compares measured Level II diagnostics
against fixed, published-style deterministic thresholds and explains every marker
it produces.

## Scope of this phase

| Item | Delivered |
|---|---|
| Deterministic detection engine | `lib/radar/rotation-detection.ts` |
| Detection levels 0-4 | `ROTATION_LEVELS`, `RotationLevel`, marker `level`, result `rotationLevel` |
| Rotation marker / confidence / trend / classification | `RotationMarker`, `RotationDetectionResult` |
| Rotation polygon / ring / track / label | `rotationMarkersGeoJson()` + `components/RadarMap.tsx` |
| Map overlays | `components/RadarMap.tsx` |
| Analysis panel display | `components/radar/StormAnalysisPanel.tsx` |
| HSI exposure | `rotationHsiFields()`, `RadarIntensityInput.rotationScore/Trend/Confidence` |
| Scan notification | one-shot `ww-radar-pill--scan-arrival` + `NEW SCAN · SITE · TIME` badge |
| Tests | `scripts/test-rotation-detection.mjs` |
| Reports | this file + threshold, visualization, HSI notes |

## Inputs

All inputs come from the existing `/api/radar/storm-analysis` payload, which is
built from raw NOAA NEXRAD Level II archive files. Applies Level II:

| Engine input | Source field | Notes |
|---|---|---|
| Velocity | `rotationCouplets[].deltaVelocityKt`, radial velocity sweeps | Radial only; never re-synthesized |
| Storm Relative Velocity | `quality.stormMotionCorrected` | Only scored when a verified storm-motion-corrected field supplies it; otherwise `DATA UNAVAILABLE` |
| Gate-to-Gate Shear | `rotationCouplets[].azimuthalShearS1` (adjacent gate pair) | Only present where upstream analysis measures it |
| Azimuthal Shear | `rotationCouplets[].azimuthalShearS1`, `nrotPeaks[].azimuthalShearS1` | s⁻¹ |
| Rotation Trends | `RotationTrendSample` history built from `rotationTrendSample()` | Requires at least two distinct observed scans |
| Radar Volume History | `historyRef` in the analysis panel, capped at 12 samples | Observed positions only; never interpolated |
| NROT-style normalized rotation | `nrotPeaks[].nrot` | Diagnostic only; not GR2 Analyst NROT |

Missing inputs never produce an inferred rotation. They are reported through
`unavailableInputs` and rendered as `DATA UNAVAILABLE`.

## Outputs

`RotationDetectionResult` (`lib/radar/rotation-detection.ts:120-151`):

| Output | Field |
|---|---|
| Rotation marker | `markers[]` (up to 12 merged markers) |
| Rotation confidence | `strongest.confidence` (`LOW`/`MEDIUM`/`HIGH`) + `confidenceScore` 0-100 |
| Rotation trend | `trend` / `trendDelta` / `rotationTrend` |
| Rotation classification | `strongest.classification` and `rotationLevel` 0-4 |
| Deterministic strength | `rotationScore` 0-100 |
| Observed track | `track[]` |
| Detection metadata | `detector: 'DETERMINISTIC_ROTATION_DETECTION_ONLY'`, `source`, `method`, `thresholds`, `disclaimer` |

## Classifications

| Level | Classification | Strength label | Minimum strength |
|---|---|---|---|
| 0 | NONE | No Rotation | No marker met a screening threshold |
| 1 | WEAK | Weak Rotation | ≥ 20 |
| 2 | DEVELOPING | Developing Rotation | ≥ 35 |
| 3 | STRONG | Strong Rotation | ≥ 55 |
| 4 | INTENSE | Intense Rotation | ≥ 75 |

Level strings come from `ROTATION_LEVELS`, so the panel, map popup, label glyph
and track metadata cannot drift apart.

## What was changed in Phase 18

### Engine (`lib/radar/rotation-detection.ts`)

- Added `RotationLevel` and `ROTATION_LEVELS` metadata for levels 0-4.
- Added `level` to every marker and `rotationLevel` to the result.
- Added `RotationTrackPoint`, `RotationTrackSample` position fields, and a real
  `buildTrack()` that uses only observed sample positions. Two or more observed
  points are required before a track is drawn; nothing is interpolated,
  extrapolated, or fitted.
- Added `rotationScore`, `rotationTrend`, `rotationConfidence` and the
  `rotationHsiFields()` helper for HSI consumption.
- `rotationMarkersGeoJson()` now returns `points`, `rings`, `polygons` and
  `tracks`. Point properties carry `level` and a `label` such as
  `L3 STRONG 69`; track features carry `strongestLevel`.

### Map (`components/RadarMap.tsx`)

- Accepts a precomputed `RotationDetectionResult` via
  `asRotationDetection()` (checked against
  `detector === 'DETERMINISTIC_ROTATION_DETECTION_ONLY'`) instead of re-running
  the engine on an already-computed result.
- New layer ids: `mv-rotation-detection-track-source`,
  `mv-rotation-detection-track-line`, `mv-rotation-detection-label`.
- Marker popup now shows `LEVEL n · CLASS ROTATION`, `Max rotation (NROT-style)`,
  velocity delta, azimuthal shear, gate-to-gate shear, storm-relative velocity,
  trend, strength, confidence, reason-for-detection and the detection-only
  disclaimer.
- One-shot active-weather-only scan notification:
  `hasActiveWeather()` gates the notice on a warning/emergency polygon **or** a
  detected circulation. Quiet weather never pulses. On arrival the active radar
  pill receives `ww-radar-pill--scan-arrival` for 1.8 s and a
  `data-radar-scan-notice` badge shows `NEW SCAN · SITE · TIME`.

### Analysis panel (`components/radar/StormAnalysisPanel.tsx`)

- Added `Level` (L0-L4) and `Track points` statistics.
- Table now shows Level, Max rotation and the HSI exposure line
  (`rotationScore`, `rotationTrend`, `rotationConfidence`).

### HSI (`lib/hazard-severity.ts`)

- `RadarIntensityInput` gained optional `rotationScore`, `rotationTrend`,
  `rotationConfidence` (documented as reserved for a future HSI engine).
- `stormAnalysisToRadarInput()` forwards a `payload.rotationDetection` summary
  when one is present.

## Behavior: what happens when rotation is detected

1. The analysis panel computes the deterministic result from the live Level II
   payload and forwards it to the page (`onRotationChange`).
2. `RadarMap` draws:
   a closed rotation ring (`mv-rotation-detection-ring-*`), the same closed
   geometry exposed as the rotation polygon, a dashed observed track line, a
   halo that subtly pulses opacity/blur, a marker circle, and a text label
   (`L3 STRONG 69`).
3. Clicking a marker, ring, polygon, halo or label opens a popup with
   gate-to-gate shear, velocity delta, max rotation (NROT-style), recent trend,
   strength, confidence, and the reason for detection.

## Explicitly not implemented

- No tornado probability.
- No EF scale or tornado rating.
- No claim that a tornado exists.
- No AI, ML, or black-box classifier; no `Math.random`, no `fetch` in the
  engine, no external service call.
- No motion vector, forecast track, or extrapolated position.

## Verification

- `npm run typecheck` — clean.
- `npm run test:verify` — PASS (includes
  `PASS: Rotation detection engine deterministic contracts`).
- `npm run build` — clean production build.
- Screenshots — `docs/phase18-screenshots/`.

See `docs/phase18-verification.md` for the full command log summary.