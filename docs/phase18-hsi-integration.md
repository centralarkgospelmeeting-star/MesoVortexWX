# Phase 18 HSI Integration Notes

Phase 18 exposes rotation to a future hazard-severity (HSI) engine without
changing the HSI engine itself and without making rotation a probability.

## What is exposed

`lib/radar/rotation-detection.ts` now returns three normalized fields on
`RotationDetectionResult` and publishes a small helper:

```ts
export type RotationHsiInput = {
  rotationScore: number;              // deterministic 0-100 detection strength
  rotationTrend: RotationTrendDirection; // RISING | STEADY | FALLING | UNKNOWN
  rotationConfidence: RotationConfidenceLevel; // LOW | MEDIUM | HIGH
};

export function rotationHsiFields(result): RotationHsiInput
```

| Field | Meaning | Values |
|---|---|---|
| `rotationScore` | Deterministic strength of the strongest marker | 0-100 integer; **not** a probability |
| `rotationTrend` | Direction of rotation strength change | `RISING` / `STEADY` / `FALLING` / `UNKNOWN` |
| `rotationConfidence` | Confidence in the measurement | `LOW` / `MEDIUM` / `HIGH` |

They are also mirrored onto the result as `rotationLevel`, `rotationScore`,
`rotationTrend`, `rotationConfidence`, and onto each marker as `level`.

`lib/hazard-severity.ts` now accepts the same three as an optional radar input:

```ts
RadarIntensityInput = {
  …
  rotationScore?: number | null;
  rotationTrend?: HsiTrendDirection | null;
  rotationConfidence?: HsiConfidence | null;
}
```

`stormAnalysisToRadarInput()` forwards `payload.rotationDetection` when the
caller supplies one, so an HSI consumer can pass a Phase 18 result without any
new dependency.

## Integration rules for the future HSI engine

1. **Do not add a category or reweight HSI.** `HSI_CATEGORY_WEIGHTS` is fixed at
   environment 0.30 / radar 0.30 / reports 0.20 / official 0.10 / impact 0.10 and
   is enforced by `scripts/test-hsi.mjs`.
2. **Keep rotation inside the radar category.** The existing radar rotation
   factor (`maxRotationKt` / `maxNrot`) stays authoritative for now; a
   `rotationScore` should either replace that factor or be added only when the
   legacy radar inputs are absent, to avoid double counting.
3. **Never convert `rotationScore` into a probability.** It is a threshold
   score. It must not feed a tornado probability, EF estimate, or rating.
4. **`rotationTrend === 'UNKNOWN'` is the honest default** for a single scan.
   Do not synthesize a trend without at least two distinct observed scan times.
5. **Unit mismatch to handle:** `RotationMarker.confidenceScore` is 0-100 while
   `HsiConfidenceDetail.score` is 0-1. `rotationConfidence` is a level string, so
   map the string directly and only rescale the numeric score if you use it.
6. **Keep the modules import-free.** Both `lib/hazard-severity.ts` and
   `lib/radar/rotation-detection.ts` are loaded by test harnesses through
   `data:text/javascript` modules, which cannot resolve relative imports. Add
   type-only imports if needed; never add value imports to either file.
7. **Re-run `npm run test:verify`** after any point-table change; the HSI
   calibration fixtures must remain byte-ident.

## Where rotation is surfaced today

- Analysis panel: `HSI exposure: rotationScore … · rotationTrend … ·
  rotationConfidence … Reserved for a future HSI engine; never a tornado or EF
  probability.`
- Rotation marker popup and track metadata carry `level`/`strongestLevel` for the
  same future use.

## Status

| Integration | Status |
|---|---|
| Rotation fields published by the engine | **WORKING** |
| Radar input accepts rotation fields | **WORKING** |
| Score contribution inside HSI | **RESERVED** (not scored yet) |
| Radar scan notification gating | **WORKING** |