# Phase 21B — Radar Switch Report

Part 2. From ~8.3 s to the first new-site tile.

## 1. What a site switch actually does

Traced end-to-end (production build, CDP + network logging):

| Step | Cost measured |
|---|---|
| Click a radar site (search / tower pill / alert) | 0.4 ms (React state only) |
| Site readout updates | immediate |
| Master timeline: `/api/nexrad/frames?site=…&product=…&tilt=…` (page) | 0.7–4.6 s (IEM scan resolution when the product has a verified index; fast for Level II) |
| Map `updateRadar` → sets the raster source tiles | immediate once the frames reply lands |
| First `/api/radar/level2-tile?site=<new>…` | **the whole 5–8 s**: S3 index (up to 1000 keys, 2 days) → scan download (10–40 MB) → synchronous decode |
| Remaining tiles | 30–80 ms each, once the volume is cached |
| Tilt probe `/api/radar/tilt-availability?site=…&product=…` | 0.5–3 s (probes the real tile for each supported tilt) |

## 2. Findings and what changed

| # | Finding | Before | After |
|---|---|---|---|
| 1 | The 45 s volume TTL re-paid the full download 8 s after every pause | 5.85 s | **0.009 s** (`VOLUME_TTL_MS = 300_000`) |
| 2 | The S3 index listing was re-fetched on every cold load | part of the 5–8 s | cached 120 s per site |
| 3 | The volume cache could grow one entry per site forever | unbounded | LRU 4 |
| 4 | The cache was module-local: two routes could hold two copies of the same volume | possible double download | one process-wide map on `globalThis` |
| 5 | Every frames request re-hit the IEM scan index (`cache: 'no-store'`, no memo) | 11.34 s cold / 0.27 s warm, every time | 90 s TTL cache; failures still retry (a `null` scan is never cached) |
| 6 | The site change was silent for the 8 s between the camera moving and the data arriving | stale radar looked like the new site's data | `LOADING <site> RADAR` chip (Phase 21A) + the fetch starts at click time |

## 3. Measured before/after

```
search-driven site change, cold volume, fresh server process:
  BEFORE  26.8 s to the first 8 tiles of the new site
  AFTER   11.9 s to the first 8 tiles
  (the remaining cost is one decode: 5.3–7.9 s, plus the frames round-trip)
```

## 4. Remaining, ranked

1. **The synchronous decode blocks the whole process** (see the Level II Cache
   Report §5): measured > 60 s for `/` while one volume decoded. This is why the
   switch can still feel stuck, and why cold load did not improve.
2. **Warm-on-intent is wired for search, warnings and the warning banner, but not
   for tower pills and not for the Radar Workspace's own site field.** Both are
   one-line additions once the pill renders a hoverable site id.
3. The tilt probe (0.5–3 s) still runs after the site is already displayed; it
   could be warm-started with the same hover.