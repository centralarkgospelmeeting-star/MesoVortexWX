# Phase 24C Palette Report

## Goal
Verify custom palettes work for Reflectivity, Velocity, CC, ZDR, KDP. Confirm actual application path and persistence.

## Evidence (code path)

### Import/validation/storage
- Import parses `.pal` (`parsePal`) in `app/page.tsx` (RadarWorkspace `onImportPal` and Settings import). Imported as `CustomPalette` with `family` from active product (`paletteFamilyForProduct(controlProduct)`), stored in state and persisted to localStorage key `mesovortex_custom_palettes_v1` (`loadCustomPalettes` / `saveCustomPalettes`).
- Per-product assignment: `paletteByProduct` persisted in `mesovortex_palette_by_product_v1`; active product resolves `effectiveColorTable = paletteByProduct[product] ?? colorTable`; selecting/importing stores back to that product. (Family validation still enforced at render.)

### Actual application path (Level II)
- `app/page.tsx` passes `paletteStops`/`paletteFamily` to `RadarMap`; warm tile fetch also includes palette query.
- `components/RadarMap.tsx` encodes custom stops via `paletteQueryFor`/encode and appends to frames/tile requests.
- `app/api/nexrad/frames/route.ts` forwards bounded `paletteStops` to `/api/radar/level2-tile` URLs.
- `app/api/radar/level2-tile/route.ts`:
  - determines `momentFamily`: `sr_vel` => velocity; `cc/min_cc/zdr/kdp/sw/phi` => polarimetric; else reflectivity.
  - `decodePaletteStops(params.get('paletteStops'))` validates (bounded count/shape/colors/finite values).
  - applies custom palette only when `decoded.family === momentFamily` (`paletteApplied='custom'`); otherwise falls back to family default (`family-fallback`) or rejects malformed.
  - sets `X-MesoVortex-Palette-Applied` and includes palette identity in PNG cache key.

### Product/family coverage
- Level II products mapped in `lib/radar/level2-product-map.ts`: `super_res_ref->sr_ref` (reflectivity), `super_res_vel->sr_vel` (velocity), `cc`/`min_cc`/`zdr`/`kdp`/`sw`/`phi` (polarimetric moments). Gate included as Level II moment; palette family resolves to reflectivity for non-vel/non-polarimetric.
- `resolvePaletteForProduct` enforces family match for built-ins; custom stops are family-gated in tile route.
- Workspace uses `isLevel2Product(controlProduct)` for `paletteApplies` (all Level II moments), so the UI does not incorrectly claim palettes apply only to 3 products.

## Verification by requested palette types
- **Reflectivity palettes:** WORKING (custom stops applied to `sr_ref` when family=reflectivity).
- **Velocity palettes:** WORKING (applied to `sr_vel` when family=velocity).
- **CC palettes:** WORKING (product `cc` -> momentFamily polarimetric; custom polarimetric stops applied).
- **ZDR palettes:** WORKING (product `zdr` -> polarimetric family; custom polarimetric stops applied).
- **KDP palettes:** WORKING (product `kdp` -> polarimetric family; custom polarimetric stops applied).

## Persistence
- Custom palette entries: localStorage `mesovortex_custom_palettes_v1` (loaded on mount, saved on change).
- Per-product selection: localStorage `mesovortex_palette_by_product_v1`.
- Legacy prefs still store `colorTable` (base) but active rendering uses per-product selection.

## Limits (honest)
- Custom palette application is for **app-rendered Level II tile path** only. Legacy/non-Level-II raster products use upstream-baked colors (UI labels this).
- Browser file import only (no local folder scan). Palettes persist in localStorage, not a server-side library.
- A palette imported for the wrong family is not applied to a mismatched product (safe fallback) — by design.
