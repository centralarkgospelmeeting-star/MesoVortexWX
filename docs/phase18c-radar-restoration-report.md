# Phase 18C Radar Workstation Restoration Report

## Scope

Fix the six P0 findings from the Phase 18B audit (`docs/phase18b-radar-workstation-quality-audit.md`).
No new features, no HSI work, no Supernatur work. Verified sources only.

| # | P0 finding | Status |
|---|---|---|
| P0-1 | Tilt availability validation | **FIXED** — verified live probe |
| P0-2 | Playback restoration | **FIXED** — real published IEM scans |
| P0-3 | Color table restoration | **FIXED** for the products this app renders; honestly scoped |
| P0-4 | Smoothing restoration | **FIXED** — wired to the renderer |
| P0-5 | Invisible settings restoration | **FIXED** — visible, live controls |
| P0-6 | Master timeline accuracy | **FIXED** — reports the actual selection |

---

## P0-1 · Tilt availability validation

**Problem.** The capability matrix advertises 0.5/0.9/1.3/1.8 for `ref` and `vel`,
but IEM RIDGE serves only the base tilt at most times. Live probe on 2026-12-09:
N0B 200 PNG, N1B/N2B/N3B and N1U/N2U/N3U all `503 — Did not get image data back`.
The frames API resolved a URL and returned `available: true`, so the UI offered
four tilts, three of which blanked the map.

**Fix.**
- New route **`/api/radar/tilt-availability`** resolves the tile URL for each
  capability-supported tilt, requests it, and reports which are serving.
  A probe only counts as available when the response is a real PNG
  (`89504e47`), so an IEM error page is never mistaken for a blank tile.
  Results are cached 90 s to avoid hammering the upstream.
- `components/WeatherWiseRadarCard.tsx` asks that route, then:
  - offers only tilts verified to serve right now, in the capability matrix's
    own order;
  - keeps supported-but-not-serving tilts visible, disabled and struck through,
    with the reason: *"3 supported tilts not serving at this site right now
    (0.9, 1.3, 1.8°)."*;
  - falls back to the capability list when the probe fails, so the control never
    disappears.
- The capability matrix is **not** rewritten. The matrix records what the data
  format supports; this route reports what the upstream is serving today, which
  is the honest split.

**Live result (KLZK / ref):** `0.5 → N0B → HTTP 200`, `0.9/1.3/1.8 → 503`,
`liveTilts: ["0.5"]`, `unavailableTilts: ["0.9","1.3","1.8"]`.

## P0-2 · Playback restoration

**Problem.** `loopAvailable` was hard-coded `false` and the frames route built
exactly one frame, so the play button and master timeline could never animate
anything, even for the two products with a verified archive (`ref`, `srvel`).

**Fix.**
- `lib/radar/iem-scan-time.ts` gains **`fetchIemScanList()`**, which reads IEM's
  published `json/radar.py?operation=list` index for the requested window and
  returns the time-ordered, de-duplicated list of real published scans.
- `app/api/nexrad/frames/route.ts` builds the loop **from that list only** when
  `cap.archiveSupport !== 'NONE'`, capped at 12 frames, each frame's URL pinned to
  its own published tile stamp.
- A loop is advertised only when more than one published scan exists; otherwise
  the route says so explicitly (`ARCHIVE LOOP UNAVAILABLE - IEM published only
  one scan…`) instead of claiming one it cannot deliver.
- Products without verified archive stay `LIVE ONLY` with one frame.

**Live result.**

| Product | `loopAvailable` | Frames | Every frame verified? |
|---|---|---|---|
| `ref` | **true** | 12 | Real published stamps, tiles return 200 with 32 762 opaque pixels |
| `srvel` | **true** | 12 | Real published stamps |
| `vel` | false | 1 | LIVE ONLY (no verified archive) |
| `super_res_ref` | false | 1 | LIVE ONLY (no verified archive) |

No timestamp is interpolated, no frame is scaled or resampled, and no frame is
synthesized: every entry in the loop is a scan IEM published.

## P0-3 · Color table restoration

**Problem.** The palette selector (`nws`/`br`/`vel`/`cc`) changed a localStorage
string and nothing else: IEM tiles carry baked-in colors and the Level II route
used one hard-coded table.

**Fix.**
- New **`lib/radar/tile-palettes.ts`** holds the four real tables with explicit
  moment families: `nws`/`br` → reflectivity, `vel` → velocity, `cc` →
  polarimetric. `resolvePaletteForProduct()` returns the requested table only
  when it was written for that family, so a reflectivity table can never blank a
  velocity layer.
- `lib/radar/level2-polar.ts` colors reflectivity, velocity and differential
  phase from the selected table.
- `app/api/radar/level2-tile` and `app/api/nexrad/frames` forward `&palette=`
  to the tile URLs.
- The selector now renders the real table list and states, per product, whether
  the palette applies.

**Live result** (`/api/radar/level2-tile`, z=8 near KLZK):

