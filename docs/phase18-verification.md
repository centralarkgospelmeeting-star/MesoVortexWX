# Phase 18 Verification

## Commands

| Command | Result |
|---|---|
| `npm run typecheck` | PASS — `tsc --noEmit` clean, no errors |
| `npm run test:verify` | PASS — 40 test scripts, all PASS |
| `npm run build` | PASS — Next.js production build completed |
| `node scripts/test-rotation-detection.mjs` | PASS |
| `node scripts/test-hsi.mjs` | PASS |

The log below is the tail of each command's captured output.

### typecheck

```
> mesovortexwx@1.0.0 typecheck
> tsc --noEmit
(no output — success)
```

### test:verify (tail)

```
PASS: Phase 16 satellite recovery S3
PASS: Phase 17-23 operational products restoration
PASS: Reality check and correction sprint contracts
PASS: Rotation detection engine deterministic contracts
PASS: Phase 4 performance responsiveness contracts
```
PASS count in the log: **40**.

### build (tail)

```
+ First Load JS shared by all            87.2 kB
  ├ chunks/117-ffbf7986c4f1b162.js       31.6 kB
  ├ chunks/fd9d1056-1020d24f6d85272a.js   53.6 kB
  └ other shared chunks (total)          1.96 kB

○  (Static)          prerendered as static content
ƒ  (Dynamic)         server-rendered on demand
```

## Test coverage added for Phase 18

`scripts/test-rotation-detection.mjs` now asserts:

- `ROTATION_LEVELS` maps to exactly Level 0-4 with the labels `No Rotation`,
  `Weak Rotation`, `Developing Rotation`, `Strong Rotation`, `Intense Rotation`.
- `rotationLevelForClassification` / `rotationLevelLabel` behaviour, including
  Level 1 for `WEAK` and Level 3/4 for `STRONG`/`INTENSE`.
- `RotationDetectionResult` exposes `rotationLevel`, `rotationScore`,
  `rotationTrend`, `rotationConfidence`, and `track`.
- `rotationHsiFields()` returns exactly the three future-HSI fields, and returns
  the honest zero/`UNKNOWN`/`LOW` defaults for a null result.
- Track construction: history positions plus the current marker form a track,
  ordered oldest-first, ending at the current marker position.
- `rotationMarkersGeoJson()` returns `polygons`, `tracks`, and a track
  `LineString` only when at least two observed points exist.
- Point label format `L<n> <CLASS> <strength>`, e.g. `L3 STRONG 69`.
- Radar map contract: layer ids `mv-rotation-detection-track-source`,
  `mv-rotation-detection-track-line`, `mv-rotation-detection-label`, popup
  strings `LEVEL ${marker.level}` and `Max rotation (NROT-style):`, the
  `data-radar-scan-notice` badge, the `hasActiveWeather` gate, the
  `ww-radar-pill--scan-arrival` one-shot class, and that the map consumes a
  precomputed `DETERMINISTIC_ROTATION_DETECTION_ONLY` result.
- Analysis panel contract: `Level`, `Max rotation`, `HSI exposure`,
  `rotationScore`, `rotationTrend`, `rotationConfidence`.
- `app/globals.css` contract: `@keyframes ww-radar-pill-scan-arrival` and a
  `prefers-reduced-motion: reduce` guard for `ww-radar-pill--scan-arrival`.
- `lib/hazard-severity.ts` contract: reserved optional fields
  `rotationScore`, `rotationTrend`, `rotationConfidence` on `RadarIntensityInput`.

## Live behavior verified (real KLZK Level II data)

| Check | Result |
|---|---|
| Storm analysis panel loads (12 sweeps) | PASS |
| Rotation detections | 12 markers |
| Strongest | `L4 INTENSE`, strength 75/100, confidence `HIGH (75)` |
| Strongest ΔV | 143.9 kt at 34.9 km / 142° |
| Azimuthal shear | 0.25160 s⁻¹ |
| Gate-to-gate shear | 0.25160 s⁻¹ |
| NROT-style max rotation | `DATA UNAVAILABLE` for the couplet-sourced marker (only NROT peaks carry it) |
| Storm-relative velocity | `DATA UNAVAILABLE` (radial-only volume) |
| Trend | `UNKNOWN` with one observed scan — correct, not fabricated |
| Map overlays | rings, halos, labels (`L4 INTENSE 75`, `L3 STRONG 63`) rendered |
| Marker popup | velocity delta, max rotation, azimuthal shear, gate-to-gate shear, trend, reason for detection, disclaimer |
| Scan notification | verified KLZK scan at 17:09:00 UTC, 17:13:00 UTC and 17:17:00 UTC each produced the `NEW SCAN · LZK · TIME UTC` badge; the active pill received the one-shot `ww-radar-pill--scan-arrival` class (`computed animation: ww-radar-pill-scan-arrival`) |

Note: the notification test was performed with Base Reflectivity (`N0Q`), the
product whose IEM scan-time index is verified. Base Velocity (`N0U`) reports
`scanTimeAvailable: false`, so FastScan reveal — and therefore the notification —
is intentionally disabled for that product rather than fabricating a scan time.

## Negative checks (must stay true)

- The engine contains no `Math.random`, no `fetch`, no probability and no EF
  score (asserted in `scripts/test-rotation-detection.mjs`).
- No HSI weight, category, band, or calibration fixture was changed.
- Quiet weather: `hasActiveWeather()` returns false without warnings and without
  detected markers, so no scan notification is produced.