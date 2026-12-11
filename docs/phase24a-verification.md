# Phase 24A — Verification

Phase 24A is a validation phase: two small report-only findings, no product code
changes (no behaviour was altered). Verification is the surviving Phase 24 chain
plus the live measurements behind each classification.

## Commands

| Command | Result |
| --- | --- |
| `npm run typecheck` (`tsc --noEmit`) | pass, 0 errors |
| `npm run test:verify` | pass, 53 suites, Phase 24 forecast contract (9 checks) still green |
| `npm run build` | pass, no new routes in this phase |

## How each classification was produced

| Area | Method |
| --- | --- |
| Sounding / Skew-T / hodograph / point workflow | live `/api/sounding/nearest` and `/api/sounding/forecast` probes plus the panel readout in the browser; numbers in `docs/phase24-forecast-parameter-matrix.md` |
| Radar handoff | browser search switch to KSHV with per-step sampling of the site label and the ingest chip |
| Auto-radar stability | 48 real mouse drags in two patterns (24 east, then 6 east/6 west twice) with the site label recorded per drag |
| Lock radar mode | code audit of `components/RadarWorkspace.tsx` (site section) and `app/page.tsx` (`onAutoRadarSelection`) |
| FastScan arming | code audit of `startReveal`'s gate + live negative test: 14 samples across a product switch, `mv-radar-previous` never present |
| Palette | live DOM measurement of the Radar Workspace colour-tables section (4 radios, 50 swatches, Import/Export) plus `lib/radar/tile-palettes.ts` family enforcement |
| Cameras | `lib/data-sources.ts` registry entry (`NOT_IMPLEMENTED`) |

## Measured results (verbatim)

```
AUTO-RADAR SITE CHANGES (24 real drags east from Little Rock):
[KUEX, TMCI, KLSX, KILX, TIDS, TCVG, KILN, TPIT, TIAD, TBWI, KDIX, KOKX, KBOX, TBOS, KCBW]
→ 16 site changes, 0 immediate re-flips in a second test (23 changes over 24 drags)

FASTSCAN reveal armed during product switch: false (14 samples / 12.6 s)

HANDOFF: search → KSHV → RADAR SITE KSHV, LOADING chip observed then cleared

PALETTE SECTION: {"radioCount":4,"swatchCount":50,"hasImport":true,"hasExport":true,
 "labels":["NWS reflectivity","BR reflectivity","Velocity velocity","CC polarimetric"]}
```

## Screenshots (`docs/screenshots/phase24a/`)

| File | Shows |
| --- | --- |
| `01-auto-radar-drag-sequence.png` | map after the 24-drag auto-radar pass |
| `02-radar-handoff.png` | radar handoff completed at the new site |
| `03-radar-workspace-palettes.png` | Radar Workspace colour tables (radios + swatch previews + Import/Export) with an ingest chip visible mid-transition |
| `04-product-switch-sources.png` | product switch without a FastScan reveal |

## Outcome

Three P0/P1 items remain open and are ranked in the reports rather than fixed:

1. **P0 — auto-radar site thrash while zoomed out** (needs hysteresis/settle and a
   visible lock).
2. **P1 — no explicit "lock current radar site"** affordance.
3. **P1 — custom palettes are previewed but not applied** to raster tiles, and no
   local palette folder is scanned.

Everything else validated WORKING, and nothing in this phase claims more than the
evidence supports.