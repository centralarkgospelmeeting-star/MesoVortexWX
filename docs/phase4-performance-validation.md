# Phase 4 Performance: Workstation Responsiveness

## Honesty note

This is a **code-level performance audit**, not a production profiler capture.
No Vercel Fluid/Active CPU telemetry or browser Performance trace was available
in this environment. The report therefore does **not** claim measured millisecond
or percentage savings. It documents provable recurring work, what was removed or
bounded, and how to confirm the effect with a real profile.

No new features were added. Every change is an optimization or a pause condition.

## Mission

Make the workstation feel fast, smooth, and professional by removing avoidable
main-thread and network work. The audit covered all ten requested areas.

## Investigation results

| # | Area | Finding | Action |
|---|---|---|---|
| 1 | FastScan polling | 10 s interval ran even in background tabs. | Skips when the page is hidden. |
| 2 | Multi-pane polling duplication | Quad/Expert panes each fetched the same hurricane, GLM, and spotter feeds and parsed the same JSON independently. | Shared TTL fetch de-duplicates in-flight requests and parses once. |
| 3 | Hidden-tab polling | Radar frames, alerts, observations, MPD/mPING, JTWC, hurricanes, GLM, spotters, and lightning pruning all continued while hidden. | Shared `isPageVisible()` guard; alerts also refresh immediately on return. |
| 4 | Radar marker density | Declustering ran over every station on every map `move` frame, in every pane. | Decluster result cached by station-array identity + zoom; panning reuses it. |
| 5 | Observation rendering | Every `moveend` re-fetched up to six bbox-scoped networks and rebuilt all stations. | Refetch only on a zoom-scaled coverage change, layer/source change, or the 180 s poll. |
| 6 | Alert polling | 30 s interval could stack a slow cold request behind the next tick and polled hidden tabs. | In-flight guard, visibility guard, refresh on tab return. |
| 7 | MapLibre redraws | Station repaint already camera-only (previous phase); emergency dash kept running hidden. | Dash pauses when hidden; repaint remains rAF-coalesced and now cheaper. |
| 8 | Station model rendering | Re-projection itself is unavoidable, but the decluster input was recomputed each frame. | Cached clustering removes the repeated sort/group pass. |
| 9 | React render storms | The map's `mousemove` updated page state on every pointer event, re-rendering the whole workstation. | Coordinate readout throttled to 100 ms. Redundant quad `moveend` updates ignored. |
| 10 | Settings panel responsiveness | Every color-picker input serialized the full settings object (possibly with data-URL audio) to `localStorage` synchronously. | Persistence debounced to 300 ms with an unmount flush. |

## 1. CPU timeline (release-based, qualitative)

| Phase | Dominant client work | CPU posture |
|---|---|---|
| Baseline radar viewer | Tiles + alerts | Low |
| Surface observations (4C) | Canvas station models + declustering | Moderate during pan |
| Forecaster tools (4E) | On-demand canvases | Low while closed |
| Global satellite/tropical (4F) | More layers + pane options | Moderate |
| Soundings (4G) | On-demand canvases | Low while closed |
| Alerts overhaul | Speech/siren + emergency dash | Transient |
| Performance phase | Removed per-frame recluster, per-pointer page renders, hidden-tab polls, duplicate global fetches, synchronous settings writes | Lower sustained cost |

This timeline is derived from the code and commit history, not from CPU metrics.

## 2. Largest CPU consumers (ranked, qualitative)

1. **Full-page React re-render on map `mousemove`** — the page component owns the
   coordinate readout. This was the highest-frequency avoidable render.
2. **Per-frame declustering in every pane** — O(n) grouping + sort on each
   `move` event, multiplied by panes.
3. **Surface refetch burst on every `moveend`** — up to six requests, JSON parse,
   normalization, and station repaint per gesture.
