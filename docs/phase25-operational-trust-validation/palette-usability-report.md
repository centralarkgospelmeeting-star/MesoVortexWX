# Phase 25 Palette Usability Report

## Scope
Verify imported palettes, applied palettes, per-product palettes, persistence using actual meteorologist workflows. No new palette systems.

## Workflow checks (code-path / behavior)

| Workflow | Expected | Actual | Result |
|---|---|---|---|
| Import `.pal` (GR/NOAA-WX/WXTools-like) | Parse and store | `parsePal` parses; custom palette stored as `CustomPalette` with family + stops; persisted to `mesovortex_custom_palettes_v1` | **PASS** |
| Apply imported palette to active product | Visual change on supported product | `selectColorTable` stores per-product selection; `paletteStops` sent through frames -> level2 tile route; tile route decodes/validates and applies only when family matches (`paletteApplied=custom`, else `family-fallback`) | **PASS** |
| Per-product palettes (Ref/Vel/CC/ZDR/KDP) | Switching product keeps appropriate palette | `paletteByProduct` (`mesovortex_palette_by_product_v1`) keyed by product; UI labels “Selection is remembered per product…”; family validation enforced at render | **PASS** |
| Reflectivity/Velocity/CC/ZDR/KDP support | Requested moment families work | Level II mapping supports `super_res_ref`(reflectivity), `super_res_vel`(velocity), `cc/min_cc/zdr/kdp/sw/phi`(polarimetric); family-gated custom application in tile route | **PASS** |
| Persistence across reload | Imported + selected palettes remain | localStorage load/save for custom palettes and per-product selection; legacy base `colorTable` retained | **PASS** |
| Honest limits | No false claims | UI notes custom palettes apply to app-rendered Level II tile path; legacy/non-Level-II use upstream colors; mismatch falls back safely | **PASS** |

## Meteorologist workflow friction notes
- Good: per-product memory avoids reflectivity palette contaminating velocity/pol moments.
- Good: family-gated fallback prevents nonsense color mapping.
- Friction: browser file import only (no managed palette library/folder sync); localStorage-only persistence (device/browser scoped).
- Friction: no on-map legend/units confirmation tied to custom palette stops (user must trust their .pal values/family).

## Verdict
**WORKING** for Level II moment products (Reflectivity/Velocity/CC/ZDR/KDP) with real application path and persistence. **PARTIAL** for whole-app coverage because non-Level-II/legacy raster products cannot be recolored by custom palette.
