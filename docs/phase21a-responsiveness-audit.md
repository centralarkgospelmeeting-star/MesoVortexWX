# Phase 21A — Responsiveness Audit

Part 4. "Not broken, still feels delayed." Measured on the production build
(`npm run build` + `npm run start`) at `http://localhost:3000/`, headless Chrome
158 at 1600×1000, software GL. Timings are from the browser (performance
entries and `performance.now()`), not from the server log.

## 1. Five workflows, measured

| Workflow | Result |
|---|---|
| **Cold load** | doc-ready **1504 ms** · radar layer mounted 1347 ms · **first radar tile 4470 ms** · network settle **8020 ms** |
| **Layer switch** | **36–59 ms** per toggle (county boundaries on/off). State-only; no refetch. |
| **Product switch** | click **0.2 ms** · readout flips in **31 ms** · 48 tiles re-requested and complete by **2.9 s** |
| **Radar switch** | click **0.4 ms** · readout < 1 s · camera settles **~1.8 s** · **first new-site tile 8.3 s** (only 7 of ~48 tiles by 9 s) |
| **Warning jump** | click **2.9 ms** · detail panel open by 240 ms · camera landed by 0.9 s · radar site now follows automatically (this phase) |

## 2. Top 5 latency sources

### 1. Cold Level II volume fetch per site — 6.6–7.9 s

`/api/radar/level2-tile` first call for a site this server process has not seen:

```
KFWS cold  6.61 s      KTLX cold  7.88 s      KSHV cold  5.98 s
same tile, warm        0.03–0.08 s
```

The route lists the S3 Level II index (up to 1000 keys, today + yesterday), then
downloads the scan and decodes it with `nexrad-level-2-data`
(`lib/radar/level2-polar.ts`). This single cost dominates the radar-switch and
warning-jump timelines above.

### 2. The volume cache TTL is 45 s — the cost returns constantly

```
KSHV cold 5.98 s → warm 1.49 s → (after 45 s) 5.85 s
KLZK warm 0.03–0.08 s → (after 45 s) 5.96 s
```

`VOLUME_TTL_MS = 45_000`, so any tile requested after 45 s of quiet re-pays the
full fetch. A forecaster panning after thinking for a minute hits a ~6 s stall on
the first tile.

### 3. Cold load waterfall — 8.0 s of network before the app is settled

48+ radar tiles plus alert, spotter, MCD, mPING, METAR, station-model, model and
outlook fetches all in flight on mount; the first radar tile lands at 4.5 s and
the network is quiet at 8.0 s.

### 4. Radar switch is honest but slow: state moves instantly, data does not

The site readout and the camera change in < 1 s while the raster still shows the
previous site's tiles — measured 8.3 s until the first new-site tile. Before this
phase that looked like stale data; the new `LOADING <site> RADAR` chip and the
click-time warm-up close part of the gap.

### 5. 48 tiles per full radar view

A full viewport at zoom 9 requests ~48 raster tiles. Warm they cost 30–80 ms each
(~2.9 s end-to-end for a warm product switch), but they are the reason a *warm*
product switch still takes ~3 s rather than 300 ms.

## 3. What is already fast

Layer toggles 36–59 ms; product readout 31 ms; the alert click handler itself
0.2–2.9 ms; the frames API 2–4 ms; cached tiles 30–80 ms. `lib/perf/visibility.ts`
and `lib/perf/shared-fetch.ts` keep one request per feed rather than one per pane.

## 4. Recommendations, ranked by measured payoff

| Fix | Expected effect | Cost / risk |
|---|---|---|
| Raise `VOLUME_TTL_MS` from 45 s to ~150 s (a Level II scan is minutes old anyway) | removes the 6 s re-fetch stall for routine panning | staler data by ≤ 2 min; the scan-time chip already reports age |
| Warm the volume on pointer/focus, not on tile request (alert hover, site hover, tab focus) | hides the 6.6–7.9 s cold cost behind the operator's own ~1 s of intent | a few extra S3 requests; needs a debounce |
| Serve the index list once per site (cache the S3 `list-type=2` response) | part of the 6 s is the 1000-key listing, repeated on every cold fetch | one small cache |
| Prefetch a 3×3 tile grid instead of 1 tile on alert focus | first paint of the new radar ~3× sooner | bandwidth on click |
| Defer non-radar panel fetches until their panel is opened | shortens the 8 s cold-load waterfall | touches several hooks |

## 5. Verification

All numbers above come from `performance.getEntriesByType('resource')` and
`performance.now()` in the running app, or from `curl -w "%{time_total}"` against
the same server. Headless software-GL is slower than a GPU for compositing, so
tile-arrival times are an upper bound on a real workstation; the API timings
(6.6–7.9 s cold, 30–80 ms warm) are renderer-independent.