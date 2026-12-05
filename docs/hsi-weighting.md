# HSI Weighting

The Hazard Severity Index (HSI) is a deterministic, explainable hazard score. It
answers two questions:

1. How severe is the current hazard context?
2. Is the hazard potential rising, steady, or falling over the next 15–60 minutes?

HSI is **not** a warning count, a tornado detector, an EF-rating forecast, a
report counter, a historical-event matcher, or a machine-learning model. It is
not official and never replaces an NWS product.

Every category, factor, and point value is fixed in code. The same inputs always
produce the same score, subscores, confidence, trend, and reasons.

## Fixed category weights

| Category | Weight | Inputs |
| --- | ---: | --- |
| Environment | 30% | CAPE, CIN, effective shear, SRH, STP, EHI, LCL |
| Radar | 30% | Reflectivity, velocity/rotation, gate-to-gate shear, TDS, hail signature, echo tops |
| Ground truth | 20% | Tornado, hail, wind, flood, and damage reports |
| Official signals | 10% | NWS warnings, watches, SPC outlook, fire weather, WPC ERO, SPC probabilities |
| Population impact | 10% | Density, exposed population, schools, hospitals, nursing facilities, critical infrastructure |

Weights are **never renormalized**. If a category has no verified input it
contributes zero, raises `DATA INCOMPLETE`, and reduces confidence. A missing
category is not redistributed onto the categories that are present, so an
isolated radar signature cannot inflate into a national-scale event.

`lib/hazard-severity.ts` exports the weights as `HSI_CATEGORY_WEIGHTS` and the
alias `HSI_WEIGHTS`.

The result object also exposes the requested named outputs:
`environmentScore`, `radarScore`, `reportScore`, `officialScore`, and
`impactScore`. These mirror `subscores.environment`, `subscores.radar`,
`subscores.reports`, `subscores.official`, and `subscores.impact` so callers can
consume either form without a second source of truth.

## Score formula

```
categoryScore = clamp(round(sum(factor.points)), 0, 100)
weighted      = Σ categoryScore × categoryWeight
score         = clamp(round(weighted), 0, 100)
```

A category is `null` when it has no usable inputs. Missing categories enter the
weighted sum as `0`, never as a substituted estimate.

## Category point tables

Point values are maxima per factor. A category is bounded to 0–100, so a single
category can never exceed its weight of the total.

### Environment (30%)

| Factor | Threshold → points |
| --- | --- |
| CAPE | ≥4000 → 35; ≥3000 → 29; ≥2000 → 22; ≥1000 → 14; ≥500 → 7; below → 0 |
| CIN | ≤50 J/kg → 0 (neutral); ≤100 → −2; ≤150 → −4; >150 → −8 |
| Effective/deep-layer shear | ≥60 kt → 20; ≥50 → 18; ≥40 → 16; ≥30 → 12; ≥20 → 6; below → 0 |
| 0–1 km SRH | ≥400 → 15; ≥250 → 14; ≥150 → 12; ≥100 → 9; ≥50 → 5; below → 0 |
| STP | ≥4 → 20; ≥3 → 18; ≥2 → 15; ≥1 → 10; ≥0.5 → 5; below → 0 |
| EHI | ≥5 → 5; ≥3 → 4; ≥2 → 3; ≥1 → 2; ≥0.5 → 1; below → 0 |
| LCL | ≤800 m → 5; ≤1000 → 4; ≤1200 → 3; ≤1500 → 2; ≤2000 → 1; above → 0 |

CIN is a limiter, not a hazard source. Weak inhibition is neutral; strong
inhibition subtracts from the environment score.

### Radar (30%)

| Factor | Threshold → points |
| --- | --- |
| Max reflectivity | ≥65 dBZ → 20; ≥60 → 16; ≥55 → 12; ≥50 → 8; ≥40 → 4; below → 0 |
| Strong echo coverage | ≥500 gates ≥50 dBZ → 6; ≥100 → 5; ≥1 → 3; 0 → 0 |
| Velocity couplet (ΔV) | ≥70 kt → 18; ≥50 → 15; ≥35 → 10; ≥20 → 5; below → 0 |
| Gate-to-gate shear | ≥0.010 s⁻¹ → 14; ≥0.005 → 8; ≥0.002 → 3; below → 0 |
| Rotation strength | ≥60 kt (or \|NROT\| ≥2.5) → 12; ≥40 kt (≥1.0) → 8; ≥25 kt (≥0.5) → 4; below → 0 |
| Debris signature | Verified present → 18; verified absent → 0 |
| Hail signature | Verified present → 6; absent → 0 |
| Echo tops | ≥60 kft → 4; ≥50 → 3; ≥40 → 2; ≥30 → 1; below → 0 |
| Correlation coefficient | <0.80 → 2; <0.90 → 1; otherwise 0 |

