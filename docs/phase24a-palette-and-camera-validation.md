# Phase 24A — Palette and Camera Feasibility (P1)

## 1. Custom palette system

| Capability | Class | Evidence |
| --- | --- | --- |
| Built-in palette selection | **WORKING** | 4 tables (NWS reflectivity, BR reflectivity, Velocity, CC polarimetric) |
| Per-product palettes | **WORKING** | `TILE_PALETTES[].appliesTo` family; server enforces it through `resolvePaletteForProduct` (a reflectivity table can never reach a velocity render, and vice versa) — `lib/radar/tile-palettes.ts` |
| Server application | **WORKING** | `X-MesoVortex-Palette` header on `/api/radar/level2-tile`; the Level II renderer and the IEM re-colour path both use the selected table |
| Palette preview | **WORKING** | swatch bars per table in the Radar Workspace color-tables section (50 swatch elements in the measured DOM) plus a gradient preview for the imported table |
| Legacy raster honesty | **WORKING** | the workspace states "Legacy raster palette: the upstream tiles carry their own colors…" where a table cannot apply |
| Import `.pal` | **PARTIAL** | `parsePal` + preview + status text work; the render pipeline is unchanged — the UI itself says "Rendering uses the existing verified palette pipeline; custom palette mapping is not yet applied to raster tiles." |
| Export `.pal` | **WORKING** | exports the selected table as a `.pal` file |
| Local palette **folder** loading | **UNAVAILABLE** | no `public/palettes` (or equivalent) directory is scanned; the only local pathway is the manual file picker |

Evidence: `docs/screenshots/phase24a/03-radar-workspace-palettes.png`; radar
workspace section measured with `radioCount: 4`, `swatchCount: 50`,
`hasImport: true`, `hasExport: true`.

Recommendation order: (a) apply imported palettes to Level II tiles (send the
stops with the request or resolve the imported palette to a stable id server
side), (b) a local palette folder that the workspace lists alongside the built-ins,
(c) keep the "not applied" notice until (a) is done — the honesty is right.

## 2. Camera integration feasibility — **UNAVAILABLE**

Registry entry `live-cameras` in `lib/data-sources.ts` is `NOT_IMPLEMENTED`:

| Source family | Status | Feasibility note |
| --- | --- | --- |
| DOT traffic cameras | **UNAVAILABLE** | state DOT camera APIs are per-state, mostly unauthenticated images with no documented tile/polygon service; a verified layer would need a per-state capability matrix |
| Weather cameras | **UNAVAILABLE** | ALERTCalifornia / USGS / AshCam feeds are image URLs owned by each operator; hot-linking them violates the credit terms the registry records |
| Traffic | **UNAVAILABLE** | no verified public traffic-speed layer found with terms compatible with this app's no-fabrication rule |

Nothing was wired, and nothing is claimed: the registry says `NOT_IMPLEMENTED`
with the owner list, and no map layer exists. A correct implementation requires a
per-source capability review (URL, terms, hotlink permission, refresh cadence)
before any layer is added — which is why this stays UNAVAILABLE rather than PARTIAL.