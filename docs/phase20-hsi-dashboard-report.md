# Phase 20 HSI Dashboard Report

## Mission

Build a **full-screen HSI dashboard** whose purpose is explainability: an
operator must be able to see *why* the score exists, and the dashboard must
never feel like a black box.

The dashboard is built entirely on the existing deterministic HSI engine
(`lib/hazard-severity.ts`). Phase 20 adds no scoring weight, no category, no
band, and no calibration change — see `docs/phase20-trend-engine-report.md` and
`docs/phase20-explainability-report.md`.

## Entry point

| Step | Behavior |
|---|---|
| Menu → **HSI** | Opens the dashboard (hamburger drawer, `data-menu-hsi-dashboard="true"`) |
| Escape | Closes the dashboard |
| Header ✕ | Closes the dashboard |
| Header Refresh | Re-reads the five verified inputs without losing stored history |

Opening the dashboard also closes the compact HSI rail panel and the radar
product drawer, so the explanation reads unobstructed. The rail panel itself is
untouched and still opens from its own menu item.

## Open surface

- Large panel anchored to the right, `w-[calc(100vw-1rem)]` on small screens and
  `w-[min(46rem,calc(60vw-1rem))]` from `sm` up — i.e. **40–60 % of viewport
  width**, responsive at every size.
- Root: `data-hsi-dashboard="true"`, `data-hsi-dashboard-state` =
  `loading | partial | ready`.

## Sections, top to bottom

| # | Section | Attribute | Content |
|---|---|---|---|
| 1 | Top | `data-hsi-dashboard-top` | HSI score (large), threat level, confidence + %, trend + delta, score bar, engine summary, detection-only caveat |
| 2 | Threat breakdown | `data-hsi-dashboard-breakdown` | Environment, Radar, Reports, Official Signals, Population Impact — each score, bar, and fixed weight |
| 3 | Contributing factors | `data-hsi-dashboard-factors` | Positive factors and negative factors with points, detail and source; neutral factors behind a disclosure |
| 3b | **Reasons** | `data-hsi-dashboard-reasons` | The engine's own ordered `reasons` output, verbatim, with its +/−/· coding so the score reads as a sentence |
| 4 | Trend graph | `data-hsi-dashboard-trend` | Last Hour / Last Six Hours / Last Day, observed polyline, span, stored point count, engine trend + 15/30/60 m deltas, clear-history action |
| 5 | Forecast panel | `data-hsi-dashboard-forecast` | Current HSI, 30-minute HSI, 60-minute HSI, projection confidence, engine near-term hazard score |
| 6 | Transparency | `data-hsi-dashboard-transparency` | Available sources, unavailable sources with the reason and the weight they would have carried, sources reporting, data completeness, unavailable input list |
| 6b | **Confidence drivers** | `data-hsi-dashboard-confidence-drivers` | The three weighted components (completeness / agreement / recency, each 0-1) and every cap that held the confidence level down |
| 7 | MesoAI preparation | `data-hsi-dashboard-mesoai` | Schema-tagged explanation / threat / forecast payloads, counts, and the JSON preview |
| 8 | Scope + footer | — | HSI scale pills, area input, caveat |

## Data flow

```
lib/hsi/hsi-input-source.ts   loadHsiInputs(site)
        │  5 verified sources, same endpoints and adapters as the HSI rail panel
        ▼
app/page.tsx  →  HsiDashboard
        │
        ├─ alertsForHsiScope(alerts, scope)      scoped official signals
        ├─ calculateHsi(...)                     deterministic score, subscores,
        │   factors, trend, confidence, near-term hazard score
        ├─ lib/hsi/history-store.ts             persist / restore observations
        └─ lib/hsi/forecast.ts                  deterministic 30 / 60-minute projection
             lib/hsi/explain.ts                 explanation + threat + forecast + snapshot
```

The score shown is always `calculateHsi` output. The panel never recomputes or
adjusts it.

## Source availability contract

Each of the five categories is listed honestly:

- **Available** → score shown with its weight.
- **Unavailable** → `Unavailable · N% weight` plus the reason
  ("Unavailable for this area; its N% weight contributes nothing to HSI.").
- `dataIncomplete` / `DATA INCOMPLETE` is the engine's own verdict and is
  never overridden by the dashboard.

A source timeout is surfaced as `PARTIAL DATA — source timeout; showing the
verified inputs that arrived.` rather than hanging or guessing.

## Files

| File | Role |
|---|---|
| `components/hsi/HsiDashboard.tsx` | the dashboard surface |
| `components/hsi/hsi-input-source.ts` | shared verified-input loader (same endpoints/adapters as the rail panel) |
| `lib/hsi/history-store.ts` | observed HSI history: store, restore, window, prune |
| `lib/hsi/forecast.ts` | deterministic near-term projection |
| `lib/hsi/explain.ts` | explanation, threat summary, forecast summary, MesoAI snapshot |
| `scripts/test-phase20-hsi-dashboard.mjs` | contracts for all of the above |
| `app/page.tsx` | entry point, state, mount |

## Explicitly not built

- Machine learning, neural networks, or any black-box classifier.
- EF prediction, tornado prediction, or tornado probability.
- Any new HSI category, weight, band, or calibration change.
- Any synthetic trend curve, interpolated history, or forecast derived from
  anything other than an observed slope.

## Screenshots

`docs/phase20-screenshots/` — see `docs/phase20-visualization.md` style listing
in `docs/phase20-verification.md`.

## Verification

| Command | Result |
|---|---|
| `npm run typecheck` | PASS — clean |
| `npm run test:verify` | PASS — 41 scripts, all PASS (adds `PASS: Phase 20 HSI dashboard, explainability, trend engine, and MesoAI preparation contracts`) |
| `npm run build` | PASS — clean production build |

Live behavior at KLZK (Base Reflectivity product, national scope):
4 of 5 categories reported, HSI 18 "Elevated", 55 % completeness, 22
unavailable inputs disclosed, trend graph drawn from stored observations.