Radar values are screening inputs from verified Level II analysis. A couplet,
NROT peak, or low CC is never described as a confirmed tornado.

### Ground truth (20%)

Report counts are scoped to the selected area and a rolling window supplied by
the caller (the panel uses 60 minutes).

| Reports in window | Tornado | Hail | Wind | Flood | Damage |
| --- | ---: | ---: | ---: | ---: | ---: |
| ≥11 | 40 | 18 | 16 | 12 | 14 |
| 6–10 | 40 | 14 | 12 | 10 | 12 |
| 3–5 | 32 | 10 | 9 | 7 | 9 |
| 2 | 25 | 5 | 5 | 4 | 5 |
| 1 | 15 | 5 | 5 | 4 | 5 |
| 0 | 0 | 0 | 0 | 0 | 0 |

A successful empty feed is a real zero. A failed feed makes the category
unavailable; it is not treated as zero.

### Official signals (10%)

| Signal | Points |
| --- | ---: |
| Tornado Emergency | 30 |
| PDS Tornado Warning | 24 |
| Confirmed Tornado Warning | 20 |
| Tornado Warning | 16 |
| Tornado Watch | 6 |
| Destructive Severe Thunderstorm Warning | 14 |
| Severe Thunderstorm Warning | 8 |
| Severe Thunderstorm Watch | 4 |
| Flash Flood Emergency | 14 |
| Flash Flood Warning | 8 |
| Flash Flood Watch | 3 |
| Other NWS warning | 3 |
| SPC outlook HIGH / MDT / ENH / SLGT / MRGL / TSTM | 16 / 12 / 8 / 5 / 2 / 1 |
| SPC Fire Weather EXTREME / CRITICAL / ELEVATED | 8 / 6 / 3 |
| WPC ERO HIGH / MDT / SLGT / MRGL | 8 / 6 / 4 / 2 |
| Tornado probability ≥30 / ≥15 / ≥10 / ≥5 / ≥2% | 10 / 7 / 5 / 3 / 1 |
| Hail or wind probability ≥45 / ≥30 / ≥15 / ≥5% | 6 / 5 / 3 / 1 |
| Flash flood risk high / moderate / marginal | 6 / 4 / 2 |
| Tropical or winter impact high / moderate / low | 4 / 2 / 1 (tropical); 3 / 2 / 1 (winter) |

Official signals are capped at 10% of the score. A Tornado Emergency by itself
therefore cannot produce a high HSI.

### Population impact (10%)

| Factor | Threshold → points |
| --- | --- |
| Density | ≥2500/km² → 40; ≥1000 → 34; ≥500 → 28; ≥250 → 22; ≥100 → 16; ≥50 → 10; ≥10 → 6; below → 0 |
| Exposed population | ≥250k → 20; ≥100k → 16; ≥50k → 12; ≥10k → 8; ≥1k → 4; below → 0 |
| Hospitals | ≥4 → 12; ≥2 → 8; ≥1 → 5 |
| Schools | ≥6 → 10; ≥3 → 7; ≥1 → 4 |
| Nursing facilities | ≥6 → 8; ≥3 → 6; ≥1 → 3 |
| Critical infrastructure | ≥6 → 10; ≥3 → 7; ≥1 → 4 |

Impact is capped at 10%. It distinguishes a violent tornado over open fields
from the same storm approaching a dense population and critical facilities; it
cannot dominate the meteorological evidence.

## Explainability contract

Each factor carries:

```ts
{
  id: string;
  category: 'environment' | 'radar' | 'reports' | 'official' | 'impact';
  label: string;
  effect: 'POSITIVE' | 'NEGATIVE' | 'NEUTRAL';
  value: number | string | boolean | null;
  detail: string;
  points: number;
  source: string;
}
```

`calculateHsi()` also returns `reasons[]`, ranked positive contributors followed
by genuine limiters (negative points or a verified negative boolean such as an
absent debris signature). Displayed text is derived from the same factors, so the
panel and the score cannot disagree.

## Missing data

- Missing categories contribute zero and are never estimated.
- `DATA INCOMPLETE` is returned whenever any input is unavailable or total
  completeness is below 60%.
- A category with no usable input is `null` in `subscores`, not `0`.
- The engine performs no network requests and contains no randomness.
