# Phase 21B — Level II Index Reuse Report

Part 4. Can the index structures be reused across product, tilt and palette
changes?

**Answer: yes — and this was the dominant CPU cost of a product switch.**

## 1. What was rebuilt per tile

`level2RgbaTile` is called once per raster tile (~48 per full viewport at zoom 9).
Each call re-derived:

| Work | Per | Cost |
|---|---|---|
| `bestElevation` — loop every elevation, map every radial, average the angles, count moment-bearing radials | tile | 9 sweeps × ~720 radials |
| Filter + azimuth sort of the chosen sweep | tile | 720 radials |
| `Float32Array.from(moment.moment_data)` per visited radial | tile | 720 × ~1000 gates |
| `deriveKdp` (linear regression over a 7-gate window) per visited radial | tile | 720 × 1000 × 7 ops |
| `radialNyquist` fallback scan per visited radial | tile | 720 × 1000 |
| `momentFor(radial, product)` per **pixel** | pixel | 65,536 lookups per tile |

All of it depends only on (decoded volume, product, tilt) — never on the tile.

## 2. What is cached now

`TILE_INDEXES: WeakMap<Level2Volume, Map<string, TileIndex>>` keyed by
`${product}|${tilt}`, LRU of 8, holding:

- `radials` — the azimuth-sorted sweep for that tilt,
- `firstGateKm` / `gateSizeKm`,
- `samples: Map<Radial, Float32Array>` — typed gate values, KDP gradients included,
- `moments: Map<Radial, Moment>` — so a pixel never re-resolves the moment,
- `nyquist: Map<Radial, number>` — the velocity fallback.

## 3. Palette and clutter changes

Neither is in the key, and neither needs to be: the palette is resolved per pixel
from the already-decoded value, and the clutter filter is a comparison against
the same value. Changing the palette therefore costs no index rebuild — it is a
paint change on tiles that are already in the browser cache.

## 4. Measured

```
product switch → 48 new tiles rendered (production build, headless):
  BEFORE  2.9 s
  AFTER   0.081 s
  (second switch 0.39 s, third 0.55 s — both bounded by tile rendering, not decoding)
```

Index reuse is also what makes the *tilt* switch cheap: switching from 0.5° to
1.3° reuses the decoded volume and only rebuilds the index for the new elevation
(one `bestElevation` pass instead of 48).

## 5. Memory

Each index entry holds one typed array per radial in the sweep: 720 radials ×
~1000 gates × 4 B ≈ 2.9 MB, so 8 entries is ~23 MB worst case — bounded by the
LRU, and reclaimed automatically with the volume because the outer map is a
`WeakMap` on the decoded volume object.

## 6. Reuse boundaries

| Change | Rebuild | Why |
|---|---|---|
| product | index for the new (product, tilt) | the moment differs |
| tilt | index for the new (product, tilt) | the sweep differs |
| palette | nothing | value → colour happens per pixel |
| clutter floor | nothing | a comparison per pixel |
| site | new volume, new indexes | the WeakMap follows the volume object |
| scan (new volume, same TTL window) | new volume, new indexes | correct: new data |