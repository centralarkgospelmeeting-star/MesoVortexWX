# Phase 21D — Radar Responsiveness Report

Part 3. From ~8 s to usable radar after a site switch — including a defect that
made the switch show *no* radar at all.

## 1. A real defect found and fixed

Measured on the previous build: after switching sites, the map **kept drawing the
previous site's radar and requested no tiles for the new site**.

```
site readout: KFWS          (state updated instantly)
map tile source: site=KFWS  (template updated)
level2-tile requests for KFWS: 0
tiles on screen: still the previous site's
```

Cause: `updateRadar` preferred the cheap path (`existingSource.setTiles([tileUrl])`),
but `setTiles` updates the template without invalidating the tiles MapLibre has
already loaded for that source — so the old radar stayed on screen and the new
site never loaded.

Fix: a changed tile template forces a source rebuild
(`const templateChanged = existingTiles !== null && existingTiles !== tileUrl` →
included in `needsRebuild`). Verified live:

```
after the fix:  tilesInPage = { KLZK: 34, KFWS: 28 }   ← the new radar loads
```

## 2. Delay attribution

Measured on the production build, fresh server, in the order the browser uses:

| Stage | Time | Where |
|---|---|---|
| Site click → state update | 0.2–0.3 ms | UI (React state) |
| Master timeline frames request | 0.007 s | network |
| S3 key listing (cold site) | 0.42 s | network |
| Scan download | 0.52 s | network |
| **Level II decode** | **4.9–8.1 s** | worker (off-thread) |
| Pack + transfer | ~1 s (off-thread) + ~13 ms | worker / transfer |
| First tile render (lazy materialisation) | 0.46 s | CPU |
| Subsequent tiles | 0.004–0.1 s | cached |
| Camera settle | ~1.8 s | UI (fly animation) |

So of the old ~8 s visible wait: **~85 % was the decode**, ~7 % network, ~5 %
rendering, ~3 % UI. The decode is now off the request path — it costs *waiting*,
not *freezing*.

## 3. Before / after

| Metric | Before | After |
|---|---|---|
| Server freeze during a site switch | whole app blocked 5–60 s | none (`/` 0.56 s during a decode) |
| Cold first tile, fresh server | 8.8 s | **2.9 s** (KLZK, worker warmed) |
| Cold first tile, larger dual-pol site | 8.3 s | **10.0 s** (KDDC) — decode-bound |
| Second tile, same site | 30–80 ms | **0.004 s** |
| Tiles actually requested for the new site | **0** (defect) | 11–28 (fixed) |
| Product switch → 48 tiles | 2.9 s | **0.13 s** |
| New tile after a volume is loaded | 0.46 s | 0.02 s |

## 4. Remaining, ranked

1. **The 5–8 s decode is the floor.** It cannot be shortened without a selective
   decoder, and it now runs beside a responsive server.
2. **The browser requests tiles for every intermediate viewport of the camera
   fly**, so a site switch issues ~15–48 tile requests that all wait on the same
   decode. Skipping the fly (or lowering the tile prefetch) would reduce wasted
   work but change the camera behaviour operators rely on.
3. The first tile render pays the lazy materialisation once per volume (0.46 s);
   it could be pre-warmed when the decode resolves.
4. The tilt-availability probe (0.5–3 s) still runs *after* the site is shown; it
   could be warm-started with the same hover intent as the volume.