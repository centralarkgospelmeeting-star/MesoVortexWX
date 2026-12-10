# Phase 21B — Level II Cache Report

Part 1. Cache audit of `lib/radar/level2-polar.ts`.

## 1. Why the cache expired after ~45 seconds

`VOLUME_TTL_MS = 45_000`, and `loadVolume` re-fetched whenever
`Date.now() - cached.at >= 45_000`. A decoded Level II volume is the site's most
recent scan (a new one arrives every ~4–10 minutes), so a TTL shorter than the
scan interval buys nothing: the only effect is re-downloading the same volume.
Measured:

```
KSHV cold 5.98 s  →  warm 1.49 s  →  (after 45 s) 5.85 s
KLZK warm 0.03–0.08 s  →  (after 45 s) 5.96 s
```

## 2. Full audit

| Aspect | Before | After | Evidence |
|---|---|---|---|
| TTL | 45 s | **300 s** (`VOLUME_TTL_MS = 300_000`) | the 50 s re-fetch measurement: 5.85 s → **0.009 s** |
| Size | **unbounded** `Map` — one decoded volume per site, forever | **4 entries, LRU** (`VOLUME_CACHE_MAX = 4`) | a decoded volume is tens of MB of JS arrays; an unbounded map is a leak, not a cache |
| Recency | no ordering; TTL only | LRU touch on hit, least-recently-used evicted | `cache.delete` + `cache.set` on a hit |
| Scope | module-local `Map` — two module instances would each hold half the work | **process-wide** via `globalThis.__mesovortex_level2_volume_cache` | Next may evaluate a lib module once per server chunk; the shared key guarantees one download |
| Invalidation | TTL only | TTL + failure eviction (`cache.delete(site.id)` on error) | a failed download must not be remembered as data |
| S3 key listing | re-fetched on **every** cold load (up to 1000 keys over 2 days) | cached 120 s per site (`INDEX_CACHE`, `INDEX_TTL_MS`) | a site's key list changes only when a new scan is published |
| Concurrency | one in-flight promise per site (already correct) | unchanged, plus deduped by the shared map | measured: a second tile for the same site while one is in flight waits on the same promise |

Memory: the bound is 4 volumes (measured a single KLZK volume in the server
process at ~40 MB RSS growth across the first decode). Four sites covers the
operator's actual working set (current + recently used) without unbounded growth.

## 3. What is cached versus re-done

| Data | Cached | Lifetime |
|---|---|---|
| S3 key listing per site | yes | 120 s |
| Raw scan file → decoded volume | yes | 300 s, LRU 4 |
| Derived tile index per (volume, product, tilt) | yes | WeakMap on the volume, LRU 8 (Index Reuse Report) |
| Rendered PNG tile | yes (Next route response + browser HTTP cache) | `max-age=30, stale-while-revalidate=30` |

## 4. Correctness notes

- The cache stores the *promise*, so a concurrent request for the same site
  shares one download and one decode (this was already true and is preserved).
- A TTL miss re-lists S3 first, so a genuinely new scan is picked up within
  120 s rather than being pinned for 5 minutes: the index cache is shorter than
  the volume TTL by design.
- If the newest key is a scan the app has already decoded, the volume is still
  re-downloaded and decoded. Verified acceptable: the URL includes the scan
  timestamp, so a new key means new data.
- No behaviour change for failure paths: `No Level II volume scan for X has
  arrived in the last 20 minutes`, the 50 MB safety cap and the decode guards are
  unchanged.

## 5. Recommended next step: move the decode off the request thread

**Measured root cause of the remaining latency.** In a controlled test on the
production build, while a volume was being fetched and decoded, a request for the
home page took **> 60 s** (timed out); `/api/nexrad/frames` and every other route
were equally blocked. `new Level2Radar(buffer, {logger:false})` is synchronous on
Node's single thread.

Recommendation, phased:

1. **Move decode + render into a `worker_threads` worker.** The route receives
   the scan buffer, posts it to a persistent worker, and the worker replies with
   PNG bytes; the main thread stays responsive during the 5–15 s decode.
2. Keep the exported API byte-identical: `fetchLevel2Frame`, `level2RgbaTile`,
   `momentFor`, `reflectMoment`, `deriveKdp`, `unwrapPhase`,
   `reflectivityPaletteColor`, `fetchLevel2VolumeSummary` — the existing test
   suites assert these, and the worker can import the same compiled module.
3. Serialize volume loads (one decode at a time) so a burst of tile requests for
   a new site does not spawn N decoders.
4. Until then, the warm-on-intent work in the Warm-On-Intent Report is the
   mitigation: the decode happens while the operator is still reading, instead
   of while they are waiting.