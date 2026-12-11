# Phase 24C Canada Radar Feasibility Audit

## Question
Audit Canada radar: coverage, licensing, data availability, performance implications.

## Findings (feasibility)

### Coverage
- Environment and Climate Change Canada (ECCC) operates the Canadian weather radar network (S-band/C-band mix, modernizing to S-band dual-pol). Coverage is strong over populated southern Canada and key corridors; sparse in far north.
- Cross-border operational value is real for northern US users (Great Lakes, ND/MT/WA/NY/ME border areas) where US NEXRAD coverage has gaps.

### Data availability
- Public ECCC MSC GeoMet provides radar layers (WMS/WMTS/geospatial web services) and datamart products. Formats/endpoints differ from US NEXRAD Level II/IEM tile pipeline.
- Not the same as NEXRAD Level II archive/real-time feed used by current `level2-*` pipeline. Integration would require a separate source adapter (tile/WMS or decoded product path) and product mapping.

### Licensing
- ECCC/MSC data is generally available under Canada’s Open Government Licence (OGL-Canada), which permits reuse with attribution. Must include proper attribution and comply with OGL terms. (Confirm per-dataset at implementation time.)

### Performance implications
- If consumed as pre-rendered WMS/WMTS tiles: similar to existing raster tile loads (manageable), but adds another upstream dependency/latency/failure mode.
- If decoded natively (Level II-like): significant new parser/decoder work and CPU/memory cost; not justified without a clear product requirement.
- Cross-border blending/selection would add site-selection complexity (different network ids/metadata).

### Operational value
- **Moderate/High for border regions** (complements NEXRAD gaps).
- **Low for most CONUS-only workflows**.

## Verdict
**FEASIBLE AS A FUTURE RASTER/TILE INTEGRATION (MEDIUM effort), NOT as a drop-in to current NEXRAD Level II path.** Requires: source registry entry, capability status, attribution, separate adapter, and explicit product/coverage UX. No implementation in Phase 24C (per scope).
