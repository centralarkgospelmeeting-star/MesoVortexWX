# Phase 21D — Cache TTL Report

Part 2. Audit of every TTL, invalidation path and reuse boundary.

## 1. Cache inventory after Phase 21D

| Cache | Scope | TTL | Bound | Keyed by |
|---|---|---|---|---|
| `VOLUME_CACHE` (decoded volume, wrapped) | process (`globalThis`) | **300 s** | **4 sites, LRU** | site id |
| `INDEX_CACHE` (S3 key listing) | per process | **120 s** | unbounded by site count (tiny strings) | site id |
| `TILE_INDEXES` (derived render index) | WeakMap on the volume object | volume lifetime | 8 per (product, tilt) | product + tilt |
| `MIN_CC_SWEEPS` (min-CC sweeps) | WeakMap on the volume object | volume lifetime | 1 | — |
| `TILE_CACHE` (rendered PNG) | per process | **120 s** | **512 tiles, LRU** | site, product, tilt, palette, clutter, z/x/y, **scan time** |
| `IEM_LATEST_CACHE` / `IEM_LIST_CACHE` (IEM scan index) | per process | **90 s** | unbounded, small | radar + product |
| Volume worker | one worker, serialised queue | process lifetime | 1 | — |

## 2. Answers to the audit questions

**What forces a new download?** Only three things:
1. the volume TTL (300 s) expiring — i.e. the scan is minutes old;
2. the LRU evicting the site (more than 4 distinct sites in use);
3. a decode or network failure (failures are never cached).

**What forces a new decode?** The same three, plus a *new S3 key* for that site
inside the 120 s index window — a new key means a new scan, which must be
decoded. Measured: after 50 s of quiet, a repeat tile is 0.009 s (cache hit);
KDDC's first tile on a fresh process is 9.95 s (cache miss → decode).

**Can volume metadata survive longer?** Yes, and it does — the S3 key listing is
cached 120 s, which is *shorter* than the volume TTL by design so a newly
published scan is picked up within two minutes rather than being pinned for five.

**Can indexes survive longer?** They survive exactly as long as their volume,
because they are held in a `WeakMap` keyed by the decoded volume object: when the
volume is evicted or expires, its indexes are collected with it. No index can
outlive the data it was derived from — which is the honesty requirement.

## 3. Honesty rules preserved

| Rule | Mechanism |
|---|---|
| Never serve a stale scan as current | the rendered-PNG cache key includes `frame.time` (the scan time derived from the S3 key), so the moment a new scan is decoded, every tile key changes and all tiles re-render |
| Never serve a cached failure as data | failures delete their cache entry (volume, index, IEM list/latest) |
| Never cache an unavailable feed as "no echoes" | an unavailable GLM/upstream is reported as `DATA UNAVAILABLE` and no tile is produced |
| A removed site can't be resurrected | eviction is by LRU on real use, and a re-request re-fetches |

## 4. What this removed from the operator's path

```
repeat request after 45 s of quiet:   5.85 s  →  0.009 s
repeat tile after the first render:   30–80 ms → 0.004–0.03 s (PNG cache)
palette change, cached volume:        re-render of ~48 tiles → first tile 0.02 s, rest 0.004 s
```

## 5. Remaining cold-start cost

A genuinely cold site still pays: S3 listing (0.4 s) + download (0.5 s) +
worker decode (4.9–8.1 s, site-dependent). The decode is the floor; it now
happens off the request thread, so the cost is *waiting*, not *freezing*.