# Phase 22 — Radar Failure States

Rule: a radar failure is never a blank map. The operator sees what failed, why,
and what to do next.

## What was wrong

- `map.on('error')` only handled `404` and `503`. An upstream **502** fell
  through and produced no explanation.
- Any failing radar tile that did reach the handler rendered a generic
  `Tile Error (502): Data unavailable for this region.` — no cause, no action.
- The frames route returned a generic "Product unavailable" message.
- Network-level failures (`rawStatus == null`) were ignored entirely.

## What changed

### Client (`components/RadarMap.tsx`)

`describeRadarFailure(status, context)` maps every status to a sentence that
names the failure and the next step:

- `502` → `RADAR UNAVAILABLE — the upstream Level II source returned 502 for
  {site}. The feed is not answering; try again in a minute or choose another
  radar site.`
- `503` → site temporarily unavailable, try again shortly.
- `404` → `PRODUCT UNAVAILABLE — {product} is not produced for {site}. Choose a
  product this radar measures, or a different site.`
- network/no status → source unreachable, check connection or choose another
  site.
- any other status → names the site, product and status, and offers retry/site
  switch.

The handler now schedules an error for **every** HTTP status ≥ 400 and for
status-less network failures. After 1.2 s it also probes
`/api/radar/availability` and replaces the status guess with the server's
measured `reason` and `action`. The banner is observable via
`data-tile-error="true"`, dismissible, and wraps long text instead of
overflowing.

### Server

- `/api/radar/level2-tile` `problem()` now returns `{ available, error, reason,
  action }` and a specific action for 502, 404 (unknown site, unsupported
  moment, invalid tilt, invalid tile) and invalid coordinates.
- New `/api/radar/availability?site=&product=&tilt=` returns:
  - `available: true` with the scan time, or
  - `available: false` plus a measured `reason` and a recommended `action`.
  It distinguishes upstream failure from a missing product at a tilt, and it
  accepts either the UI product key (`super_res_ref`) or the Level II moment
  (`sr_ref`).
- `level2Availability` reads the same shared volume cache, so the probe is
  cheap during an outage and cannot multiply the failure.

### Negative cache

`level2-polar` remembers `latestObject` / `loadVolume` failures for 8 s. Before
this, a single upstream outage was retried by every one of the ~48 tiles in a
viewport and by MesoAI, producing a burst of identical failed fetches. Now one
failure is short-circuited for a few seconds — long enough to stop the storm,
short enough to recover promptly.

## Verified failure messages

Live request to the availability route for an unknown site:

```json
{"available":false,
 "reason":"DATA UNAVAILABLE — Unknown NEXRAD site \"KZZZ\".",
 "action":"Choose a NEXRAD site from the radar selector.",
 "scanTime":null}
```

Simulated upstream outage (tile requests fulfilled with 502) while switching to
KFWS produced this banner, captured in
`docs/screenshots/phase22/11-failure-502.png`:

```
RADAR UNAVAILABLE — the upstream Level II source returned 502 for FWS.
The feed is not answering; try again in a minute or choose another radar site.
```

A missing product at a tilt is answered by `level2Availability` with the product
name, the tilt, and the list of moments that radar does measure.

## Remaining limitation

MapLibre exposes only the HTTP status of a failed tile, not the JSON body. The
first sentence is therefore status-based; the measured server reason arrives via
the follow-up probe. If the availability probe itself cannot answer (server
down), the status-based sentence remains, which is still explicit and
actionable.
