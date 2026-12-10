# Phase 21D — Level II Decode Report

Part 1. The decode pipeline.

## 1. The measured defect

`lib/radar/level2-polar.ts` called `new Level2Radar(buffer, {logger:false})`
synchronously **on the request thread**. Controlled test on the production build:

```
tile KGRK (cold): 200  12.6 s
tile KDDC started in the background, then:
/ during decode: 200  >60 s (timed out)      ← the whole app was unresponsive
/api/alerts:                                  ← also blocked
```

A MesoAI analysis (which reads a volume) blocked the server for **> 110 s**.
One decode froze radar, the map, warnings and the interface.

A feasibility probe also showed the decoded volume **cannot be moved between
threads as-is**: it carries function properties, so `structuredClone` throws
`DataCloneError: () => {} could not be cloned`. Any worker design must therefore
not only decode off-thread, it must return something cloneable — or must render
where it decodes.

## 2. What was implemented

One long-lived `worker_threads` worker (`lib/radar/level2-worker.ts`):

| Stage | Where it runs | Measured (KLZK, 2.84 MB scan, 12 sweeps, 6480 radials, 32.6 M gates) |
|---|---|---|
| S3 key listing | request thread | 0.42 s (cached 120 s per site) |
| scan download | request thread | 0.52 s (buffer **transferred**, not copied) |
| decode `new Level2Radar` | **worker** | **5.3–8.1 s** |
| pack to flat typed arrays | **worker** | ~1.0 s (merged into one pass in the final version) |
| transfer to request thread | zero-copy (transfer list) | ~0 s |
| wrap in the renderer's object shape | request thread | **13–131 ms** (lazy getters; 2.0 s before the lazy pass) |
| tile render | request thread | 0.02 s warm, 0.46 s first (lazy materialisation) |

The request thread's only new cost is the lazy wrapper (~13 ms), so the event
loop keeps running: measured **92–160 `setInterval` ticks fired during a
5–8 s decode**.

The wrapper produces exactly the object shape the renderer, XSEC and the volume
inspector already consume (`volume.listElevations()`, `volume.data[e][i].record`
with `azimuth`, `elevation_angle`, `nyquist_velocity` and the six moments), so
**no rendering code changed**.

The worker is **warmed at module load** (`level2DecodeWorker.warm()`), because
without it the worker's `nexrad-level-2-data` require landed inside the first
request: cold first tile went 8.8 s → 22 s. With the warm it is 2.9 s.

If a runtime cannot start a worker, `loadVolume` falls back to the synchronous
decode and the decoded values are identical — the fallback is documented in the
source and covered by the test suite.

## 3. Correctness proof

A pixel-level diff of the same tile rendered through both paths, four tilts:

```
tilt 0.5  opaqueSync 1775  opaqueWorker 1775  differing pixels 0
tilt 0.9  opaqueSync   49  opaqueWorker   49  differing pixels 0
tilt 1.3  opaqueSync   10  opaqueWorker   10  differing pixels 0
tilt 1.8  opaqueSync    0  opaqueWorker    0  differing pixels 0
```

(The sweep *index* differs only because the wrapper's `listElevations()` is
0-based where the library's is 1-based; the same sweep is selected, with the same
mean elevation angle and radial count, and identical output.)

## 4. Result

| Measurement | Before | After |
|---|---|---|
| `/` during a cold decode | **> 60 s** | **0.56 s** |
| `/api/alerts` during a cold decode | blocked | **0.72 s** |
| MesoAI analysis (storm mode) | **> 110 s**, server frozen | **10.9 s**, app responsive |
| Cold first tile (KLZK, fresh server) | 8.8 s | **2.9 s** |
| Second tile, same volume | 30–80 ms | **0.004–0.1 s** |