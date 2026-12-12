# Phase 29A Custom Palette Application Audit

## Verdict: BROKEN (fixed) — imported palettes had no visible effect

###Evidence (before fix)
Same data tile, with and without a custom palette
(KLZK sr_ref z7/31/50): **byte-identical PNGs**, despite the route
correctly reporting `X-MesoVortex-Palette-Applied: custom`.
Verified across z6–z9 tiles and both moments.

###Root cause (two layers, `lib/radar/level2-polar.ts`)
1. `level2RgbaTile` re-resolved the palette **by id only**
   (`resolvePaletteForProduct(palette?.id)`). Custom ids
   (`custom:…`) are not in the built-in table, so it silently fell
   back to NWS and discarded the decoded stops the route had built.
2. Even with the table object preserved, most products color via
   hardcoded functions (`velocityColor`, `ccColor`, `zdrColor`,
   `spectrumWidthColor`, `gateShearColor`, reflectColor except BR,
   `minCcColor`) — the selected table was never consulted except
   for phi/BR reflectivity.

###Fix
- Renderer preserves custom palette objects (stops + family match)
  instead of id-only resolution.
- When the table is custom (non-built-in id), gates color via
  `colorFromPalette(table, value)` for sr_ref, sr_vel, cc, zdr, sw,
  phi, kdp, gate — and `min_cc` (palette now passed into
  `volumeMinimumCcTile`). Built-in paths unchanged (zero rendering
  change for default NWS/BR/velocity/CC selections).
- `reflectivityPaletteColor` likewise honors custom tables.
- Custom stop values are interpreted in native product units
  (dBZ, m/s, CC ratio, dB, °/km, degrees) — as imported `.pal`
  values are defined.

###Verification (after fix, API-level)
Same tiles now differ: sr_ref base 24,440B vs custom-pink 9,130B;
sr_vel base 49,544B vs custom 8,990B — byte-different, header still
`custom`. Built-in default tiles unchanged by construction
(built-in code paths untouched).
