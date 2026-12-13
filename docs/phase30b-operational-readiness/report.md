# Phase 30B — Operational Readiness Blockers

## P0 — Level II reliability metrics

- `lib/radar/level2-polar.ts` now records process-wide counters for every
  real `loadVolume` attempt: requests, attempts, successes, failures,
  retries, timeouts, TTL cache hits and negative-cache hits.
- Per-site counters include attempts, successes, failures, retries,
  timeouts, cache/negative-cache hits, average latency, and the last
  error. Latencies are measured from the start of the load attempt, so
  index + download + decode are all covered.
- `GET /api/radar/level2/metrics` exposes the snapshot (no-store).
- `components/RadarWorkspace.tsx` polls the metrics route every 20 s and
  shows a feed-health line (`data-level2-feed-health`) with
  `successes/attempts`, average latency, retries, timeouts and cached
  failures. A missing feed is labeled honestly; nothing is estimated.
- Live check: `GET /api/radar/level2/metrics` → HTTP 200 JSON with
  counters and per-site latency data.

## P0 — Complete lightning functionality

- The Python/netCDF4 decoder is replaced by a self-contained Node
  decoder `scripts/glm_fetch.mjs`, which reads GLM-L2-LCFA HDF5 files
  with the app's own `h5wasm` dependency.
- `app/api/lightning/glm/route.ts` spawns that script with
  `process.execPath` (no Python interpreter search, no venv).
- The decoder:
  - lists GLM scans for the current and previous UTC hour,
  - downloads only the scans inside the requested 1–15 minute window,
  - unpacks netCDF4 scale/offset and unsigned attributes,
  - derives per-flash time, energy, area (m² → km²), and source,
  - filters flashes to the CONUS box (lat 15–60, lon -135 to -55),
  - caps files/features and reports a real error when nothing parses.
- Live check on 2026-12-13: `GET /api/lightning/glm?minutes=5`
  returned HTTP 200 with real CONUS flash points (count 3633 for the
  live 5-minute window), each with a time and energy.

## P0 — Side-by-side SPC Skew-T comparison

- New `GET /api/sounding/spc?meta=1&station=OUN&valid=…` resolves the
  nearest SPC NSHARP archive cycle and returns metadata (cycle,
  cycle time, whether it matches the local valid time, and a proxied
  image URL). Station IDs are normalized (a leading `K` is stripped).
- The index is fetched without a User-Agent header because the SPC
  archive server stalls the index body whenever one is present.
- The default response streams that cycle's GIF only after an image
  content-type check; missing images are a real 404, never an HTML
  error page.
- `components/sounding/AtmosphericAnalysisPanel.tsx` now fetches the
  SPC metadata for observed profiles and shows the SPC Skew-T beside
  the local Skew-T. It labels the cycle time and says when the cycle
  is nearest rather than identical.
- Live check: `?meta=1&station=SGF&valid=2026-12-13T12:00:00Z` →
  HTTP 200, `available:true`, cycle `26121312`, `sameCycle:true`.
  `?meta=0&station=OUN&cycle=26121300` streams a real 1180×826 GIF.

## P1 — Radar workspace size limits

- `components/RadarWorkspace.tsx` caps the workspace to
  `max-h-[100dvh]` and narrows its width on large screens
  (`lg:w-[min(30rem,calc(48vw-1rem))]`) while keeping the internal
  scroll container. The Lightning workspace menu chrome follows the
  same cap.

## P1 — Control hierarchy cleanup

- The header's Custom Basemap control is now labeled `Basemap` and is
  an explicit button; the label is hidden below 800px (icon-only).
- The RADAR mode chip is now a button: clicking it opens the Radar
  Workspace → Site section, so the manual/auto choice is actionable.
- The Sounding control keeps its point-picking behavior and tooltip.

## P1 — Regional camera expansion (AR, OK, TX, MO, TN)

- New `GET /api/cameras/regional` aggregates:
  - AR (Arkansas DOT iDriveArkansas, stills at
    `layers.idrivearkansas.com/cameras/<id>.jpg`),
  - TX (TxDOT, stills hosted by Windy,
    `images-webcams.windy.com`),
  - TN (TDOT SmartWay, `tnsnapshots.com` thumbnails),
  - MO (MoDOT Traveler, HLS video only — locations plus the official
    viewer link, no fabricated still),
  - OK (oktraffic.org camera poles, no public still URL found — pole
    locations plus the official map link).
- Live counts: AR 539, TX 185, TN 568, MO 831, OK 500 (2623 total).
- `GET /api/cameras/regional/image?u=…` is a host-restricted proxy
  for only `layers.idrivearkansas.com`, `images-webcams.windy.com`
  and `tnsnapshots.com` (final redirect host checked too). Live
  checks: AR PNG, TX JPEG and TN PNG proxy successfully; a
  non-allowlisted host returns 403.
- `app/page.tsx` merges the existing Travel Midwest data with the
  regional expansion when the DOT Cameras overlay is on.
- Map popups now attribute each source, show the still when one exists,
  and for MO/OK say “No still image published” plus the official
  viewer link.

## P1 — National overlay presentation (visible but simplified)

- Report/point/spotter/trail/camera layers now appear from
  `minzoom 3.5` instead of `4.5`, with opacity ramps to
  `5.5`, so they are visible but simplified at the national zoom
  instead of disappearing.
- Report/cluster count labels appear from zoom 3.5 and fade over
  `4 → 5.5`; individual report icons appear from zoom 5.5 and fade
  over `5.5 → 6.5`.
- Tower pills no longer vanish below zoom 5: at national zoom only the
  addressed site pill renders; the full ~203-marker picker returns at
  zoom ≥ 5.

## P1 — True expert-mode meteorological layering

- Expert pane state now carries per-pane `satelliteOverlay` and
  `modelOverlay` overrides.
- Each non-Satellite/Models expert pane shows `SAT` and `MDL`
  toggles in its control bar; the pane's RadarMap call uses the
  per-pane values, so a pane can layer satellite imagery and/or the
  current model field over its own radar without rewriting the
  global overlays.

## Explicit non-goals kept

- No AI, no new weather models, no 3D rendering, no new weather data
  models.
- CG-only strike counts, official GOES FED, and GLM tracks remain
  unavailable and are not fabricated.
- Service worker shell cache bumped to `mesovortexwx-shell-v4`.