4. **Duplicate global feed polling in multi-pane mode** — 4× network + 4× parse.
5. **Hidden-tab polling** — all of the above continued with no visible benefit.
6. **Synchronous settings serialization** — main-thread `localStorage` write per
   color input, potentially large with embedded audio.
7. **Bounded/transient work** — FastScan reveal, emergency dash, speech, tile
   decode. These are short or user-initiated and were left intact.

## 3. CPU by feature

| Feature | Profile after this phase |
|---|---|
| Radar tiles | WebGL, source `setTiles`; no React state per frame |
| Satellite/composite | On-demand tiles; no dedicated poll loop |
| Station models | Cached decluster + camera-only rAF repaint |
| Observations | Bbox fetch gated by coverage/poll/config change |
| Alerts | 30 s poll, hidden-safe, non-stacking, memoized filtering |
| FastScan | 10 s poll only while visible; transient reveal |
| Multi-pane | Separate WebGL canvases; shared feed requests/parses |
| Timeline playback | `setTimeout` step; pauses stepping while hidden |
| Soundings/tools | On-demand canvas work only when open |
| Settings | Debounced persistence; local UI state unchanged |

## 4. Estimated savings (qualitative, no invented numbers)

- **Pointer sweeps:** page renders drop from one per `mousemove` (tens per second)
  to at most 10 per second.
- **Panning with stations:** declustering drops from once per animation frame per
  pane to once per zoom level per station snapshot.
- **Panning with observations:** network requests drop from up to six per
  `moveend` to at most six per meaningful coverage change or 180 s.
- **Quad view:** hurricane/GLM/spotter network requests and JSON parses drop from
  four to one per refresh window.
- **Background tabs:** all recurring polls and alert audio stop.
- **Settings:** `localStorage` writes drop from one per input event to one per
  300 ms.

## 5. Quick-win fixes (implemented)

1. Shared `lib/perf/visibility.ts`; every poller skips hidden tabs.
2. Shared `lib/perf/shared-fetch.ts` for global feeds (in-flight de-dupe + TTL).
3. Surface observation fetch gate (coverage bucket + config change + poll due).
4. Decluster cache keyed by station array + zoom.
5. Cursor readout throttled to 100 ms.
6. Alert feed in-flight guard + immediate refresh on tab return.
7. Settings persistence debounced, flushed on unmount.
8. Redundant camera updates from synchronized panes ignored.
9. Lightning prune returns the previous array when nothing expired.
10. Emergency dash and playback pause while hidden.

## 6. Long-term fixes

- Capture real client `longtask`/INP and server CPU metrics per release, then
  correlate with the Nov 25 spike instead of inferring.
- Move station projection/declustering into a worker for very large networks.
- Render each pane on demand and suspend background pane timers in quad view.
- Persist a shared server-side `/api/alerts` zone cache across cold starts.
- Replace the remaining per-pane layer rebuilds with one shared GeoJSON payload
  passed to each pane (removes duplicate `setData` work, not just duplicate fetch).

## 7. User-facing performance impact

Expected, not measured here: fewer dropped frames while panning with station
models, faster menu/panel response while the pointer moves over the map, fewer
request bursts while zooming, and no background CPU drain. The workstation should
feel calmer because recurring work is bounded rather than because anything was
visually added.

Verify with:

```bash
npm run typecheck
npm run test:verify   # includes scripts/test-performance-phase4.mjs
npm run build
```

Then record a Chrome Performance trace while panning with observations on and
compare main-thread long tasks and network request counts before/after.

## Files touched

- `lib/perf/visibility.ts` (new)
- `lib/perf/shared-fetch.ts` (new)
- `app/page.tsx`
- `components/RadarMap.tsx`
- `components/SpotterNetworkPanel.tsx`
- `lib/alerts/use-fast-alerts.ts`
- `lib/useLightning.ts`
- `scripts/test-performance-phase4.mjs` (new)
- `scripts/test-alerts-overhaul.mjs` (assertion updated for the guarded dash)
- `package.json` (verification suite wiring)
