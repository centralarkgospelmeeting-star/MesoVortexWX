# Phase 22 — Verification

Environment: `main` branch, Node 20.20.2, `npm run build` + `npm start` at
`http://localhost:3000`, Chrome headless (CDP port 9222, 1440×900). All
measurements dated 2026-12-10.

## Commands

| Command | Result |
| --- | --- |
| `npm run typecheck` (`tsc --noEmit`) | pass, 0 errors |
| `npm run test:verify` | pass, 52 suites, ending with the Phase 22 chains |
| `npm run build` | pass, `/api/radar/availability` present in the build output |

Phase 22 suites appended to `test:verify`:

```
node scripts/test-phase22-performance.mjs && node scripts/test-phase22-failure-states.mjs
```

Output:

```
Phase 22 performance contract: 12 checks passed
Phase 22 failure-state contract: 13 checks passed
```

## What the contract suites enforce

`scripts/test-phase22-performance.mjs` (12 checks)

1. worker emits per-sweep elevation + moment counts (packed and transferred);
2. `bestElevation` uses the packed summary and materialises only the chosen
   sweep, with the synchronous fallback preserved;
3. one cached `PackedRadial` wrapper per radial index;
4. nested RAD Nyquist preserved on the worker path;
5. storm analysis uses `fetchLevel2Frame`, no `new Level2Radar`, no direct S3 listing;
6. explicit yields between sweeps;
7. analysis cached by `site|scanTime` with an honest scan age;
8. MesoAI calls `buildStormAnalysis` directly (no self-fetch);
9. 8 s negative cache consulted by both lookups;
10. tile response reports index/download/decode/render;
11. availability warm mode resolves the real volume;
12. both suites registered in `test:verify`.

`scripts/test-phase22-failure-states.mjs` (13 checks)

1. `describeRadarFailure` names 502, 503, 404 and unknown statuses with actions;
2. all HTTP failures ≥ 400 and status-less network failures schedule an error;
3. the map probes `/api/radar/availability` and replaces the guess with the
   measured reason + action;
4. tile `problem()` responses carry an `action`;
5. availability distinguishes upstream failure from a missing moment;
6. the availability probe is addressed with a Level II moment
   (`level2MomentForProduct`), shared with the frames route;
7. FastScan completes on a real arrival guarded by the active tile template;
8. tower-pill hover, workspace open and pane activation warm real data only;
9. warming fabricates nothing;
10. remaining frames/network failure paths state the next step;
11. storm analysis is async and yields;
12. both Phase 22 suites registered.

## Screenshots (`docs/screenshots/phase22/`)

| File | Shows |
| --- | --- |
| `01-cold-site-loading.png` | cold site: `LOADING LZK RADAR - First scan fetch …` + honest lightning unavailable |
| `02-radar-live.png` | settled radar frame, 6 tiles drawn, no loading chip |
| `03-active-alerts.png` | warning list, 384 alerts |
| `04-warning-jump.png` | warning click → camera on warning + `LOADING DGX RADAR` chip |
| `05-product-drawer.png` | expanded radar controls |
| `06-velocity-product.png` | Super-Resolution Velocity at 0.5°, availability labels |
| `07-tilt-0.9.png` | 0.9° tilt selected |
| `08-lightning-workspace.png` | GLM feed `DATA UNAVAILABLE` (not zeros) |
| `09-mesoai-panel.png` | MesoAI panel opening, "Reading verified sources…" |
| `10-mesoai-analysis.png` | MesoAI result: couplet screening concern, 3 detections, sources + caveats |
| `11-failure-502.png` | simulated upstream 502 banner with reason + recommended action |

## Measured highlights (full analysis in the eight phase reports)

- Cold tile: 6.52 s = index 307 ms + download 683 ms + decode 5,109 ms + render 420 ms
  (`docs/phase22-cold-site-latency.md`).
- Warm tile 4.2 ms; product switch on a warm volume 334 ms; availability 6.8 ms.
- Storm analysis: no duplicate download/decode; 5.16 s of yielded analysis;
  same-scan repeat 8.5 ms; 17 event-loop ticks during a 4.7 s analysis.
- Simulated 502: explicit `RADAR UNAVAILABLE` banner with retry/site advice.

## Known limitations carried forward

- Analysis CPU is scheduled around yields but not moved to a worker; a cold
  MesoAI storm request is ~12–17 s.
- Lightning (GLM) feed remains unavailable in this environment.
- Live-only: no archive/loop playback.
- Browser timings in the workflow report are upper bounds on headless software GL.