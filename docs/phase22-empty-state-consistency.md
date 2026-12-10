# Phase 22 — Empty-State Consistency

Rule: an unavailable state must say **what failed, why, and what to do next**.
No blank maps, no silently missing panels, no silent errors.

## Inventory checked

| Path | Before | After |
| --- | --- | --- |
| Radar tile HTTP failure (404) | generic `Tile Error (404)` | product/site named + action |
| Radar tile HTTP failure (503) | partially handled | site unavailable + retry advice |
| Radar tile HTTP failure (502) | **ignored** | upstream 502 + site named + retry/switch advice |
| Radar tile network failure | **ignored** | source unreachable + connection/recheck advice |
| Frames route not-ok | `Product "X" is unavailable.` | `PRODUCT UNAVAILABLE — X is not produced for SITE. Choose a product this radar measures, or a different site.` |
| Frames route unreachable | `Network error loading X.` | `RADAR SOURCE UNAVAILABLE — the frames service could not be reached for SITE X. Check the connection, then retry or choose another site.` |
| Availability probe unknown site | n/a | measured reason + `Choose a NEXRAD site from the radar selector.` |
| Availability probe missing moment | n/a | `X is not present in the T° scan for SITE` + product list |
| Lightning workspace | honest `DATA UNAVAILABLE` (already) | unchanged — verified live |
| Radar ingest while loading | `LOADING … RADAR / First scan fetch …` (already) | unchanged — verified live, now tied to arrival |

## Server responses are machine-readable

Both the tile route and the availability route return the same shape:

```json
{ "available": false, "reason": "...", "action": "...", "scanTime": null }
```

so the map can present the server's measured reason instead of guessing from the
HTTP status alone.

## Live evidence

- Simulated upstream 502 (tiles fulfilled with 502):
  `docs/screenshots/phase22/11-failure-502.png` — `RADAR UNAVAILABLE — the
  upstream Level II source returned 502 for FWS. The feed is not answering; try
  again in a minute or choose another radar site.`
- Lightning feed missing (real, current):
  `docs/screenshots/phase22/08-lightning-workspace.png` — `DATA UNAVAILABLE —
  NOAA GOES-R GLM · … DATA UNAVAILABLE - GLM parser/runtime not available. Flash
  counts are not shown as zero, because an empty layer and a missing feed are
  different findings.`
- Loading state on a cold site: `docs/screenshots/phase22/01-cold-site-loading.png`
  and `docs/screenshots/phase22/04-warning-jump.png`.

## Deliberately *not* treated as failure

A valid scan with no precipitation echoes is a real observation, not a failure.
The map shows basemap plus the timestamp and legend, and the frames response
reports the scan time. Inventing a "no data" banner for clear air would be a
false claim; the failure banners above are reserved for measured failures
(upstream unreachable, product not produced, tilt not serving).

## Remaining limitation

MapLibre gives the client a status, not a body, so the first sentence is
status-based. The measured reason arrives via the follow-up availability probe;
if that probe cannot answer, the status-based sentence still stands on its own.