# HSI Calibration

Calibration fixes the relationship between verified inputs and the 0–100 score.
It is deliberately simple and auditable: no learned coefficients, no hidden
weights, and no event-specific branches. Historical events appear in this
document only as reference points for human review; they are never encoded in
`lib/hazard-severity.ts`.

## Calibration fixtures

`scripts/test-hsi.mjs` locks six scenarios. The values below are the expected
outputs of the current engine.

| Scenario | Environment | Radar | Reports | Official | Impact | Score | Level | Confidence |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | --- | --- |
| Quiet | 0 | 0 | 0 | 0 | 0 | **0** | Quiet | HIGH |
| Marginal environment | 32 | — | — | — | — | **10** | Low Impact | MEDIUM |
| Severe thunderstorm | 73 | 50 | 24 | 24 | 47 | **49** | Significant | HIGH |
| Tornado warning | 73 | 66 | 39 | 37 | 47 | **58** | Major Event | HIGH |
| Tornado Emergency only | — | — | — | 30 | — | **3** | Quiet | LOW |
| Extreme multi-signal | 100 | 100 | 100 | 100 | 100 | **100** | Catastrophic | HIGH |

`—` means the category has no verified input and contributes zero without
renormalization.

### Quiet

- CAPE 100 J/kg, CIN 0, shear 10 kt, SRH 0, STP 0, EHI 0, LCL 2500 m.
- Radar below severe thresholds, no debris or hail signature.
- No reports, no warnings, no outlook risk, sparse population.
- Result: **0 / Quiet**, all five categories available, confidence HIGH.
- Weak inhibition is neutral; CIN never adds hazard points by itself.

### Marginal environment

- CAPE 1200 J/kg, CIN −40, shear 25 kt, SRH 60, STP 0.5, EHI 0.6, LCL 1800 m.
- No radar, reports, official signals, or population inputs.
- Result: **10 / Low Impact**, `DATA INCOMPLETE`, confidence capped at MEDIUM.
- The environment category scores 32 and contributes `32 × 0.30 = 9.6 → 10`.
  It is not scaled up to fill the missing categories.

### Severe thunderstorm

- CAPE 2500 J/kg, shear 45 kt, SRH 180, STP 2.5, LCL 900 m.
- 60 dBZ, 200 strong gates, 30 kt couplet, hail signature, 45 kft tops.
- 4 hail, 3 wind, 1 damage report in 60 minutes.
- Severe Thunderstorm Warning, SLGT outlook, marginal flood risk.
- Moderate population and facility exposure.
- Result: **49 / Significant**, confidence HIGH.

Weighting check:

```
environment 73 × 0.30 = 21.9
radar       50 × 0.30 = 15.0
reports     24 × 0.20 =  4.8
official    24 × 0.10 =  2.4
impact      47 × 0.10 =  4.7
                         ----
                         48.8 → 49
```

### Tornado warning

- Same environment as the severe case.
- 50 kt couplet, 0.010 s⁻¹ gate-to-gate shear, NROT 1.8, no debris signature.
- 1 tornado, 4 hail, 3 wind, 2 damage reports.
- Tornado Warning, ENH outlook, 10% tornado probability.
- Result: **58 / Major Event**, confidence HIGH.
- A tornado warning alone adds 16 official points and cannot approach the top of
  the scale; the score rises because environment, radar, and reports agree.

### Tornado Emergency only

- A single verified Tornado Emergency, no environment, radar, reports, or
  population input.
- Result: **3 / Quiet**, `DATA INCOMPLETE`, confidence LOW.
- Official signals are capped at 10%; `30 × 0.10 = 3`. This is the explicit
  guard against warning-count-driven scoring.

### Extreme multi-signal

- CAPE 4500 J/kg, CIN 0, shear 65 kt, SRH 450, STP 5, EHI 6, LCL 600 m.
- 70 dBZ, 600 strong gates, 80 kt couplet, 0.015 s⁻¹ shear, 70 kt rotation,
  debris signature, hail signature, 65 kft tops, low CC.
- 6 tornado, 12 hail, 12 wind, 12 flood, 12 damage reports.
- Tornado Emergency, Destructive Severe Thunderstorm Warning, Flash Flood
  Emergency, HIGH SPC outlook, EXTREME fire weather, HIGH ERO, high probabilities.
- Dense population with hospitals, schools, nursing facilities, and critical
  infrastructure.
- Result: **100 / Catastrophic**, confidence HIGH. Every category reaches 100
  independently; this is the only fixture that can reach 100.

## Single-category bounds

The fixed weights make isolated signals structurally incapable of a high score:

| Only category available | Maximum possible HSI |
| --- | ---: |
| Environment | 30 |
| Radar | 30 |
| Ground truth | 20 |
| Official signals | 10 |
| Population impact | 10 |

The test suite asserts each bound directly. A violent radar couplet, a Tornado
Emergency, or a large report count cannot independently produce an extreme HSI.

## Confidence calibration

Confidence measures data quality, not danger:

- Complete, fresh, mutually consistent inputs → `HIGH`.
- Missing categories, stale inputs, or disagreement → `MEDIUM`.
- Large gaps, no agreement check, or very stale data → `LOW`.

The Tornado Emergency-only fixture is the canonical example: the hazard is
serious, but the index refuses to express high confidence from one signal.

## Trend calibration

Trend uses only stored HSI history:

- Score fell 8 points over 15 minutes → `FALLING`.
- Score unchanged within ±3 points → `STEADY`.
- No history → `UNKNOWN`.

The Quiet and severe fixtures return `UNKNOWN` because a single snapshot must not
invent a trend. The trend test supplies explicit 15/30/60-minute samples.

## Historical references (not scoring branches)

The following events are useful for human sanity-checking of the scale. They are
listed here only as references; the engine contains no event names, no dates, no
EF assumptions, and no per-event coefficients.

| Reference | Why it matters for calibration |
| --- | --- |
| Bridge Creek–Moore, OK (1999) | Extreme environment + violent tornado; illustrates why 96–100 must be rare and multi-signal. |
| Greensburg, KS (2007) | Violent tornado with strong radar and ground truth; high-end but not automatically 100. |
| Joplin, MO (2011) | High population impact on a violent tornado; shows why impact is capped at 10%. |
| Vilonia, AR (2014) | Strong environment and tornado reports; a reminder that one category cannot dominate. |
| Mayfield, KY (2021) | Long-track destructive event with official emergency signals; official points remain capped. |
| Rolling Fork, MS (2023) | Nighttime violent tornado; demonstrates the value of confidence and data completeness. |

If a future calibration change would make any of these events score 100 from a
single category, the change is wrong. If a routine severe thunderstorm scores in
the 70s, the change is also wrong.

## Calibration limits

- HSI is not a forecast, probability, or EF rating.
- Report counts are sparse and lag; they are one 20% category.
- Sounding inputs are only used when a real observed profile is available.
- Missing values are never estimated, interpolated, or borrowed from climatology.
- Calibration must be re-verified with `npm run test:verify` after any point-table
  change. The six fixtures are the regression contract.
