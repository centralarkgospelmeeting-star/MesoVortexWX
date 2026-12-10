# Phase 21D — Verification

## 1. Commands

| Command | Result |
|---|---|
| `npm run typecheck` (`npx tsc --noEmit`) | **clean**, 0 errors |
| `npm run test:verify` | **pass**, 50 suites (49 + `test-phase21d-performance.mjs`) |
| `npm run build` | **pass** (`BUILD=0`) |
| Production server | `HTTP 200` on `http://localhost:3000/` |

New suite: `scripts/test-phase21d-performance.mjs` — 12 checks covering the
worker decode path, the buffer transfer, the serialised queue, the module-load
warm, the lazy wrapper's object shape, NaN round-tripping for missing gates, the
minutes-scale bounded caches, the raster-source rebuild on template change, the
scan-time-keyed PNG cache, the sounding empty states, the broadcast chrome, and
suite registration.

## 2. Measured before / after

All timings from the production build (`npm run build` + `npm run start`),
headless Chrome 158 at 1600×1000, browser `performance` timing and
`curl -w "%{time_total}"`.

| Metric | Before | After | Change |
|---|---|---|---|
| `/` during a cold Level II decode | **> 60 s** | **0.56 s** | **freeze removed** |
| `/api/alerts` during a cold decode | blocked | **0.72 s** | |
| MesoAI analysis (storm mode) | **> 110 s** | **10.9 s** | **−90 %** |
| Cold first tile, fresh server (KLZK) | 8.8 s | **2.9 s** | **−67 %** |
| Repeat tile after the 45 s TTL | 5.85 s | **0.009 s** | **−99.8 %** |
| Product switch → 48 tiles | 2.9 s | **0.13 s** | **−96 %** |
| Tiles requested for a new site after a switch | **0** (stale radar) | 11–28 | **defect fixed** |
| Second tile, same volume | 30–80 ms | **0.004 s** | |
| Decode thread | request thread | **worker** | 92–160 event-loop ticks fired during a 5–8 s decode |
| Renderer output (sync vs worker) | — | **0 differing pixels** at 4 tilts | identical |

## 3. Live verification highlights

- The radar tile source switches to the new site and the new site's tiles are
  requested and rendered (`tilesInPage: {KLZK: 34, KFWS: 28}`).
- Broadcast mode: 4/4 `[data-broadcast-chrome]` clusters `display: none`, footer
  hidden, map rendering, broadcast toolbar present.
- A MesoAI analysis runs to completion while the page, the radar tile route and
  the alerts API all keep serving.

## 4. Screenshots

`docs/phase21d-screenshots/`

| File | Contents |
|---|---|
| `phase21d-01-menu-density.png` | the simplified 4-group / 15-item drawer (density baseline) |
| `phase21d-02-settings-severe-density.png` | Settings → Severe: links, no duplicated switches |
| `phase21d-03-radar-loading-state.png` | `LOADING AEC RADAR` while a site's volume is fetched |
| `phase21d-04-radar-loaded.png` | the same view with the radar present |

## 5. Not verified here

- The Day/Adaptive theme and the local+Zulu clock are proposals with a stated
  verification plan; no code was written for them.
- The detection pass inside MesoAI still runs on the request thread; moving it
  into the worker is the documented next step, not an implemented change.
- Headless software-GL is slower than a GPU, so browser-side tile arrival is an
  upper bound; the API timings are renderer-independent.