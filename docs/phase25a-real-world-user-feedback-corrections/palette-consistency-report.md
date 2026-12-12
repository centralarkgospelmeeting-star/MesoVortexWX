# Phase 25A Palette Consistency Report

## Feedback addressed
"Base products and Super Resolution products still feel visually
inconsistent."

## Audit findings

1. **Per-product assignment diverged across equivalents.** Palette
   choice was stored per product key (`paletteByProduct`), with defaults
   only for SR keys. `ref`/`vel` had no stored assignment and fell back
   to the global `colorTable`, while `super_res_ref`/`super_res_vel`
   used their own entries — switching base ↔ SR could silently change
   the selected table.
2. **Wrong velocity default.** The SR velocity default was `'nws'` — a
   *reflectivity* table id. The renderer family-guard silently fell back
   to the velocity table, but the selector showed "NWS" for velocity:
   inconsistent labeling and defaults.
3. **`norm_vel` misclassified** as reflectivity family in
   `paletteFamilyForProduct` (it is a velocity product).
4. **Base-product rendering limit (by design, honest):** legacy base
   tiles are IEM palette-over-terrain blends served exactly as published
   (`X-MesoVortex-Palette: upstream-fixed`, `app/api/radar/tile/route.ts`).
   Their colors cannot be inverted back to dBZ/kt without fabricating
   values, so no selected table is applied there — the UI already labels
   this ("Legacy raster palette: the upstream tiles carry their own
   colors…"). SR/Level II products honor the selected table server-side.

## Fix (implemented, `app/page.tsx`)
- **Equivalent-product groups:** `ref ↔ super_res_ref` share one
  assignment; `vel ↔ super_res_vel ↔ srvel ↔ norm_vel` share one.
  Reads fall back across the group; writes sync every peer, so an
  equivalent switch can no longer change the effective table.
  Polarimetric moments (CC/ZDR/KDP/PHI/SW) remain per-product by design.
- **Defaults corrected:** velocity group defaults to `'vel'` (the
  velocity table), reflectivity group to the saved/base reflectivity
  table; both group keys are seeded for fresh profiles.
- **`norm_vel` → velocity family.**

## Residual inconsistency (honest)
Base (upstream-fixed IEM colors) vs SR (selected NWS/BR/custom table)
can still *look* different because the base raster cannot be recolored
without inventing values. What is now consistent: the **selection**,
**defaults**, and **labels** across equivalent products, and every
app-rendered (Level II) product honors that shared selection. This is
documented in-product; closing the remaining visual gap would require
either IEM changing its raster palette or a fabricated inverse mapping —
neither is acceptable.

## Verification
`scripts/test-phase25a-user-feedback.mjs` asserts the groups, the
group-synced write, the `'vel'` defaults (and absence of the old
`super_res_vel: 'nws'`), and the `norm_vel` family fix.
