# Phase 34 — Operational Polish

No new features. This phase fixes visibility and reliability regressions found
while operating the desktop build: national data disappearing, an oversized
radar workspace, camera rate-limit failures, and camera video playback.

## 1. National presence (P0)

Every national layer now starts at `minzoom: 0`, so globe/continental zoom
never hides real objects:

| Layer | Low-zoom behavior |
| --- | --- |
| DOT cameras | 8° grid sampling below z3, 4° at z3–4.5, then 2°/0.75°; no clusters, no count badges |
| Storm reports | 6° grid below z3, 3° at z3–5, 1° at z5+, full set at z6.5+; individual markers only |
| Spotters | Individual circles, halos and labels from z0 |
| Radar sites | 8° grid below z3; every site at z7+ |
| Observations | Declustered representative **full station model**; the previous numeric count bubble was removed |

The camera layer is on by default. A one-time migration
(`mesovortex_cameras_default_on_v1`) enables it for installs whose saved
preferences still contain the old `showCameras: false`; after that the
operator's own toggle is respected and persisted.

Verified live: the app renders station models, reports, spotter/camera markers
and radar pills at national zoom on a fresh profile, and fetches
`/api/cameras/regional` with `showCameras: true`.

## 2. Radar workspace (P0 audit)

Classification of the expanded workspace:

| Section | Decision | Notes |
| --- | --- | --- |
| Site (ID, name, tower pills, auto radar, lock, Level II health) | **KEEP** | Weather identity first. |
| Products · Tilts · Playback | **MOVE** | Moved from the bottom to directly below Site. Weather decisions now come before chrome. |
| Overlays | **KEEP** | One column of real toggles; SPC outlooks stay in the Outlooks workspace. |
| Display (fade, fast scan, satellite/model opacity) | **KEEP** | Opacity sliders remain nested under their enabling toggle. |
| Color tables (palettes, import/export) | **KEEP** | Imported tables stay family-scoped. |
| Scope note | **KEEP** | Explains per-pane addressing in Expert Mode. |
| Duplicate/dead controls | **REMOVE (none found)** | No dead or duplicated controls were found in the audit. |
| Merge candidates | **MERGE (already merged)** | Nothing else warranted merging; opacity controls live with their toggles. |

Sizing/scrolling: `w-[min(22rem,…)]` mobile, `sm:w-[min(24rem,calc(48vw-1rem))]`,
`lg:w-[min(26rem,calc(42vw-1rem))]`, `max-h-[100dvh]`, inner
`min-h-0 flex-1 overflow-y-auto`. Verified in-browser: no horizontal document
overflow, section order `site → products → overlays → display → color-tables →
scope`, and a 2389 px scroll area inside a 500 px viewport.

## 3. Camera rate limits (P0)

All camera upstreams go through `lib/cameras/proxy-cache.ts`:

- **cache before fetch** — fresh hits never touch the provider
- **TTL cache** — images 30 s / stale 10 min; regional inventory 5 min / 20 min;
  Travel Midwest inventory 2 min / 10 min; HLS/DASH manifests 10 s / 60 s;
  segments 5 min / 15 min; MJPEG `.amp` streamed live and never cached
- **stale-while-revalidate** — stale data is served immediately while exactly
  one background refresh runs
- **request dedup** — concurrent same-URL requests share one promise
- **per-host 429 backoff** — 15 s base, doubling to 5 min, honoring
  `Retry-After`; a rate-limited host serves its cached copy instead of failing
- **429/5xx recovery** — stale copy when available, otherwise an honest
  "Provider temporarily rate limited" SVG placeholder (stills) or a retryable
  error (video)
- **host allowlist** — the final URL after redirects is re-checked

Instrumentation is returned on every proxy response and logged server-side:

```
X-MesoVortex-Provider, X-MesoVortex-Cache (fresh|stale|miss|revalidated|rate-limited),
X-MesoVortex-Retry-Count, X-MesoVortex-Upstream-Status, X-MesoVortex-Rate-Limited,
Retry-After
```

During this verification no upstream 429 was observed (all tested endpoints
returned 200), so the original 429 provider could not be re-identified from
live traffic. The next occurrence will be attributable from the headers and the
`rate-limited` log line.

The camera modal probes the proxied manifest for 429, shows "Provider
temporarily rate limited", and retries with 3 s / 6 s / 12 s backoff (max 3),
while keeping a cached frame visible when one exists.

## 4. Camera video (P1)

`hls.js` is a runtime dependency and is imported only when a camera modal opens
with an HLS source. Chromium/Electron has no native HLS, so this is required for
MO/IA playback. MJPEG (`.amp`) is rendered as a live `<img>` because `<video>`
cannot play multipart streams.

Live playback verification (proxied through `/api/cameras/regional/video`,
frames advancing, not just a 200 manifest):

