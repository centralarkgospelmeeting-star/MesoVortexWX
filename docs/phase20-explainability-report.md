# Phase 20 Explainability Report

## Requirement

The dashboard must explain the score and must not feel like a black box. This
report documents exactly what an operator can trace for every number.

## 1. Score provenance

Every displayed number has one of four provable origins:

| Number | Origin |
|---|---|
| HSI score, threat level, confidence, trend, subscores | `calculateHsi()` in `lib/hazard-severity.ts` — the same deterministic function the HSI rail panel uses |
| Category bars and weights | `result.subscores` + `HSI_CATEGORY_WEIGHTS` (30/30/20/10/10, sum = 1) |
| Trend graph points | `lib/hsi/history-store.ts` observations of that same score |
| 30 / 60-minute values | `lib/hsi/forecast.ts` linear continuation of the observed slope |

Nothing is copied from a UI cache, nothing is smoothed, and nothing is
recomputed for display purposes.

## 2. Contributing factors

`lib/hazard-severity.ts` already returns every `HsiFactor` with an `effect`
and signed `points`. The dashboard splits them three ways:

| Bucket | Rule | Meaning |
|---|---|---|
| **Positive factors** | `points > 0` | Raises a category score |
| **Negative factors** | `points < 0` | Reduces a category score (the only real reduction; CIN is the engine's sole signed-negative input) |
| **Neutral** | `points === 0` | Measured but moved nothing — e.g. "no debris signature observed" is reported as `NEGATIVE` effect with 0 points by the engine |

The neutral bucket matters for honesty: a verified-absent signature is shown as
neutral rather than as a score reduction it did not cause. It is available
behind a disclosure row so the operator can still see it.

Each entry shows label, the engine's own `detail`, and `source` (e.g.
`KLZK Level II`, `RAOB`, `NWS`).

## 2b. Reasons

The engine also returns an ordered `reasons` output — a sentence-per-factor
summary already carrying the `+` / `−` / `·` sign convention. The dashboard
renders it **verbatim**, unedited and unfiltered, in a dedicated `Reasons` block
directly below the contributing factors.

This matters for auditability: the reason list is the engine's own
self-description, so it can be diffed against `calculateHsi()`'s output rather
than paraphrased by the UI. A factor's detail string and the reason string are
different views of the same measurement.

Live example from KLZK (national scope):

```
·+ Deep-layer shear 54 kt
·+ LCL 600 m
·+ 143 other warnings in scope
·- CIN 9994 J/kg; strong inhibition
```

## 3. Transparency section

| Field | Source | Meaning |
|---|---|---|
| Available sources | `subscores[c] !== null` | Category reported for this area |
| Unavailable sources | `subscores[c] === null` | Category missing, with the weight it would have carried |
| Sources reporting | `result.sourceCount` | 0–5 |
| Data completeness | `result.dataCompleteness` (0–1) | Weighted category coverage, the same number the engine's confidence uses |
| Unavailable inputs | `result.unavailable` | Per-field labels: `SRH`, `STP`, `EHI`, `Reflectivity coverage`, `Velocity couplet`, `Debris signature`, … |

### 3b. Confidence drivers

Confidence is not a single number the dashboard asserts; it is the engine's
`confidenceDetail`, shown in full:

| Driver | Source | Range |
|---|---|---|
| **Completeness** | `confidenceDetail.components.completeness` | 0–1 (50% of the raw weight) |
| **Agreement** | `confidenceDetail.components.agreement` | 0–1 (30%) |
| **Recency** | `confidenceDetail.components.recency` | 0–1 (20%) |
| **Caps** | `confidenceDetail.caps[]` | Every rule that forced the level down |

The three components are re-weighted by whichever are present, so a missing
component shows `DATA UNAVAILABLE` rather than a fabricated zero — the same
honesty rule the engine uses internally.

Live example from KLZK (national scope):

```
COMPLETENESS  38%
AGREEMENT     88%
RECENCY        0%

↓ 3 of 5 categories available
↓ Data completeness 38%
↓ Inputs are stale
```

This answers the question "why is confidence only MEDIUM?" that a bare level
and percentage could not.

The example format from the phase brief
(`Environment: Available · Radar: Available · Reports: Unavailable`) is exactly
what the section renders, extended with weights and reasons.

## 4. Trend graph

- Windows: Last Hour, Last Six Hours, Last Day (`HSI_HISTORY_WINDOWS`).
- Y axis 0–100, X axis time, polyline over **observed** points only.
- Fewer than two observed points in a window → the section states
  "Not enough observed history … nothing is interpolated to fill the gap."
- The engine's own trend (`result.trend`) and its 15/30/60-minute deltas are
  printed next to the graph so the line can be compared against the reported
  direction.

## 5. Forecast panel

- Current HSI is the measured score.
- 30-minute and 60-minute values are a linear continuation of the observed
  slope; each carries its own projection confidence and the note that explains
  the exact slope, span, and sample count used.
- Without 30 minutes of observed span, the value is `—` with the reason, never
  a number.
- The section is titled "Forecast Panel · Near-Term Hazard Potential" and
  states it is not a tornado prediction, not a storm forecast, and not a
  probability. The engine's own `nearTermHazardScore` is printed separately and
  labelled as the engine's number, not as a prediction.

## 6. MesoAI (Supernatur) preparation

`lib/hsi/explain.ts` produces the structured payloads a future generation layer
would consume, tagged `mesovortex.hsi.explain.v1`:

| Structure | Builder | Fields |
|---|---|---|
| `HsiExplanation` | `buildHsiExplanation` | score, threat level, positive/negative/neutral factors, category breakdown with weights, source status, completeness, confidence, trend, caveat |
| `HsiThreatSummary` | `buildHsiThreatSummary` | area label, headline sentence, score, threat level, confidence, trend, ordered drivers, limiting factors, unavailable inputs, source count, caveat |
| `HsiForecastSummary` | `buildHsiForecastSummary` | area, current value, confidence, trend, horizons with value/basis/note, caveat |
| `HsiDashboardSnapshot` | `buildHsiDashboardSnapshot` | all of the above plus trend history and the limits list |

No natural language is generated here. These are inputs for a separately gated
layer; the headline sentence in `HsiThreatSummary` is the only prose, and it is
a template over measured values, not a generated narrative.

## 7. Why nothing here is a black box

| Question an operator can answer from this surface | Where |
|---|---|
| Why is the score this value? | Contributing factors, ordered by absolute contribution, plus the engine's own `Reasons` block verbatim |
| Which inputs moved it? | Factor `points`, `detail`, `source` |
| Which inputs were missing? | Transparency → unavailable sources + unavailable input list |
| How sure is the number? | Confidence level + % + the three weighted drivers **and** every cap that lowered it |
| Is it getting worse? | Trend graph + engine trend + 15/30/60 m deltas |
| What happens next? | Forecast panel, with the exact observed slope used |
| What is this *not*? | Caveat line on every section; no EF, no probability, no tornado claim |