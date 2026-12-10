# Phase 21B — Verification

## 1. Commands

| Command | Result |
|---|---|
| `npm run typecheck` (`npx tsc --noEmit`) | **clean**, 0 errors |
| `npm run test:verify` | **pass**, 49 suites (48 previous + `test-phase21b-performance.mjs`) |
| `npm run build` | **pass** (`BUILD=0`) |
| Production server | `HTTP 200` on `http://localhost:3000/` |

New suite: `scripts/test-phase21b-performance.mjs` — 10 checks covering the
process-wide bounded volume cache, the minutes-scale TTL, the separate S3 index
cache, the derived tile index (and that no per-tile re-derivation remains), the
IEM scan cache's failure semantics, the warm-on-intent range guard, and the
arrival-driven FastScan reveal.

## 2. Before / after measurements

Production build (`npm run build` + `npm run start`), headless Chrome 158 at
1600×1000, browser `performance` timing. "Before" is the Phase 21A baseline
measured on the previous commit with the same harness and the same sites.

| Metric | Before | After | Change |
|---|---|---|---|
| Volume re-fetch after the old 45 s TTL (KSHV) | **5.85 s** | **0.009 s** | **−99.8%** |
| Volume re-fetch after 50 s of quiet (KICT) | 5.96 s (measured 21A) | **0.009 s** | **−99.8%** |
| Product switch → 48 new tiles rendered | **2.9 s** (21A) | **0.081 s** | **−97%** |
| Second/third product switch | ~1.5–2 s | 0.39 s / 0.55 s | −65% |
| IEM scan index, first call of a process (KGRK `ref`) | 11.34 s | 11.34 s (module load, unchanged) — subsequent calls now cached at 0.27 s | — |
| Site change (search-driven, new site, cold volume) | 26.8 s | 11.9 s | −56% |
| Cold load, first radar tile | 8.8 s | 9.8 s | unchanged (see §3) |
| Loaded cache size | unbounded (one volume per site, forever) | 4 sites, LRU | bounded |

The IEM cache is measured indirectly: the frames route's *upstream* call was
11.34 s on the first request of a process and 0.27 s afterwards, and the 90 s TTL
now makes the second request a cache hit instead of another round-trip.

## 3. The remaining bottleneck (not fixed, measured, planned)

**A Level II volume decode blocks the entire server process.** Controlled test,
fresh server, warm module:

```
tile KGRK (cold):      200  12.61 s
start tile KDDC in the background, then:
/ during decode:       <60 s (timed out — the whole app was unresponsive)
```

`lib/radar/level2-polar.ts` calls `new Level2Radar(buffer, {logger:false})`
synchronously on the request thread. The decode of one 10–40 MB scan is seconds
of single-threaded CPU, during which no other request — the page itself, alerts,
any other API — can be served. This is the root cause of the "not broken, still
feels delayed" feedback from Phase 21A, and it is why cold load and a genuinely
cold site switch are still seconds regardless of caching.

The migration plan (with the API preserved) is in
`docs/phase21b-level2-cache-report.md` §5.

## 4. Screenshots

`docs/phase21b-screenshots/`

| File | Contents |
|---|---|
| `phase21b-01-before-cold-load.png` | the app during the responsiveness measurements (Phase 21A capture, same harness) |
| `phase21b-02-loading-chip-site-switch.png` | `LOADING AEC RADAR` while a site's volume is being fetched — the honest state that replaces showing the previous site's radar |
| `phase21b-03-tiles-arrived.png` | the same view after the tiles arrive: `RADAR SITE PAEC`, warnings drawn, details open |

## 5. Not verified here

- The worker-thread migration (planned, not implemented) — the API surface
  `fetchLevel2Frame`, `level2RgbaTile`, `momentFor`, `deriveKdp`, `reflectMoment`,
  `unwrapPhase`, `reflecticityPaletteColor`, `fetchLevel2VolumeSummary` and the
  existing source-level test contracts must all keep working, so it needs its own
  phase with its own tests.
- FastScan's arrival completion is asserted at source level; no new scan arrived
  during the measurement window, so the live path is not exercised.
- Headless software-GL is slower than a GPU, so tile-arrival times are upper
  bounds on a real workstation; the API timings are renderer-independent.