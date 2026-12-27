# MesoVortexWX — Phase 42M-A: Professional Map Boundary Customization

**Date:** 2026-12-27  
**Repository:** mesovortexWX (main branch)  
**Commit:** 0b4d60d  
**Build Status:** Verified (tsc --noEmit, test:verify, npm run build all pass)

## Overview

Phase 42M-A implements a professional, fully customizable map boundary styling system for MesoVortexWX. Operators can independently control the appearance of country borders, state/province borders, and county borders across all supported basemaps.

## Boundary Data Sources

All boundary data is sourced from **OpenFreeMap** (OpenMapTiles schema) via the verified vector tile endpoint:

```
https://tiles.openfreemap.org/planet
```

The vector source (`mv-boundary-vector`) provides three administrative level layers:

| Layer | `admin_level` | Geographic Coverage | Data Source |
|-------|--------------|---------------------|-------------|
| Country | 2 | International borders (all countries) | OpenStreetMap via OpenFreeMap |
| State/Province | 4 | US states, Canadian provinces, Mexican states, etc. | OpenStreetMap via OpenFreeMap |
| County | 6, 8 | US counties, Canadian municipalities, etc. | OpenStreetMap via OpenFreeMap |

**Data honesty:** No boundary geometry is fabricated or invented. All boundaries come from verified OpenStreetMap data served through OpenFreeMap's public tile API. If a basemap does not expose boundary layers (e.g., pure satellite, light raster), no boundary data is shown — no substitutes are fabricated.

## Layer Architecture

Three independent MapLibre GL JS line layers are created from the `boundary` source-layer:

| Layer ID | Source Layer | Admin Levels | Default Visibility |
|----------|-------------|--------------|-------------------|
| `mv-boundary-country` | `boundary` | [2] | Visible |
| `mv-boundary-state` | `boundary` | [4] | Visible |
| `mv-boundary-county` | `boundary` | [6, 8] | Hidden |

Each layer is independently styled with its own color, width, opacity, and line style. Layers are rendered below radar and satellite data but above basemap roads, ensuring boundaries remain visible without obscuring critical meteorological information.

## Preference Storage

Boundary preferences are persisted in `localStorage` under the key `mesovortex_app_prefs` (the same key used by the existing user preferences system). The full boundary preferences object is stored as part of the user preferences JSON:

```json
{
  "boundaryPrefs": {
    "showCountryBorders": true,
    "countryBorderColor": "#FFFFFF",
    "countryBorderWidth": 2.0,
    "countryBorderOpacity": 1.0,
    "countryBorderStyle": "solid",
    "showStateBorders": true,
    "stateBorderColor": "#FFE1A8",
    "stateBorderWidth": 1.5,
    "stateBorderOpacity": 1.0,
    "stateBorderStyle": "solid",
    "showCountyBorders": false,
    "countyBorderColor": "#A9BED1",
    "countyBorderWidth": 0.75,
    "countyBorderOpacity": 0.6,
    "countyBorderStyle": "dashed",
    "boundaryPreset": "custom"
  }
}
```

Preferences survive page reloads, workspace switching, basemap switching, and application restart.

## Border Presets

Five presets are available, each configuring all three border categories:

| Preset | Country | State/Province | County | Best For |
|--------|---------|---------------|--------|----------|
| **Professional Dark** | White 2px solid | Yellow 1.5px solid | Hidden | Dark basemap, professional look |
| **Professional Light** | Black 1.5px solid | Gray 1px solid | Hidden | Light basemap, subtle |
| **Satellite Contrast** | White 2.5px solid | Yellow 2px solid | Gray 1px dashed | Satellite basemap, maximum contrast |
| **High Visibility** | Yellow 3px solid | Green 2.5px solid | Cyan 1.5px solid | Maximum visibility, all borders on |
| **Custom** | User-defined | User-defined | User-defined | Manual customization |

Customizing any border control automatically switches the preset to `Custom`.

## UI Controls

