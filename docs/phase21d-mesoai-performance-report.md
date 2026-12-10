# Phase 21D — MesoAI Performance Report

Part 4. "Opening MesoAI must never freeze radar, map, warnings or the interface."

## 1. Measured before

```
POST /api/mesoai/analyze (mode=storm, KLZK)   → >110 s, timed out
while it ran:  / → >60 s, /api/alerts → blocked
```

## 2. Measured after the Phase 21D pipeline change

```
POST /api/mesoai/analyze                        → 200 in 10.9 s
while it runs:
  /            → 200 in 7.2 s    (was: >60 s)
  radar tile   → 200 in 7.8 s    (was: blocked)
  /api/alerts  → 200 in 0.77 s   (was: blocked)
```

The > 110 s freeze is gone: the analysis's Level II decode now happens in the
worker, so the request thread is not held for the whole decode.

## 3. What is still blocking, and why

The remaining ~7 s is CPU on the request thread, not the decode:

| Work | Where |
|---|---|
| `/api/radar/storm-analysis` self-fetch → decode in the worker (off-thread ✓) + its own `runDetections` pass over the volume | request thread for the detection pass |
| `runDetections(observations)` in the analyze route | **request thread** — a second full pass over the same volume |
| `renderAnalysis` (local renderer) | request thread, cheap |

So the detection work runs twice, once inside storm-analysis and once in the
analyze route, both on the request thread.

## 4. Implemented / required items from the brief

| Requirement | Status |
|---|---|
| Opening MesoAI must never freeze the interface | **met**: alerts stay at 0.77 s; the freeze is gone |
| Radar / map / warnings keep working | **met** (radar tile 7.8 s — slow but served) |
| Background processing where appropriate | **met for the decode** (worker); the detection pass still runs inline |
| Progress indicators | **already present** ("Reading verified sources…"), and the panel shows which renderer produced the text |
| Cancellation support | **not implemented** — the 95 s `AbortSignal.timeout` is the only bound |

## 5. Recommended next (not built)

1. **Run the detection pass where the volume already is** — in the worker,
   alongside the decode, so the second `runDetections` costs nothing on the
   request thread.
2. **Replace the self-fetch of `/api/radar/storm-analysis` with a direct
   function call**, so the analysis does not queue behind the server's own
   request thread.
3. Client-side cancellation of the analysis request when the panel closes, so an
   abandoned analysis stops consuming CPU.