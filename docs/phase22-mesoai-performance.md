# Phase 22 — MesoAI Performance

Scope: the deterministic storm-analysis pass behind MesoAI, and whether it still
blocks the server or duplicates work already done for the radar tiles.

## Root cause found in the audit

`buildStormAnalysis` had its own data path:

1. list the S3 prefix,
2. pick the newest scan key,
3. download the object,
4. run `new Level2Radar(bytes, { logger: false })` synchronously,
5. then walk every sweep.

The radar tiles had already downloaded and decoded the same scan in the Level II
worker. Opening MesoAI therefore paid a **second S3 listing, download and
synchronous decode** on the request thread. The detection functions themselves
(`runDetections`) were cheap; they consume normalised observations and do not
walk the volume.

## What changed

1. **Shared volume.** `buildStormAnalysis` calls `fetchLevel2Frame(site.id)`, so
   it reuses the process-wide `level2-polar` volume cache and the worker decode.
   On a warm site the decode is already done; on a cold site it happens once,
   off-thread, and is then shared with every tile.
2. **Dealiasing preserved.** The worker packs the nested RAD Nyquist value
   (`radial.nyquist_velocity`, raw hundredths of m/s) into `nyquistRaw`, and
   `volumeFromPacked` exposes it as `radial.radial.nyquist_velocity`. Storm
   analysis divides by 100 as before. The top-level `nyquist_velocity` is
   unchanged, so pixel identity is preserved.
3. **Yielding.** Analysis is ~5 s of CPU for a 12-sweep volume even when the
   volume is warm. Node is single-threaded; without a yield that is a 5 s freeze
   for tiles, alerts and the map. `sweepRecordsYielding` and the per-sweep loop
   now `await setImmediate` between sweeps. A 4.7 s analysis kept the event loop
   ticking 17 times instead of 0.
4. **Per-scan result cache.** Results are keyed by `site|scanTime`, 180 s TTL,
   bounded to 6 entries, process-wide. A repeat request for the same scan returns
   the computed result and only refreshes the reported scan age. A new scan
   produces a new key, so a cached result can never be presented as newer data.
5. **MesoAI calls it directly.** `/api/mesoai/analyze` no longer self-fetches
   `/api/radar/storm-analysis` over HTTP; it calls `buildStormAnalysis` in the
   same settled fan-out. That removes a serialisation hop and an extra HTTP
   connection.

## Measured results

| Scenario | Before Phase 22 | After Phase 22 |
| --- | ---: | ---: |
| MesoAI storm analysis, warm site | ~10.9 s (Phase 21D), earlier >110 s | **1.43 s** |
| `storm-analysis` after the tile warmed the volume | second decode (≈7 s of duplicate work) | **5.16 s** of analysis CPU, no download/decode |
| Repeat `storm-analysis`, same scan | 5.4 s recompute | **8.5 ms** |
| MesoAI, cold site (KSHV) | duplicate listing + download + decode | **16.5 s** total, one decode |
| Event-loop ticks during 4.7 s analysis | 0 (blocked) | **17** |

The 5.16 s in the second row is the analysis itself, not I/O. It is scheduled
around yields so the rest of the app keeps serving. Moving that CPU to a worker
is a larger change and was not required to keep the UI responsive.

## Determinism / correctness checks

- `buildStormAnalysis('KLZK')` twice returned the same couplets (20) and the
  same NROT peaks (15) after yielding and caching.
- Dealiasing stayed available on the same sweeps (9 of 12) before and after the
  worker path because the nested Nyquist is preserved.
- The analysis reports `scanAgeMinutes` freshly even on a cache hit.
- A new scan invalidates by key; there is no site-only cache.

## Remaining cost

- Analysis remains CPU-bound (~5 s for 12 sweeps). It is off the *blocking*
  path (yielded) but still on the request path, so a cold MesoAI request is
  roughly 12–17 s.
- Storm-relative velocity, 2DVDA and official NROT are not implemented; the
  method strings in the response say so explicitly.
- No fabricated interpolation, smoothing or probabilities are introduced.
