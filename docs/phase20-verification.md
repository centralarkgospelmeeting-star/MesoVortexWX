# Phase 20 Verification

## Commands

| Command | Result |
|---|---|
| `npm run typecheck` | PASS — `tsc --noEmit` clean |
| `npm run test:verify` | PASS — **46** scripts, all PASS |
| `npm run build` | PASS — clean production build |
| `node scripts/test-phase20-hsi-dashboard.mjs` | PASS |

Suite added to `test:verify`:
`PASS: Phase 20 HSI dashboard, explainability, trend engine, and MesoAI preparation contracts`

### test:verify (tail)

```
PASS: Reality check and correction sprint contracts
PASS: Rotation detection engine deterministic contracts
PASS: Phase 19 HSI deterministic engine contracts
PASS: Phase 20 HSI dashboard, explainability, trend engine, and MesoAI preparation contracts
PASS: Phase 4 performance responsiveness contracts
```
PASS count in the log: **46**.

### build (tail)

```
+ First Load JS shared by all            87.2 kB
  ├ chunks/117-ffbf7986c4f1b162.js       31.6 kB
  ├ chunks/fd9d1056-1020d24f6d85272a.js  53.6 kB
  └ other shared chunks (total)          1.96 kB

○  (Static)      prerendered as static content
ƒ  (Dynamic)     server-rendered on demand
```

## Regression guard

Phase 20 added new files and one menu entry point. No existing HSI contract was
changed — verified by the suites that pin them:

| Suite | Result | What it guards |
|---|---|---|
| `scripts/test-hsi.mjs` | PASS | bands, weights, calibration fixtures, trend/confidence engines, adapters — unchanged |
| `scripts/test-mesoai-m1.mjs` | PASS | `lib/hazard-severity.ts` substrings and the HSI rail panel's DOM/disclosure/context-menu contract |
| `scripts/test-phase4d.mjs` | PASS | HSI panel mounted, `hsi-radar-backdrop`, `HSI_SCALES` |
| `scripts/test-phase4e.mjs` | PASS | `workspacePanels[overlayMode].hsi` visibility control |
| `scripts/test-ui-professional.mjs` | PASS | professional UI contracts, no sub-10px text, no looping animations |
| `scripts/test-rotation-detection.mjs` | PASS | Phase 18 rotation contracts intact |

`lib/hazard-severity.ts` is byte-unchanged in Phase 20: no import, no new
category, no new band, no new weight, no `Math.random`, no `fetch`.

## Phase 20 test coverage

`scripts/test-phase20-hsi-dashboard.mjs` asserts:

**Pure modules (loaded through `ts.transpileModule` + data URL)**

- `lib/hsi/history-store.ts`, `lib/hsi/forecast.ts`, `lib/hsi/explain.ts` stay
  import-free and free of `Math.random` / `fetch` / ML or EF language.
- Windows are exactly `Last Hour`, `Last Six Hours`, `Last Day`.
- Retention is 24 h, points carry `at` + `score` + `trend`, ordering is
  oldest-first, a point outside retention is dropped.
- A repeated score inside the 60 s dedupe window does not add a point; a new
  score always does; an unusable timestamp is ignored.
- `Last Hour` contains only in-window points and reports the real span;
  `historySpanMinutes` is null below two points.
- `projectHsi` with no current score → `no-current-score`, value null.
- One observation → `insufficient-history`, value null, message names the
  30-minute requirement.
- A valid 120-minute span fits 5 samples, clamps into 0–100, keeps
  `projectedFrom === current`, labels itself `observed-slope`.
- A flat observed slope reproduces the current score and says so.

**Explainability / MesoAI structures**

- Five categories in order with the Phase 20 names (`Population Impact`,
  `Official Signals`), weights summing to 1.
- Positive factors separated from negative; only a genuine signed reduction is
  negative; a verified-absent factor with 0 points is neutral.
- `null` result → score null, `DATA INCOMPLETE`, every source unavailable.
- Threat summary headline format, caveat on every summary.
- Snapshot is schema-tagged `mesovortex.hsi.explain.v1`, carries history,
  cannot omit the caveat, is JSON-serializable.

**Component and wiring**

- `components/hsi/HsiDashboard.tsx` exposes all `data-hsi-dashboard-*`
  surfaces (including the Phase 20 additions `data-hsi-dashboard-reasons` and
  `data-hsi-dashboard-confidence-drivers`) and every required heading, uses
  `calculateHsi`, `buildNearTermForecast`, `storeHsiHistoryPoint`,
  `loadHsiHistory`, `buildHsiDashboardSnapshot`, and `HSI_HISTORY_WINDOWS`.
- **Reasons** are rendered from `result.reasons` verbatim — the engine's own
  output, never re-derived or filtered.
