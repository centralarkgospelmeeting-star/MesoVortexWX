# Phase 27A Palette Ownership Report

##Before (duplicate ownership — the Phase 26 FAIL)
Palette selection/import existed in three places, all calling the
same handlers:
1. Radar Workspace → Color Tables (radios, swatches, import, delete)
2. WeatherWise card `<select>` (main view + workspace-embedded card)
3. Settings panel `<select>` + `.pal` file import

A user changing palette in one place faced three answers to
"which one should I use?" — and the Settings import duplicated the
workspace import logic inline in `app/page.tsx`.

##After (single owner)
- **Owner:** Radar Workspace → Color Tables (unchanged editor:
  built-in radios, custom palette list/import/delete, family-gated
  explanation, per-product assignment from Phase 25A).
- **Card:** status chip (`data-palette-owner-status`) showing the
  current table label + "Palettes…" deep link
  (`onOpenWorkspaceSection('color-tables')`).
- **Settings:** status chip (`data-settings-palette-status`) showing
  effective table + family, with the same deep link. The Settings
  select and inline `.pal` import are removed; import lives only in
  the workspace (`onImportPal`).
- Renderer behavior unchanged: effective per-product/group assignment,
  family validation, custom stops via Level II tile path.

##Verification
Contract test + live checks recorded in `verification.md`
(no palette select in card/Settings DOM; workspace Color Tables
opens via the deep links).
