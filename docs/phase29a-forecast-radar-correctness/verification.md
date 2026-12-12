# Phase 29A Verification (Forecast and Radar Correctness)

## Commands (fresh for this commit)

- `npm run typecheck` — **PASS**
- `npm run test:verify` — **PASS** (exit 0), incl.
  `Phase 29A forecast/radar correctness: 8 checks passed` and all prior
  suites. Intentional contract updates: `test-phase21-workstation`
  (workspace widths 30rem→28rem, Radar+Lightning parity kept),
  `test-phase18d`/`test-phase4d`/`test-phase27-map-first` from the
  preceding overlay/palette phases as already recorded there.
- `npm run build` — **PASS**; production server restarted from this
  build on :3000.

## Live/API verification (this build)

- **Palette**: KLZK sr_ref tile base 24,440B vs custom-pink 9,130B
  (different bytes); sr_vel base 49,544B vs custom 8,990B — custom
  stops visibly applied (previously byte-identical).
- **Legacy frames restored**: `product=ref` → HTTP 200, 12-frame
  verified loop; `product=vel` → HTTP 200. (Was HTTP 500 RangeError.)
- **Tilts**: sr_ref KLZK tilts 0.5/0.9/1.3/1.8/2.4 all HTTP 200,
  distinct bytes per tilt.
- **Max Reflectivity**: browser product switch → REF frames fetched,
  derived canvas, no tile error (WORKING, derived-by-design).
- **NROT**: frames now return the honest UNAVAILABLE capability
  reason via the new `norm_vel` alias (was "Unknown radar product").
- **Skew-T**: screenshot shows sloped isotherm grid + log-P spacing +
  temp/dew traces + amber parcel path.
- **Overlay memory**: Radar warnings OFF → Satellite ON → back to
  Radar: OFF restored (verified live in browser).
- **Panel size**: Radar Workspace width at 510px viewport
  494px (97%) → **384px (75%)**; Lightning Workspace trimmed to match.

## Changes in this commit

- `lib/radar/level2-polar.ts` — custom palette preservation + application
  (sr_ref/sr_vel/cc/zdr/sw/phi/kdp/gate/min_cc), `isCustomPalette`.
- `lib/radar/iem-scan-time.ts` — internal impls with explicit `now`
  (recursion/500 fix for legacy REF/VEL frames).
- `lib/radar/capability-matrix.ts` — `norm_vel` → `nrot` alias.
- `components/sounding/AtmosphericAnalysisPanel.tsx` — true log-P +
  skewed isotherms with temperature labels.
- `app/page.tsx` — per-workspace overlay memory snapshots.
- `components/RadarWorkspace.tsx` + `components/LightningWorkspace.tsx`
  — panel width caps (24rem base / 28rem sm+).
- `scripts/test-phase29a-correctness.mjs` (+ wiring), contract updates,
  reports in this folder. No new products/datasets/AI.
