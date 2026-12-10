# Phase 22 — FastScan Ends on Real Arrival

Rule: a scan-reveal animation must track the data, not a stopwatch.

## Before

FastScan ran for a fixed `FASTSCAN_REVEAL_MS = 6000` and stopped when the timer
expired. If the new scan arrived at 9 s, the sweep had already finished and the
reveal announced a scan that was not on screen; if it arrived at 2 s, the sweep
kept hiding behind an already-fresh frame. The animation was decorative rather
than informative.

## After

`startReveal` sets `revealArrivedRef = false`. The reveal's `requestAnimationFrame`
loop now continues only while `progress < 1 && !revealArrivedRef.current`.
`sourcedata` with `tile.state === 'loaded'` on the **active** raster source sets
`revealArrivedRef = true`, and the next tick restores full opacity immediately.

The timer remains only as a ceiling (`FASTSCAN_REVEAL_MS`), so a source that
never reports arrival cannot leave the radar permanently faded.

## Late tiles cannot fake arrival

Switching a site rebuilds the raster source. A `loaded` event from the source
that was just replaced could otherwise complete the new reveal before its own
tiles exist. The check is now:

```ts
const activeSource = map.getSource(sourceId) as any;
const drawingTemplate = activeSource?.tiles?.[0];
if (activeTileTemplateRef.current && drawingTemplate && drawingTemplate !== activeTileTemplateRef.current) return;
```

`activeTileTemplateRef` is written whenever the source is created or
`setTiles` is called, so the reveal completes only on a tile whose template is
the one currently installed. The same guard also prevents a late tile from
clearing the "LOADING … RADAR" ingest chip.

## Observable consequence

- In `docs/screenshots/phase22/04-warning-jump.png` the new radar still shows
  the honest "LOADING DGX RADAR — First scan fetch for this site takes a few
  seconds" chip while the warning polygon is already visible. The previous
  scan is not presented as the new one.
- `docs/screenshots/phase22/02-radar-live.png` shows the settled state with the
  chip gone; the chip is cleared by a loaded tile from the active template, not
  by the timer.

## Contract coverage

`scripts/test-phase22-failure-states.mjs` asserts:

- `revealArrivedRef.current = true` is set on arrival,
- the template mismatch guard returns before completion,
- `activeTileTemplateRef.current = tileUrl` is recorded for both `setTiles` and
  source creation,
- the animation stops when arrival is seen (`progress < 1 && !revealArrivedRef.current`).
