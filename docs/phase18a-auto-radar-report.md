# Phase 18A Auto Radar Report

## Requirement

Add an optional setting: **Auto Radar Selection** — use the nearest radar
automatically.

## Implementation

| Layer | Change |
|---|---|
| Preference | `UserPrefs.autoRadar: boolean`, default **`false`** |
| Validation | `loadUserPrefs()` accepts a stored boolean and otherwise falls back to the default |
| State | `const [autoRadar, setAutoRadar] = useState(initialPrefs.autoRadar)` plus `autoRadarRef` / `radarSiteRef` so the camera callback stays stable |
| Persistence | written with the rest of `UserPrefs` to `mesovortex_preferences_v1` |
| Map hook | `RadarMap` gains `onAutoRadarSelection?: (lat, lon) => void`, invoked on `moveend` with the viewport center |
| Selection | `nearestRadarSite(lat, lon)` from `lib/radar-utils.ts` (previously dead code — now the single nearest-site implementation) |
| Settings UI | Settings → Layers → "Auto radar selection" (`data-settings-auto-radar="true"`), with a live note naming the site auto selection would pick |

### The handler

```ts
onAutoRadarSelection: (lat: number, lon: number) => {
  if (!autoRadarRef.current) return;
  const nearest = nearestRadarSite(lat, lon);
  if (!nearest || nearest.site.id === radarSiteRef.current) return;
  setRadarSite(nearest.site.id);
},
```

### Map side

```ts
map.on('moveend', () => {
  const center = map.getCenter();
  onCameraChangeRef.current?.({ lat: center.lat, lon: center.lng, zoom: map.getZoom() });
  // Phase 18A: optional auto radar selection follows the viewport center.
  onAutoRadarSelectionRef.current?.(center.lat, center.lng);
});
```

## Behavior

- **Off (default):** the selected radar site stays where the operator put it
  (tower pill, search result, nearest-radar click). No site changes on pan.
- **On:** every time the map settles, the selected radar becomes the one nearest
  the viewport center. The site changes once per distinct nearest site — the
  `nearest.site.id === radarSiteRef.current` guard prevents a churn loop when
  the map re-centers or a multi-pane map reports the same center.
- **Preview:** while the setting is on, Settings shows
  `Auto: nearest radar to the map center (<name>)` so the operator can see what
  will be selected without panning.

The existing `radarSite` persistence path is untouched, so an auto-selected
site still survives a reload, and the mutual behavior with the tower pills and
search results is unchanged.

## Why the guard matters

`RadarMap` auto-centers on the radar site when range rings are enabled
(`components/RadarMap.tsx`, `flyTo` on `radarSite` change). Without the
"unchanged nearest" guard, a pan would change the site → camera moves → the
same center reports the same nearest site → no further change, but with the
guard the loop cannot even start. With range rings off, the camera never moves
on a site change, so there is no feedback at all.

## Verification

| Check | Result |
|---|---|
| `node scripts/test-phase18a-radar-products.mjs` | PASS — pref declaration, default off, validation, state, handler with both guards, map `moveend` wiring, settings toggle attribute |
| Live (Settings → Layers, auto radar on) | Toggle checked, note `Auto: nearest radar to the map center (Hastings, NE)`, and the radar site changed to **KUEX** (Hastings, NE) — proving selection actually follows the map |
| `nearestRadarSite` pure functions | KLZK from Little Rock (34.7465, −92.2896) → `KLZK`; KSHV from (32.50, −93.80) → `KSHV`; TDWR filter honored; empty site list → `null` |
| `npm run typecheck` / `test:verify` / `build` | PASS |

The pure-function test loads `lib/radar-utils.ts` with its `RADAR_SITES` import
replaced by an explicit site fixture, because a data-URL module cannot resolve a
relative import. The real site list is asserted to be consistent by
`scripts/test-capability-consistency.mjs` and the rest of the suite.