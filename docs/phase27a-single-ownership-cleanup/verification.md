# Phase 27A Verification (Single Ownership Cleanup)

## Commands (fresh for this commit)

- `npm run typecheck` — **PASS**
- `npm run test:verify` — **PASS** (exit 0), incl.
  `Phase 27A single ownership: 6 checks passed` and all prior suites.
  Intentional contract updates:
  `test-phase18c` (card palette selector → owner-status assertion),
  `test-phase24c` (Settings palette wording → status/deep-link assertion).
- `npm run build` — **PASS**; production server restarted from this
  build on :3000 afterwards.

## Live verification (prod browser, this build)

- **Palette**: main card (expanded) shows status chip
  "NWS · Palettes…" (`data-palette-owner-status`); no palette
  `<select>` remains in card or Settings
  (`anyNwsSelectVisible: false`); Radar Workspace Color Tables is the
  sole editor (unchanged controls verified by contract).
- **Fast Scan**: card shows "Fast Scan: OFF · Settings…"
  (`data-fastscan-owner-status`); toggle lives only in Radar
  Workspace → Display.
- **Model**: card Models-mode renders status + "Change model…"
  deep link (`data-model-owner-status`, contract-tested); Models
  panel selects unchanged as owner.
- **Sounding entry**: ☰ → "Point Sounding — Skew-T + Hodograph"
  (`data-menu-sounding`) clicked live → Atmospheric Analysis panel
  opens at map center with Observed RAOB trust chip
  ("224 km from your point…"), no Expert mode forced.
- Browser console: **zero React/hydration errors**.

## Changes in this commit

- `components/WeatherWiseRadarCard.tsx`: palette/FastScan/model become
  status + deep links (`onOpenWorkspaceSection`, `onOpenModelControls`);
  former editor props removed.
- `app/page.tsx`: both card usages rewired to deep links (embedded:
  reveal section; main: open workspace at section / open Models
  panel); Settings palette select+import replaced by status +
  deep link; menu Point Sounding entry added.
- `scripts/test-phase27a-single-ownership.mjs` (+ wiring), two contract
  updates, reports in this folder.
- No new products/models/AI/workspaces/menus.
