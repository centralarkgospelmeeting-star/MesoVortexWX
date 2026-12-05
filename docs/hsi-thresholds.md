# HSI Thresholds

Scores are rounded to the nearest integer, clamped to 0–100, and classified with
inclusive ranges. `hsiBandForScore()` and `HSI_BANDS` are the single source of
truth.

| Score | Level | Meaning |
| ---: | --- | --- |
| 0–5 | Quiet | No meaningful hazard signal in verified inputs. |
| 6–15 | Low Impact | Weak or isolated signal; routine monitoring. |
| 16–30 | Elevated | Ingredients or reports are present but not severe. |
| 31–50 | Significant | A severe hazard is plausible and supported by multiple inputs. |
| 51–70 | Major Event | Strong, correlated signals across categories. |
| 71–85 | Dangerous | High-end severe context with life-safety implications. |
| 86–95 | Extreme | Multiple independent extreme indicators agree. |
| 96–100 | Catastrophic | Rare, multi-category extreme event. Requires several independent indicators. |

## Rarity rules

- `HSI > 90` is intentionally rare: it requires strong environment, radar,
  ground truth, and official inputs at the same time.
- `HSI > 95` is extremely rare: essentially every category must be near its
  ceiling and mutually consistent.
- `HSI 100` requires multiple independent extreme indicators. No single factor,
  warning, report count, or radar signature can reach it. Because category
  weights are fixed, a single category contributes at most 30 points.

## `DATA INCOMPLETE` and `DATA UNAVAILABLE`

`DATA INCOMPLETE` is a state, not a band. It is returned when:

- any required input is unavailable, or
- weighted data completeness is below 60%.

`subscores` distinguish "unavailable" from "zero": a category with no verified
input is `null`, while a category with verified quiet inputs is `0`.

## Confidence

Confidence is `LOW`, `MEDIUM`, or `HIGH` and is independent of threat severity.
A violent tornado with sparse data can be `LOW` confidence; a quiet day with
complete data can be `HIGH` confidence.

| Component | Weight | Source |
| --- | ---: | --- |
| Completeness | 50% | Weighted fraction of usable inputs per category |
| Source agreement | 30% | Mean absolute deviation of available category scores |
| Recency | 20% | Age of the freshest primary radar/sounding input |

Caps:

- Fewer than all 5 categories available → at most `MEDIUM`.
- Completeness <50% → at most `MEDIUM`; <30% → `LOW`.
- Source agreement unavailable or <0.5 → at most `MEDIUM`.
- Recency unknown or older than 30 minutes → at most `MEDIUM`.

`confidence` is the level string. `confidenceScore` is the numeric 0–1 value kept
for existing callers, and `confidenceDetail` exposes the components and caps.

## Trend

The trend engine compares the current score to stored observations at 15, 30,
and 60 minutes ago. A sample is used when it falls within ±7.5 minutes of the
window target.

| Delta | Direction |
| --- | --- |
| ≥ +3 | `RISING` |
| −3 to +3 | `STEADY` |
| ≤ −3 | `FALLING` |
| no usable sample | `UNKNOWN` |

The 15-minute window is preferred, then 30, then 60. Trend is `UNKNOWN` until
real score history exists; it is never synthesized from a forecast curve.

## Near-term hazard potential

`nearTermHazardScore` is calculated separately from the current score:

```
nearTerm = clamp(round(0.6 × environment + 0.4 × radar + trendAdjustment), 0, 100)
```

where `trendAdjustment = clamp(0.5 × trendDelta, −10, +10)`. It is `null` when
both environment and radar are unavailable.

This is a short-horizon hazard potential indicator. It is **not** a tornado
prediction, not a deterministic storm forecast, and not a probability of a
specific event occurring at a specific address.

## Presentation rules

- Always show the numeric score with its band label.
- Show `DATA INCOMPLETE` when inputs are missing; never fill the gap with a
  plausible-looking value.
- Show confidence and trend alongside the score.
- Show the top contributors and the strongest genuine limiters.
- Always label HSI as a local deterministic index, not an official product.