The boundary controls are located in the **Display & Map** settings section under **Map Boundaries**. Each border type has:

- **Visibility toggle** (checkbox)
- **Color picker** (HTML color input)
- **Width slider** (0.5px to 6px)
- **Opacity slider** (0% to 100%)
- **Line style selector** (Solid / Dashed)

Changes apply immediately to the live map without requiring a page reload.

## Basemap Compatibility

Boundary controls work on all basemaps:

| Basemap | Vector Source | Boundary Layers | Notes |
|---------|--------------|-----------------|-------|
| Dark Night | OpenFreeMap vector | All three | Default styling optimized for dark |
| Satellite Hybrid | OpenFreeMap vector | All three | Overlaid on satellite imagery |
| Pure Satellite | Raster only | None | No vector source available |
| Light | Raster only | None | No vector source available |

When switching to a basemap without vector layers (pure satellite, light), boundary layers are not rendered. When switching back to a vector basemap, the saved boundary preferences are re-applied automatically.

## Map Layer Ordering

Boundary layers are positioned in the map layer stack as follows (bottom to top):

1. Background
2. Landcover, landuse, water (fills)
3. Roads (casings and cores)
4. **Boundaries** (country, state, county — independent layers)
5. Building footprints
6. Labels (place, road, water)
7. **Radar tiles** (rendered above boundaries)
8. Weather warnings, alerts, spotters, etc.

This ensures boundaries are visible without obscuring critical meteorological information such as warning polygons, radar returns, and station markers.

## Performance

| Operation | Impact | Notes |
|-----------|--------|-------|
| Map startup | Minimal | Three additional vector layers, same source as existing basemap |
| Map panning | None | Vector tiles are cached by MapLibre |
| Map zooming | None | Vector tiles are cached by MapLibre |
| Border style change | Minimal | Imperative `setPaintProperty` calls, no style reload |
| Basemap switching | Minimal | Style reload regenerates layers, preferences re-applied |
| Memory usage | Minimal | Shared vector source with existing basemap layers |
| Network requests | None additional | Uses existing OpenFreeMap vector tile source |

No duplicate map event listeners are created. Boundary style changes use efficient MapLibre paint property updates without re-rendering React components unnecessarily.

## Accessibility

- All controls have visible focus indicators
- Color is not the sole means of distinguishing boundary types (width, opacity, and line style provide additional differentiation)
- Sliders and toggles have accessible names via labels
- High-contrast presets available (High Visibility)
- Keyboard navigation supported through standard HTML controls

## Known Limitations

1. **County boundary coverage:** County boundaries (admin_level 6-8) are available for most US counties and Canadian municipalities, but coverage may be incomplete in rural areas. This is a limitation of the OpenStreetMap/OpenFreeMap data, not the application.
2. **Pure satellite basemap:** No boundary layers are rendered on the pure satellite basemap because it has no vector source. This is by design — the pure satellite basemap is intended for unobstructed imagery viewing.
3. **Light basemap:** Same limitation as pure satellite — no vector source, no boundary layers.

## Files Changed

| File | Changes |
|------|---------|
| `app/page.tsx` | Added `boundaryPrefs` to `UserPrefs`, `DEFAULT_PREFS`, `loadUserPrefs()`; added `boundaryPrefs` and `onBoundaryPrefsChange` to `paneProps`; added boundary settings UI in Display & Map section with preset buttons |
| `components/RadarMap.tsx` | Added `boundaryProps` prop; added `applyBoundaryPreferences()` call on map load and preference changes; added re-application after basemap/style reloads |
| `lib/map/basemap-styles.ts` | Replaced single `boundaryLayer()` with three independent boundary layers; added `applyBoundaryPreferences()` function |
| `lib/workspace/types.ts` | Added `BoundaryLineStyle`, `BoundaryPreset` types and boundary preference fields to `WorkspaceLayerPrefs` with defaults |
| `public/service-worker.js` | Auto-regenerated build ID |
