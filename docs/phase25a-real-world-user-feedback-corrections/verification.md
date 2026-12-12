# Phase 25A Verification (Real-World User Feedback Corrections)

## Commands (run fresh for this commit)

- `npm run typecheck` — **PASS**
- `npm run test:verify` — **PASS** (exit 0), incl.
  `Phase 25A user feedback corrections: 9 checks passed` and the prior
  suites (Phase 25 polish 9, blank-screen guard 5, Phase 25 trust 9,
  24B/24C 8+8, full chain).
- `npm run build` — **PASS**

## Browser verification (prod :3000, fresh server from this build)

- Page renders; **zero React/hydration errors** in console (only
  unrelated upstream resource 404/502 polls from data feeds).
- **Auto-radar indicator present**: `[data-auto-radar-mode]` renders
  `RADAR · MANUAL` in this test profile (autoRadar off, not locked),
  in the always-visible top bar.
- **Performance**: baseline measure (pre-fix, warm): frames response
  ended 569 ms but first Level II tile ended 11,541 ms — the delay was
  the map `load` gate, not the network/decode. Post-fix (cold server +
  contended test browser): RadarMap frames fetch started at
  style-ready (~9.2 s, dominated by cold bundle/map startup in that
  environment) and cold SR tiles took ~4 s decode server-side. The fix
  removes the load gate structurally; no clean A/B wall-clock claim is
  made across cold vs warm runs. The Level II-specific loading
  explanation is in the ingest chip code path (contract-tested).

## Server state

Pre-existing :3000 process stopped; fresh `next start` started from the
new build (required after every rebuild). Post-restart: `GET /` 200,
all referenced chunks 200 (checked for the previous build; same
procedure — server restarted from the just-built output).

## Changes in this commit

- `app/page.tsx`: AUTO/LOCKED/MANUAL top-bar indicator; palette
  equivalent-groups (ref↔super_res_ref, vel group incl. norm_vel),
  velocity default `'vel'`; `norm_vel` velocity family.
- `components/RadarMap.tsx`: radar fetch starts on `style.load`
  (once-guarded, `load` fallback retained); Level II first-load
  explanation text.
- `components/sounding/AtmosphericAnalysisPanel.tsx`: observed/forecast
  trust chip.
- `scripts/test-phase25a-user-feedback.mjs` (+ `package.json` wiring),
  reports in this folder.
- No new products/datasets/AI/3D; base-product upstream-fixed palette
  behavior unchanged and documented (cannot be recolored honestly).