| State | Video source | Result |
| --- | --- | --- |
| MO | `s2.ozarkstrafficoneview.com` HLS | **PASS** — 320×240, currentTime advanced, frames moving |
| IA | `video.iowadot.gov` HLS | **PASS** — 480×270, currentTime advanced, frames moving |
| OK | `oktraffic.org:6969/:1237` MJPEG | **BLOCKED** — ports unreachable (connection 000) |
| AR, TX, TN, FL, GA | none published | Still images only |
| KY | none published | Location-only entry |

Still-image proxy verification: AR, TX, TN, IA, FL and GA all return real
images with `X-MesoVortex-Cache` populated. One Georgia inventory entry
(`GDOT-CCTV-1650`) is dead upstream (404); the rest of the GA snapshots load.
The app never fabricates video for states that publish only stills.

## 5. Location search (P1)

Without `NEXT_PUBLIC_MAPBOX_TOKEN` the search previously matched radar sites
only. `/api/geocode` now provides a keyless US fallback (OpenStreetMap
Nominatim) with an identifying User-Agent, 1 h TTL cache, request dedup, a
1.1 s upstream spacing guard, an 8 s timeout and stale/empty degradation.

Verified results:

| Query | Expected | Observed |
| --- | --- | --- |
| `72012` | ZIP / Beebe, AR | `72012, Beebe, White County, Arkansas` — ZIP/Postal |
| `Little Rock` | City, AR | `Little Rock, Big Rock Township, Pulaski County, Arkansas` — City/Place (+ KLZK radar site) |
| `Beebe` | City, AR | `Beebe, White County, Arkansas, 72012` — City/Place |
| `KLIT` | Airport | `Bill and Hillary Clinton National Airport…` — Airport/POI |
| `KTLX` | Radar site | `KTLX — Oklahoma City / Norman, OK` — Radar Site (first result) |

Mapbox remains the preferred path when a token is configured; the keyless
fallback runs when no token exists or the token returns no place results.

## 6. METAR station-model review (recommendations only)

Reviewed `lib/surface/draw-station-model.ts` against workstation conventions.
No redesign was made because the user's reference images were not available for
side-by-side comparison. Recommended follow-ups:

1. **Type scale** — models are fixed at 10 px monospace. Consider 10/11/12 px
   by zoom band (or DPR-aware) so national plots stay legible without crowding.
2. **Color semantics** — temperature and dew point currently share the
   quality color (slate); only pressure is accented. A conventional scheme
   (temperature red/blue by sign, dew point green, pressure magenta) would
   improve scanability, but only after comparing the user's references.
3. **Sky cover** — the pie-wedge fill communicates oktas but differs from the
   filled-circle convention. Decide which convention to match before changing.
4. **Density near high latitudes** — declustering uses equal lon/lat degree
   cells, so longitude spacing compresses at high latitude and models can
   touch. Scale the cell by `1/cos(lat)` or use screen-space separation.
5. **Present weather** — RA/SN/FG/BR/TS/FZRA/PL/IC/DZ/HZ/FU have glyphs;
   compound/intensity codes fall back to text. Add compound handling only if
   reference parity is required.
6. **Collision** — station ID sits 19 px below center and can meet a
   neighbor's barbs at dense low zoom; increasing minimum separation slightly
   would help more than shrinking type.

## 7. Model product inventory (P1)

From `lib/model-registry.ts` / `modelCapabilityMatrix()`:

**PARTIAL (verified fields render, full field set not available):**

| Model | Implemented | Source |
| --- | --- | --- |
| GDPS | 15/33 | ECCC MSC GeoMet WMS |
| GDPS-GEML | 2/33 | ECCC MSC GeoMet WMS |
| HRRR | 1/33 | Iowa State Mesonet TMS (composite reflectivity only) |

**BLOCKED (license/access):** ECMWF IFS, EPS / ECMWF Ensembles.

**MISSING SOURCE (public data exists but no verified tile/WMS pipeline, or no
source at all):** RAP, GFS, RRFS, NAM 3 km, NAM 12 km, HREF, GEFS, REFS, ICON,
GEM/RDPS-HRDPS family, NDFD, NCEP/NSSL CAMs, experimental/AI models, UKMET,
ARPEGE.

No model or field is marked READY at the model level: every catalog entry has
at least one missing field. No synthetic or unverified model output is
rendered.

## 8. Operational checks

- `npx tsc --noEmit` — pass
- `npm run test:verify` — pass (197 `ok` contracts), including the new
  Phase 34A camera-stability and Phase 34 search suites
- `npm run build` — pass after a clean `.next` (the known intermittent chunk
  error requires `rm -rf .next` and a rebuild)
- Service worker `CACHE_NAME` bumped to `mesovortexwx-shell-v5`
- Dev server left running on `http://localhost:3000`
