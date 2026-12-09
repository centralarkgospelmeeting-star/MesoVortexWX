# Phase 18E — Workstation Usability Report

## Method

Five workflows from the brief were walked as an operator: from an idle
workstation to a completed comparison, counting the steps and the places where
the workflow stalls or requires knowledge the UI does not provide. Counts are
for the live app at the time of audit.

## Workflow walkthroughs

### 1. Velocity + Reflectivity comparison
**Now expressible.** Enter Expert Mode, click the left pane, pick `super_res_vel`
in the control bar, click the right pane, pick `super_res_ref`. The camera is
already linked, so both panes stay framed on the same storm.

*Before Phase 18E this was impossible* — both radar panes always showed the
same global product.

Friction remaining: the operator must know that **clicking a pane is what moves
the control bar to it**. The focus ring shows the answer, but there is no
instruction anywhere in the UI.

### 2. Radar + Satellite comparison
**Expressible**, and the easiest of the five: Expert Mode defaults to
Radar | Satellite, and each pane now carries its own satellite selection.

### 3. Radar + CAPE comparison
**Expressible.** Expert Mode, set one pane to Models, click it, then pick CAPE.
Each pane carries its own model and field, and the pane badge renders that
pane's own field.

Friction: the model field picker lives in the sidebar, and with the third pane
unused (Triple Mode) the operator is working with two panes while a third is one
click away.

### 4. Lightning + Radar comparison
**Now works, but only when a GLM interpreter is deployed.** The lightning layer
renders measured flash points plus a measured density layer, and the radar
renders independently. In this deployment both were verified live.

Friction: before Phase 18E the operator could not tell the difference between
"no storms" and "the GLM runtime is missing". That ambiguity is now removed by
the status chip.

### 5. Cross-section analysis
**Now respects what the operator is looking at.** Select the product, choose
XSEC, click A, drag to B (the banner shows the live length and bearing), click.
The modal shows the sampled product, the measured gates, the sweep nearest the
selected tilt and the height caveat.

Friction: XSEC is disabled in Expert and Quad mode, so it cannot be combined
with a comparison pane — an operator who wants XSEC must leave multi-pane first.

## Top 10 workflow problems

| Rank | Severity | Problem | Status after Phase 18E |
|---|---|---|---|
| 1 | **P0** | Radar site and tilt were workstation globals — a multi-pane comparison always showed the same product at the same tilt. | **FIXED** — per-pane product, tilt, site, satellite and model |
| 2 | **P0** | XSEC ignored the selected product and always returned reflectivity. | **FIXED** — all six Level II moments sampled |
| 3 | **P0** | Lightning unavailability was invisible; an empty layer looked like "no storms". | **FIXED** — status chip with the route's own reason |
| 4 | **P1** | No flash density or active-area view: 4 000 flashes looked like 4 000 identical dots. | **FIXED** — measured 0.1° density layer, radius/color scaled by count |
| 5 | **P1** | Pane focus was implicit: the control bar silently followed the left pane, so "the control I moved didn't change the pane I wanted". | **FIXED** — click to focus with a visible ring |
| 6 | **P1** | GLM flash area was labelled km² but published in m² (10⁶ error), so any density work built on it was wrong. | **FIXED** — verified against real data and converted |
| 7 | **P1** | XSEC had no pre-run validation: an invalid transect failed only after a Level II download. | **FIXED** — local length/range/site validation before the request |
| 8 | **P1** | XSEC gave no feedback while drawing: two clicks, no markers, no length. | **FIXED** — A/B markers, labels, live length and bearing |
| 9 | **P2** | Extent density is computed by the API but never displayed, so the operator cannot see the storm's footprint. | **OPEN** — reported, not drawn (would need a deliberate "this is not a warning area" decision) |
| 10 | **P2** | Camera sync does not carry projection or pitch, and uses `jumpTo` which cancels sibling `flyTo`. | **OPEN** — Phase 18D step 4, deliberately not chained into this phase |

### Also noted, below the top 10

| Severity | Problem |
|---|---|
| P2 | XSEC's vertical axis auto-scales per transect, so two cross sections cannot be height-compared |
| P2 | XSEC samples one radial per column at 1.1° azimuth tolerance, so the transect is a sampling, not a volume |
| P2 | `hasSatellitePane`/`hasModelsPane` ignore `thirdPane`, so triple-mode workspace panel gating can be wrong |
| P2 | Quad mode still declares `modelId`/`modelField` per pane and never reads them |
| P2 | Quad product changes still bypass the tilt reset (Phase 18B P1-15) |
| P2 | The map opens at CONUS rather than the selected radar |
| P2 | GLM is GOES-East only |

## Verification

- `npm run typecheck` — PASS
- `node scripts/test-phase18e-advanced-radar-tools.mjs` — PASS
- `npm run test:verify` — PASS — 45 scripts
- `npm run build` — PASS
- Screenshots: `phase18e-01-lightning-density-working.png`,
  `phase18e-02-lightning-honest-status.png`,
  `phase18e-03-xsec-transect-selection.png`,
  `phase18e-04-xsec-velocity-modal.png`

Screenshots for expert-mode pane independence are **not** included: the headless
software renderer used for this phase cannot open a WebGL context for two
simultaneous maps, so the captured frames were blank. That is a limitation of
the capture environment, not of the feature; the independence contracts are
asserted in `scripts/test-phase18e-advanced-radar-tools.mjs`.
## Verification summary

| Deliverable | File |
|---|---|
| XSEC Restoration Report | `docs/phase18e-xsec-restoration-report.md` |
| Expert Mode Report | `docs/phase18e-expert-mode-report.md` |
| Lightning Verification Report | `docs/phase18e-lightning-verification-report.md` |
| 3D Radar Evaluation Report | `docs/phase18e-3d-radar-evaluation-report.md` |
| Workstation Usability Report | this file |
| Screenshots | `docs/phase18e-screenshots/` |
| Verification | `npm run typecheck`, `npm run test:verify` (45 suites), `npm run build` — all PASS |
