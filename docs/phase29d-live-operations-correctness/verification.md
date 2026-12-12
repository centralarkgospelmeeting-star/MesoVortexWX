# Phase 29D Verification (Live Operations Correctness)

## Commands (fresh for this commit)

- `npm run typecheck` — **PASS**
- `npm run test:verify` — **PASS** (exit 0), incl.
  `Phase 29D live operations: 5 checks passed` and all prior suites.
- `npm run build` — **PASS**; production server restarted from this
  build on :3000.

## Multi-site radar matrix (API, this phase)

| Site | Base REF | Base VEL | SR REF | SR VEL |
|---|---|---|---|---|
| KLZK | ✓ frames+loop | ✓ | ✓ tile 22K | ✓ tile 50K |
| KJGX | ✓ | ✓ | ✓ | ✓ (moment present this volume; earlier 502 was absence at that time) |
| KTLX | ✓ | ✓ | ✓ | ✓ |
| KFFC | ✓ | ✓ | ✓ | ✓ |
| KLOT | ✓ | ✓ | ✓ (tilts 0.5/1.3/2.4 200) | ✓ |
| TOKC (TDWR) | ✓ TZL | ✓ TV0 | honestly UNAVAILABLE | honestly UNAVAILABLE |

## Live verification (prod browser, this build)

- **Panel exclusivity**: Radar Workspace open → ☰ Surface
  observations → workspace closed, Surface panel open (no stacking).
  Reverse direction covered by the symmetric effect.
- **Overlay memory**: Radar OFF → Outlooks ON → Radar OFF restored;
  Outlooks ON still restored after full reload (localStorage).
- **Observations**: Surface panel 1090/1090 plotted; MESONET stations
  live with obs text (Wellman, Newell).
- Zero React/hydration errors in console.

## Changes in this commit

- `app/page.tsx`: openPanel ↔ Radar Workspace mutual exclusivity +
  Escape closes workspace (stack-manager completion).
- `scripts/test-phase29d-live-operations.mjs` (+ wiring), report in
  this folder.
- Verification-only phase for products/overlays/observations (no
  product defects found beyond the stacking fix); no new products,
  datasets, or AI.
