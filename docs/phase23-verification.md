# Phase 23 — Verification

Phase 23 is an audit phase: no product code was changed. Verification therefore
means (a) the build and contract chain are still green after Phase 22, and (b)
every claim in the twelve reports is traceable to a measurement or a screenshot.

## Commands

| Command | Result |
| --- | --- |
| `npm run typecheck` (`tsc --noEmit`) | pass, 0 errors |
| `npm run test:verify` | pass, 52 suites including the Phase 22 chains |
| `npm run build` | pass |

## How the audit evidence was produced

- **API probe** (`/tmp/opencode/p23-api.mjs`): one GET per operational feed with
  status, latency and the app's own availability/reason payload. Results are
  tabulated in `phase23-workflow-timing.md` and quoted per audit.
- **Browser workflow** (headless Chrome, CDP port 9222, 1440×900, production
  build at `http://localhost:3000`): every timing is measured from a real DOM
  state, camera state or tile network event — never from a timer. Marks are
  recorded in `/tmp/opencode/p23-marks.json` and `p23-marks2.json`.
- **Failure demonstration** from Phase 22 remains available: a tile route
  fulfilled with 502 produces the reason + action banner.

## Screenshots (`docs/screenshots/phase23/`)

| File | Shows |
| --- | --- |
| `00-boot.png` | cold boot with radar ingest chip |
| `01-radar-live.png` | settled radar frame |
| `02-active-alerts.png` | alert rail, 395 alerts |
| `03-warning-jump.png` | warning click → radar on the warning + `LOADING DGX RADAR` |
| `04-radar-switch.png` | site switched through search |
| `05-velocity-product.png` | Super-Resolution Velocity |
| `06-cc-product.png` | Correlation Coefficient; SRV labelled PARTIAL |
| `07-lightning-workspace.png` | GLM feed `DATA UNAVAILABLE` (not zeros) |
| `08-mesoai-analysis.png` | MesoAI result: couplet screening, screening-only labels, sources + caveats |
| `10-outlooks.png` | Outlooks surface with SPC product |
| `11-tropical.png` | Tropical workspace |
| `13-storm-reports.png` | storm reports surface (no reports in feed) |
| `16-hsi-panel.png` | HSI rail panel with subscores and `DATA INCOMPLETE` |
| `17-hsi-dashboard-full.png` | HSI dashboard: loading inputs, 4/5 settled, confidence LOW |
| `18-xsec-draw-mode.png` | cross-section draw mode with no on-screen instruction |
| `21-forecaster-workspace.png` | forecaster workspace: `NO SOUNDING PROFILE`, `NO WIND PROFILE`, indices `DATA UNAVAILABLE` |
| `22-surface-observations.png` | surface observation workspace, 1,106/1,106 plotted |
| `23-broadcast-mode.png` | broadcast toolbar + honest on-screen unavailability labels |
| `24-radar-return.png` | return to radar after expert/broadcast excursion |

## Deliverables

1. `phase23-severe-weather-audit.md` 2. `phase23-tornado-audit.md`
3. `phase23-flash-flood-audit.md` 4. `phase23-tropical-audit.md`
5. `phase23-winter-audit.md` 6. `phase23-storm-chaser-audit.md`
7. `phase23-broadcast-audit.md` 8. `phase23-forecaster-audit.md`
9. `phase23-workflow-timing.md` 10. `phase23-friction-report.md`
11. `phase23-operational-trust-report.md` 12. `phase23-readiness-scorecard.md`
13. Screenshots (above) 14. This verification document.

## Limitations of the audit itself

- One day, one environment: the live feeds that day had 3 warning polygons,
  0 LSRs and 0 watches, so multi-warning outbreak behaviour is inferred from
  path structure, not measured.
- Headless software-GL inflates browser timings relative to a GPU client; the
  API probe is the renderer-independent reference.
- Frictions F1–F4 are environment/feed gaps and F5–F17 are interaction gaps;
  no fixes were attempted in this phase by design.