- **Confidence drivers** are rendered from `result.confidenceDetail` — the three
  weighted components plus every cap.
- The dashboard contains no scorer of its own (`calculateHsi` is the only
  call), and does not recompute category scores.
- No `Math.random`, no sub-10px text, no decorative looping animation.
- `components/hsi/hsi-input-source.ts` uses the five verified endpoints and
  adapters and surfaces timeouts.
- `app/page.tsx` mounts `HsiDashboard`, exposes `data-menu-hsi-dashboard`,
  toggles it, closes it, **and still mounts `HsiPanel` with its existing
  `data-menu-hsi-toggle` toggle**.

## Live behavior verified (KLZK, national scope, Base Reflectivity)

| Check | Result |
|---|---|
| Entry point "HSI" opens the dashboard | PASS |
| Responsive 40–60 % viewport width | PASS — `w-[min(46rem,calc(60vw-1rem))]` from `sm` up |
| Top section | `HSI SCORE 18 · /100 · THREAT LEVEL DATA INCOMPLETE · CONFIDENCE MEDIUM 47% · TREND UNKNOWN` |
| Threat breakdown | Environment 9 (30%), Radar 50 (30%), Reports 0 (20%), Official Signals 3 (10%), Population Impact — (10%) |
| Contributing factors | Positive: velocity couplet +18, gate-to-gate shear +14, deep-layer shear +12, rotation strength +12, LCL +5, reflectivity +4. Negative: CIN −8, plus a neutral disclosure row |
| Trend graph | 6 stored observed points drawn as a polyline over the Last Hour window; engine trend and 15/30/60 m deltas shown |
| Forecast panel | Current 18; 30-minute and 60-minute both `Unavailable — insufficient observed history` with `LOW` projection confidence (observed span was 4.1 minutes, below the 30-minute floor) |
| Transparency | 4/5 sources reporting, 55 % completeness, 22 unavailable inputs named, Population Impact listed as unavailable with its 10 % weight |
| **Reasons** (Phase 20 addition) | 4 engine reasons rendered verbatim, e.g. `·+ Deep-layer shear 54 kt`, `·+ 143 other warnings in scope`, `·- CIN 9994 J/kg; strong inhibition` |
| **Confidence drivers** (Phase 20 addition) | Completeness 55 %, Agreement 70 %, Recency 0 % (each 0-1 from the engine's `confidenceDetail`), with caps `↓ 4 of 5 categories available`, `↓ Inputs are stale` |
| MesoAI preparation | Explanation factors 8+ / 1−, threat drivers 3, forecast horizons 2, schema `MESOVORTEX.HSI.EXPLAIN.V1`, JSON payload viewable |
| Persistence | History stored under `mesovortex_hsi_history_v1`, restored on reopen |

The forecast panel's honest `Unavailable` state is the expected result at a
4-minute observed span: the trend engine refuses to project a 30-minute value
from less than 30 minutes of observed history. The dashboard says so instead of
showing a number.

## Negative checks (must stay true)

- No ML, no neural network, no EF prediction, no tornado prediction, no
  black-box claim — enforced by source assertions in every Phase 20 module and
  in the dashboard component.
- No HSI weight, category, band, or calibration fixture changed
  (`test-hsi.mjs` passes unchanged).
- No score is stored while inputs are loading, and `score === null` is never
  stored.
- Storage corruption resolves to "no history", never to a guess.
## Phase 20 additions — verification

Two display requirements were missing from the Phase 20 dashboard when it was
first built: **Reasons** and **Confidence Drivers**. Both were added
display-only.

| Check | Result |
|---|---|
| Reasons come from the engine | `result.reasons.map` rendered verbatim; `data-hsi-dashboard-reasons` observable |
| Reasons are not filtered | no `result.reasons.filter` in the source |
| Confidence drivers come from the engine | `result.confidenceDetail.caps.map` and `.components` rendered |
| All three components shown | Completeness / Agreement / Recency |
| Absent component says so | `DATA UNAVAILABLE` rather than a fabricated 0 |
| Caps explained | every cap listed with a `↓` marker; absence stated explicitly |
| Display-only | the dashboard contains no scorer, no category-score computation; one `calculateHsi` call |
| Engine untouched | `git diff 5c017c7 HEAD -- lib/hazard-severity.ts` is empty for the Phase 20 work (the only change there since Phase 20 is Phase 19) |
| Weights/bands untouched | 30/30/20/10/10 and `label: 'Dangerous'` asserted |

Live: `Reasons` rendered 4 engine reasons; `Confidence drivers` rendered
Completeness 55 %, Agreement 70 %, Recency 0 % with two caps.

Screenshots for the two additions: `phase20-08-reasons.png`,
`phase20-09-confidence-drivers.png`.
