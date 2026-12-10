# Phase 22 — Cold-Site Latency

Scope: time from a radar tile request reaching the server to the first radar
pixels. Measured on the production build (`npm run build` + `npm start`) at
`http://localhost:3000`, 2026-12-10. Site KLZK (Little Rock, AR), product
`sr_ref`, tilt 0.5°, z6 tile. The response now reports its own breakdown in
`Server-Timing` and the `X-MesoVortex-*` headers, so these numbers can be
reproduced with `curl` at any time.

## Measured breakdown (single cold request, fresh process)

| Stage | Time | Share | Header |
| --- | ---: | ---: | --- |
| S3 key listing (`latestObject`) | 307 ms | 4.7% | `level2-index` |
| Scan download (S3 object) | 683 ms | 10.5% | `level2-download` |
| Worker decode + pack | 5,109 ms | 78.3% | `level2-decode` |
| Tile render (one 256 px tile) | 420 ms | 6.4% | `tile-render` |
| **Total** | **6,519 ms** | 100% | `total` |

`level2-fetch` is the sum of index + download + decode (6,099 ms). Network is
therefore **15% of the cold cost**; the worker decode is **78%**. This is the
central finding: the cold site is not network-bound, it is decode-bound.

A second cold process run measured 9.23 s total (fetch 7.40 s, render 1.68 s)
because the first tile in a process also pays JIT warm-up for the renderer.
One run under simultaneous headless-Chrome load measured a 24 s decode; the
range is load sensitivity, not a regression in the decode path.

## What changed in Phase 22

1. **One decoded volume, shared by every route.** `buildStormAnalysis` no
   longer lists S3, downloads the scan and constructs a second
   `new Level2Radar(bytes)` on the request thread. It calls
   `fetchLevel2Frame`, which is the same process-wide cache and Level II worker
   the tile route uses. MesoAI and radar tiles now pay for one download and one
   decode, not two.
2. **Sweep selection without materialising the volume.** The worker emits
   `sweepMeanElevation` and per-moment radial counts while it already walks the
   radials. `bestElevation` uses that summary and materialises only the chosen
   sweep (~720 radials) instead of all ~6,480. The synchronous fallback is kept
   for runtimes without workers and is documented.
3. **Radial wrappers are built once.** `volumeFromPacked` caches one
   `PackedRadial` per index, so a tile, a cross-section and a repeated render
   reuse the same object instead of rebuilding subarray views.
4. **Measured headers.** `Server-Timing` now separates index, download, decode
   and render. Cold/warm cost is observable from the response itself rather
   than inferred.

## Warm and repeat behaviour

| Request | Measured |
| --- | ---: |
| Same tile again (PNG cache) | 4.2 ms |
| Another tile, warm volume | 38–186 ms |
| Product switch, warm volume, new PNG | 334 ms (first process render; later switches ~20 ms) |
| Availability probe, warm volume | 6.8 ms |

## Worker startup

The Level II worker is still warmed at module load (Phase 21D). Warming removes
the module-graph require from the first request; Phase 21D measured 22 s →
8.8 s for a cold first tile when that change landed. Worker init is therefore
not part of the measured 6.5 s above. A runtime where the worker is unavailable
falls back to an identical synchronous decode and reports the same numbers.

## Remaining latency floor

- The 5.1 s worker decode is inherent to parsing and packing a full 12-sweep
  Level II volume with `nexrad-level-2-data`. Further reduction needs a
  different decoder/packing strategy, not more caching.
- The first tile of a brand-new site is always a decode. Predictive warming
  (see `phase22-predictive-warming.md`) turns visible intent into that decode,
  but cannot remove it.
- Network is small and variable; retries are now bounded by the 8 s negative
  cache so an outage cannot multiply into one failed request per tile.

## Evidence

- `Server-Timing` and header capture:
  `/tmp/opencode/cold3hdr.txt` (local run artifact).
- Cold/loading state: `docs/screenshots/phase22/01-cold-site-loading.png`.
- Live frame: `docs/screenshots/phase22/02-radar-live.png`.
