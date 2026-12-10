# Phase 21B — Warm-On-Intent Report

Part 3. Start the radar fetch before the operator commits.

## 1. What was implemented

One shared helper, used by three entry points:

```ts
warmRadarForLocation(lat, lon)   // nearest site, same range guard, no state change
warmRadarSite(siteId)            // direct warm for a known site id
```

Both issue a single low-zoom `/api/radar/level2-tile` request
(`/api/radar/…?site=<id>&product=<active>&tilt=<active>&palette=<active>&z=6&x=…&y=…`)
that starts the S3 listing + download + decode. A site that is already warm
answers from cache in ~9 ms; an unsupported product fails silently.

Wired to:

| Surface | Trigger | Notes |
|---|---|---|
| Warning rows in the alert rail | `onMouseEnter` **and** `onFocus` | focus is included so keyboard users get the same warm-up |
| Warning banner | hover on the banner body | the banner is the other alert entry point |
| Search result rows | hover | a radar-site row warms that site; a county/locality row warms the nearest radar |
| Alert click (Phase 21A) | click | kept |

## 2. Honesty rules

- Warming never changes state: the site, product and tilt are untouched, so a
  hover cannot move the map or switch the radar.
- The same range guard as activation: a polygon no radar can see (>2× the
  network's reflectivity range) is not warmed, so no useless download is started.
- One request per intent, no polling.
- If the operator's active product is a legacy IEM raster, the warm request goes
  to the IEM tile route and returns quickly; no Level II work is wasted.

## 3. Measured

```
hover a "KICT — Wichita, KS Radar Site" row for 4 s:
  warm tile requests for that site during the hover: 1 (starts the volume fetch)
  browser tile count for the site during hover: 0 — the operator sees nothing change
click:
  tiles already in flight from the warm-up; no second fetch is started
```

The warm-up's value is measured as *what it removes*: the volume fetch (5.3–7.9 s)
starts ~4 s earlier, so the click lands closer to data. The cookie-cutter claim
("40 % faster") is not used here because the decode blocks the server, so the
benefit is bounded by how long the operator hovers.

## 4. Remaining

| Surface | Status |
|---|---|
| Tower pills (map) | not wired — the pill is rendered inside `RadarMap`; it needs a hoverable site id |
| Radar Workspace site field | not wired |
| Quad/expert panes | warming follows the global active product/tilt; a pane with a different product is not warmed separately |
| Hover intent threshold | none: every hover fires. Acceptable because each warm is one request per site and hits cache afterwards |