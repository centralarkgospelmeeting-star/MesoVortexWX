# Phase 20 Trend Engine Report

## Purpose

Give the dashboard a *real* trend. The engine already computes a trend
direction and 15/30/60-minute windows from history — but that history existed
only in React state for the lifetime of the panel, so a reload lost it and the
"Last Day" graph had nothing to draw.

Phase 20 adds persistence for observed HSI values, exact read-back windows, and
a deterministic near-term projection derived only from an observed slope.

## Storage

`lib/hsi/history-store.ts`

| Function | Behavior |
|---|---|
| `normalizeHistory(raw)` | Drops unusable rows, clamps scores to 0–100, dedupes identical timestamps (last write wins), sorts oldest → newest |
| `pruneHistory(list, now, 24 h)` | Drops anything older than the retention window |
| `appendHistoryPoint(list, point)` | Appends an observation; a repeat of the current score inside `HSI_HISTORY_DEDUPE_MS` (60 s) is ignored so a 10 s poll cannot bloat the series; an unusable timestamp returns the list unchanged |
| `windowHistory(list, minutes, now)` | Points with `at >= now − minutes`, oldest first |
| `buildHistoryWindows(list, now)` | Every Phase 20 window in one pass, with real `spanMinutes` |
| `historySpanMinutes(points)` | `null` below two points — a single observation has no span |
| `loadHsiHistory` / `storeHsiHistoryPoint` / `clearHsiHistory` | Browser persistence under `mesovortex_hsi_history_v1`, guarded and never throwing |

Stored per point, exactly as required: **timestamp** (`at`, ISO-8601 UTC),
**score** (integer 0–100), and **trend** (the direction the engine reported when
the point was stored — never recomputed or guessed).

Boundaries: retention `HSI_HISTORY_RETENTION_MS = 24 h`, cap
`HSI_HISTORY_MAX_POINTS = 600`, dedupe `HSI_HISTORY_DEDUPE_MS = 60 s`.

Rules:

- History is written only from a fully loaded bundle. A score computed while
  inputs were still loading is not an observation and is not stored.
- `score === null` is never stored. An unavailable score cannot become a trend
  point.
- Corrupt or unavailable storage resolves to "no history", never to a guess.

## Windows

| Window | Minutes | Label |
|---|---|---|
| `hour` | 60 | Last Hour |
| `sixHours` | 360 | Last Six Hours |
| `day` | 1440 | Last Day |

The engine's own trend (`result.trend`, `trendDetails.m15/m30/m60`) is
unchanged. Phase 20 windows exist so the operator can *see* the series the
engine is reading, not to replace the engine's ±3-point steady threshold.

## Near-term projection

`lib/hsi/forecast.ts`

`fitObservedSlope(points, now)` picks the two furthest-apart observed points
inside a 6-hour lookback and returns `slopePerHour`, `fromScore`, `samplesUsed`
and `spanMinutes`. `projectHsi(current, points, minutes, now)` then returns
`clamp(round(current + slope × minutes / 60), 0, 100)`.

Guards — all produce `value: null` with a stated reason rather than a number:

| Condition | `basis` | Message shown |
|---|---|---|
| No current score | `no-current-score` | "No verified HSI score is available for the selected area…" |
| Fewer than 2 observed points | `insufficient-history` | "Observed HSI history covers N point(s), which is less than the 30-minute span required…" |
| Span below 30 minutes | `insufficient-history` | same wording, span named |
| Flat slope | `observed-slope` | "…slope is flat (0 points/hour), so the value equals the current score." |

Projection confidence is `MEDIUM` only with ≥3 observed samples spanning ≥60
minutes, otherwise `LOW`. With two samples spanning exactly 30 minutes, a value
is produced but confidence stays `LOW` — the span is the minimum that can
carry a direction at all.

The 0.6/0.4 environment+radar blend inside `calculateHsi`'s `nearTermHazardScore`
is the engine's existing number and is displayed as such; the 30/60-minute
projection is a separate, history-based continuation and is labelled separately.

## What the trend engine is not

- Not a model. No fitting, no weighting, no learned coefficient, no randomness.
- Not an interpolation of missing history. Fewer than two observed points means
  no line, and the UI says so.
- Not a storm forecast or a tornado prediction. It is a straight line through
  two observed index values.

## Determinism

`scripts/test-phase20-hsi-dashboard.mjs` pins:

- the three window labels and their lengths,
- retention, dedupe, ordering, and dedupe-of-repeated-score,
- `spanMinutes` null below two points,
- the no-current-score / insufficient-history / flat-slope branches,
- clamping into 0–100,
- that a flat slope reproduces the current score,
- that every stored point carries `at`, `score`, `trend`.