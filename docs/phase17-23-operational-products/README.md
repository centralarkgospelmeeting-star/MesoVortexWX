# Operational Products Restoration — Phase 17–23

**Scope:** AFD, WWA, custom polygons, overlays, SPC MDs, CPC outlooks, NHC,
JTWC
**Baseline:** `c689390 HSI deterministic scoring engine rewrite`
**Rule set:** no fabricated data, no placeholder products, no synthetic
tropical tracks/cones, no estimated outlooks, and `DATA UNAVAILABLE` is shown
when a verified product is missing.

## Result summary

| Deliverable | Report | Classification |
|---|---|---|
| AFD | `01-afd-status.md` | **WORKING** |
| WWA | `02-wwa-status.md` | **WORKING** |
| Custom polygons | `03-custom-polygon-status.md` | **WORKING** |
| Overlays | `04-overlay-status.md` | **WORKING** |
| SPC MD | `05-spc-md-status.md` | **WORKING** |
| CPC outlooks | `06-cpc-outlook-status.md` | **WORKING** |
| NHC | `07-nhc-status.md` | **WORKING** |
| JTWC | `08-jtwc-status.md` | **PARTIAL** — official text/discussions are read in-app, but no non-official track geometry is used |

## Screenshots

- `01-wwa-radar-alerts.jpeg` — production workstation with 288 live alerts,
  WWA overlay and station overlays
- `02-afd-lzk.jpeg` — official LZK AFD text with WFO, issue time and WMO header
- `03-cpc-6-10-temp-overlay.jpeg` — CPC 6-10 Day temperature overlay with
  opacity control and 22 official areas
- `04-tropical-nhc-jtwc.jpeg` — tropical workspace with NHC outlook status and
  the active JTWC `05S (BERTRAND)` official products
- `05-spc-md-discussion-data.jpeg` — official SPC MD 2200 parsed fields and
  discussion text

## New and restored implementation

- `/api/afd` — official NWS AFD retrieval with office list and point resolution
- `/api/spc/mcd/discussion` — official SPC MD product text parser
- `/api/nhc/outlook` — official NHC GTWO development areas and motion vectors
- `/api/tropical/jtwc/product` — official JTWC `.txt` product reader
- `components/AFDWorkspace.tsx` — official AFD reader UI
- `components/MCDModal.tsx` — official SPC MD reader UI
- `components/tropical/TropicalWorkspace.tsx` — NHC/JTWC product status and
  official text presentation
- `lib/outlooks.ts` — CPC 6-10/8-14/monthly/seasonal temperature/precip
  registry and upstream-field labels/colors
- `lib/alerts/categories.ts` — 105 WWA product-family configurations
- `app/page.tsx` — AFD panel, controlled persisted custom polygons, outlook
  opacity, official MD modal wiring, expanded JTWC product state
- `components/RadarMap.tsx` — controlled drawings, official MD modal hook,
  outlook opacity control
- `components/map-tools/ToolboxPanel.tsx` — persisted per-drawing editing,
  styling, labels and deletion

## Verification commands executed

```bash
npm run typecheck
npm run test:verify
npm run build
```

`npm run test:verify` now includes:

```text
node scripts/test-phase17-23-operational-products.mjs
```

That contract checks: AFD source/WFO/timestamp/format preservation, WWA
coverage and ingestion, polygon persistence/editing, overlay toggles/layering/
opacity, SPC MD fields and official text, CPC product/layer coverage, and NHC/
JTWC cone/track/radii/text product handling with no synthetic geometry.