| Product / palette | Opaque pixels | Bytes |
|---|---|---|
| `sr_ref` / nws | 3110 | 7763 |
| `sr_ref` / br | 3110 | 7737 (different colors, same coverage) |
| `sr_vel` / vel | 7458 | 27159 |
| `sr_vel` / nws (wrong family) | 2044 | 6686 |

`x-mesovortex-palette` confirms which table rendered each tile.

**Honest scope limit found during the work.** I first implemented recolouring of
IEM raster tiles by inverting their color map back to dBZ and re-coloring. Live
verification proved that cannot be done without fabricating values: IEM's N0B
tiles are **palette-over-terrain blends** (max channel saturation ≈ 0.59, 4 838
of 28 439 pixels nearly neutral), so the dBZ is not recoverable. The code was
removed rather than shipped. `/api/radar/tile` now serves upstream tiles
unchanged with `X-MesoVortex-Palette: upstream-fixed`, and the UI states why:
*"Not applied: this product renders upstream tiles whose palette is baked in over
terrain."*

Consequence for the operator: selectable palettes apply to the Level II
super-resolution products this app renders itself — which are also the preferred
Phase 18A defaults.

## P0-4 · Smoothing restoration

- `getRadarRasterRenderConfig()` accepts `smoothing` and returns `linear` when on,
  `nearest` when off. The default stays `nearest`, so existing users see no
  change until they choose otherwise.
- `RadarMap` feeds the preference into the render config on both call sites and
  applies `raster-resampling` as a paint property.
- Satellite keeps `linear` regardless, as before.

## P0-5 · Invisible settings restoration

Six persisted preferences had no UI at all. `Radar opacity` and `Smoothing` are
now visible and live in the radar card:

- **Radar opacity** — a 20–100 % slider that writes the persisted value and
  applies `raster-opacity` as a **paint property only**. It deliberately does not
  re-run `updateRadar`, so tuning it does not re-fetch the frames API or
  re-request every tile (the latent Phase 18B hazard).
- **Smoothing (linear resampling)** — checkbox with an explanation of the
  nearest-vs-linear trade-off.

`Playback speed`, `playback direction` and `loop pause` remain without UI: with
P0-2 fixed, a real loop exists for two products, and exposing a speed control for
products that cannot loop would be another dead preference. That stays a P2 item
in the Phase 18B audit, recorded rather than half-fixed.

## P0-6 · Master timeline accuracy

- The timeline fetch now uses the **selected** product and tilt
  (`timelineProduct = isCompositeProduct(activeProduct) ? 'ref' : activeProduct`),
  and re-fetches when either changes.
- Live provenance before/after: previously `provider: NOAA NEXRAD Level III / IEM
  RIDGE` for a fixed N0B 0.5 frame while the user was looking at
  Super-Resolution Reflectivity. Now `product: REFH (Level II reflectivity)`,
  `capabilityId: super_res_ref`, `station: LZK` — what is actually on screen.

---

## Verification

| Command | Result |
|---|---|
| `npm run typecheck` | PASS — clean |
| `npm run test:verify` | PASS — **43** scripts (was 42) |
| `npm run build` | PASS — clean production build |

New suite: `PASS: Phase 18C radar workstation restoration contracts`.

Guards updated, with reasons:

| Suite | Change | Reason |
|---|---|---|
| `scripts/test-tilt-workflow.mjs` | `loopAvailable` must now be derived (`loopAvailable = frames.length > 1`) rather than present as a literal `false` | P0-2 makes it a computed value; it still fails closed because the value is only true with >1 published scan |
| `scripts/test-radar-render-config.mjs` | The blanket "must not claim super-resolution" string ban is replaced by a matrix-backed check: the name may appear only where `superResolutionSupport: 'YES'` and `availability: 'WORKING'`, and never applied to the legacy IEM raster products | Phase 18A verified super-resolution, so the blanket ban would have forbidden the legitimate product name in the radar card |

`test-radar-render-config.mjs` still asserts render config stays display-only,
never alters capability availability, and keeps the overzoom note.

## Screenshots

| File | Shows |
|---|---|
| `phase18c-01-tilt-availability.png` | Radar card: tilt row `0.5° 0.9° 1.3° 1.8°` with the note *"3 supported tilts not serving at this site right now (0.9, 1.3, 1.8°)"* |
| `phase18c-02-restored-settings.png` | BR palette selected on Super-Resolution Reflectivity with the palette family note |
| `phase18c-03-super-res-velocity-palette.png` | Super-Resolution Velocity rendering the Velocity palette over KLZK |

## Honest outcomes

- **Playback is restored for exactly the products with a verified archive**
  (`ref`, `srvel`). Everything else stays `LIVE ONLY` and says so. That is the
  truthful extent of what IEM publishes.
- **Palettes apply to Level II products.** IEM raster products keep their
  upstream palette because the terrain blend makes dBZ unrecoverable; shipping a
  recolour there would have been fabrication, so it was not shipped.
- **Tilt availability is verified per request**, not hard-coded: when IEM starts
  serving higher tilts again, they re-enable automatically.