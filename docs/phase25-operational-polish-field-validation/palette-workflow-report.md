# Phase 25 Palette Workflow Report

## Workflow validated (real meteorologist path)
Import `.pal` → apply to product → switch products → reload → palette +
assignment still in effect.

## Evidence

| Step | Result | Evidence |
|---|---|---|
| Import | **PASS** | `.pal` parsed (`parsePal`); stored as `CustomPalette` (family from active product) by both workspace and Settings import paths. |
| Apply | **PASS** | `paletteStops` flow: `app/page.tsx:1907/3185` → frames route → `app/api/radar/level2-tile/route.ts` decodes/validates, applies only when palette family matches the moment (`X-MesoVortex-Palette-Applied: custom`, else safe `family-fallback`). |
| Per-product assignment | **PASS** | `paletteByProduct` keyed by product (`mesovortex_palette_by_product_v1`, `app/page.tsx:763`); Reflectivity/Velocity/CC/ZDR/KDP selections don't collide; family still validated at render. |
| Persist | **PASS** | Custom entries in `mesovortex_custom_palettes_v1` (`app/page.tsx:85`); per-product map persisted on every change; browser profile after load contains both keys (verified live this phase). |
| Reload | **PASS** | Both stores rehydrate on mount (now behind the Phase-25 hydration gate, so reload cannot blank the page); prod browser load this phase: zero React errors, keys present in localStorage. |

## Product coverage
Level II moments: `super_res_ref` (reflectivity), `super_res_vel`
(velocity), `cc/min_cc/zdr/kdp/sw/phi` (polarimetric) — all five requested
families (Reflectivity, Velocity, CC, ZDR, KDP) apply via the same gated
path. Legacy/non-Level-II rasters keep upstream-baked colors (UI says so).

## Friction found
- Browser-file import only; no palette library/folder sync, storage is
  per-browser localStorage (not portable across machines).
- No on-map legend tied to the custom stops' units — the user must trust
  their `.pal` values/family assignment.
- Wrong-family palettes silently fall back (safe, but the only signal is
  the response header / behavior change).

## Verdict
**WORKING for Level II meteorologist workflows** (import→apply→persist→
reload→per-product). PARTIAL only in the honest sense that non-Level-II
products cannot be recolored — documented in-product, not hidden.
