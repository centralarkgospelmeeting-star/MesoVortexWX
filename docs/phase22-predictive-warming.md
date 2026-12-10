# Phase 22 — Predictive Warming

Rule: warm on **visible intent**, using real data only. Nothing is fabricated,
nothing is rendered ahead of time; warming resolves the same manifest, index and
Level II volume the click would have fetched.

## Warm triggers before Phase 22

`warmRadarSite` already existed and was wired to warning/search hover and to
alert focus:

- warning search result render (`radarWorkspaceSection` search results),
- warning banner hover (`onMouseEnter` → `warmRadarForLocation`),
- focus target camera changes,
- auto-radar nearest-site change.

## Triggers added in Phase 22

| Intent | Where | Effect |
| --- | --- | --- |
| Radar tower pill hover | `components/RadarMap.tsx` `pill.onmouseenter` | warms that site's volume before the click |
| Radar Workspace opened | `app/page.tsx` effect on `radarWorkspaceOpen` | warms the addressed control site |
| Expert pane activation | effect on `expertMode`/`activeExpertPane` | warms that pane's site |
| Auto radar activation | `onAutoRadarSelection` | warms the nearest site **before** `setRadarSite` |
| Availability probe warm mode | `/api/radar/availability?warm=1` | resolves the volume without rendering |

The tower-pill case matters most during severe weather: an operator sweeping the
mouse across the map's radar pills warms each site as it is pointed at, so the
click that follows is a cache hit rather than a 5 s decode.

Auto radar now warms before the state switch. Previously the pixel for pixel
effect was: `setRadarSite` → new source → 48 tiles blocking on a cold decode.
Now the nearest site's decode starts while the camera is still moving.

## What warming actually does

`warmRadarSite(siteId)` requests one z6 tile from the real route:

```
/api/radar/level2-tile?site=<id>&product=<product>&tilt=<tilt>&palette=<palette>&z=6&x=..&y=..
```

That resolves the shared Level II volume (`latestObject` S3 key listing, scan
download, worker decode) and caches it. It is the same request the map makes;
there is no separate warm path, no sample data, and no speculative render. The
warming tile is a real tile of a real scan and is stored in the normal tile PNG
cache.

## Measured effect

| Sequence | Measured |
| --- | ---: |
| Warm repeat tile (volume + PNG warm) | 4.2 ms |
| Product switch after warm, first render | 334 ms (then ~20 ms) |
| Availability probe after warm volume | 6.8 ms |

Cache state after warming comes from the same caches the renderer reads
(`volumeCache`, `INDEX_CACHE`, `TILE_CACHE`), so a warmed site is
indistinguishable from one the map has already loaded.

## Boundaries

- Warming is fired only from user-visible intent events, never on an interval,
  never on a timer, never on hidden-pane bookkeeping.
- Warm requests are fire-and-forget (`void fetch(...)`) and swallow errors. A
  failed warm leaves the failure state for the real request to explain; it never
  changes what is drawn.
- Warming is not used to pre-render MesoAI analysis or to fill a panel before
  data exists; deliberate per the Phase 22 requirement that no speculative
  rendering occurs.