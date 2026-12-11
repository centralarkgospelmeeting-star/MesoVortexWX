# Phase 24B Palette Report

## Phase 24A finding
Custom `.pal` import parsed and previewed in the workspace, but the rendered Level II tiles never changed because the tile renderer (`app/api/radar/level2-tile/route.ts`) resolved only built-in palettes by name/family (`resolvePaletteForProduct`) and the frames/map requests carried no imported stops. There was also no per-product/family assignment and no local-folder scan.

## Fix (applied to live render path)
- `lib/radar/palette-transfer.ts` (new): encodes/decodes imported stops as a bounded, strictly validated query payload (`family|value,r,g,b,a|...`, `MAX_TRANSFERRED_STOPS=64`, 0-255 color bounds, family/value validation). `paletteQueryFor(...)` builds the query suffix.
- `app/page.tsx`: imported palettes are real `CustomPalette` entries (id/name/family/stops) persisted in localStorage key `mesovortex_custom_palettes_v1`, loaded on mount. Import validates the `.pal`, stores it, and selects it for the active product's family (`setColorTable(entry.id)`). The active selection is resolved to stops (`selectedCustomPalette`) and passed into RadarMap and into the tile warm request.
- `components/RadarMap.tsx`: accepts `paletteStops`/`paletteFamily` and appends encoded `paletteStops` to `/api/nexrad/frames` requests (and the worker uses the same ref value). This is the path that actually paints the map.
- `app/api/nexrad/frames/route.ts`: forwards bounded `paletteStops` into each Level II tile URL (capped by char length and stop count). 
- `app/api/radar/level2-tile/route.ts`: decodes/validates `paletteStops`; applies them only when `decoded.family === momentFamily` (`paletteApplied = 'custom'`), otherwise falls back to the family default and reports `family-fallback`. The response carries `X-MesoVortex-Palette-Applied` and the PNG cache key includes the applied palette identity so a custom render cannot be confused with a built-in one.
- `components/RadarWorkspace.tsx`: imported palettes render as first-class radio entries in the Color Tables list with swatches, "Applied by the Level II renderer for this product" when family+product match, a clear mismatch explanation when the imported table's family does not match the current product, and a Remove action. `paletteApplies` now uses `isLevel2Product(...)` (all rendered Level II moments) instead of a 3-product allowlist.

## Per-product/family assignment
Assignment is by family (reflectivity / velocity / polarimetric), which matches how Level II products render. An imported reflectivity table is selectable and applies on reflectivity Level II products; on a velocity product the workspace states it was imported for reflectivity and will not be applied (and the tile route enforces the same family gate). The selection is stored as the active `colorTable` and persisted with prefs.

## Limits / honesty
- The custom table is applied to the app-rendered Level II tile path (the one that was broken). Legacy/non-Level-II raster products still carry upstream-baked palettes (workspace labels this).
- No local on-disk folder scan was added (browser sandbox). Import is via the existing `.pal` file picker; imported tables persist in localStorage for reuse.
