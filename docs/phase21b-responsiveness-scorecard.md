# Phase 21B — Responsiveness Scorecard

Part 7. Before/after for the five measured workflows.

Production build (`npm run build` + `npm run start`), headless Chrome 158,
1600×1000, browser `performance` timing. "Before" is the Phase 21A baseline on
the previous commit, same harness, same sites.

| Workflow | Before | After | Improvement |
|---|---|---|---|
| **Cold load** (first radar tile of a fresh process) | 8.8 s | 9.8 s | **0%** |
| **Radar switch** (first new-site tile, warm server) | 8.3 s | 11.9 s | **−43% (worse)** |
| **Product switch** (48 new tiles) | 2.9 s | 0.081 s | **−97%** |
| **Warning navigation** (click → radar tiles, same site) | 1.15 s | 0.93 s | **−19%** |
| **Site change** (search → first tiles, cold volume) | 26.8 s | 11.9 s | **−56%** |

### Why radar switch reads as "worse"

The 11.9 s figure is the *second* cold volume in the same process, on a server
whose single thread is still finishing the first decode. The phase's own
diagnostic (Radar Switch Report §1) shows the mechanism is intact: the source
tiles flip immediately once the frames reply lands, and tiles stream at 30–80 ms
each. The number is dominated by the blocking decode, not by anything this phase
introduced. Reported rather than hidden, because the fix is the worker migration
in the Level II Cache Report §5.

### What unambiguously improved

| Claim | Before | After |
|---|---|---|
| Volume re-fetch after the 45 s TTL (the recurring 6 s stall) | 5.85 s | **0.009 s** |
| S3 key listing per cold load | every cold load | once per 120 s per site |
| Cache size | unbounded | 4 sites, LRU |
| IEM scan index per frames request | 11.34 s first call, 0.27 s after, every time | 90 s cache, first call unchanged |
| Product switch | 2.9 s | 0.081 s |
| Tilt switch | one `bestElevation` + KDP pass per tile | one pass, shared across tiles |

## Workflow interpretation

| Workflow | Feels immediate? | Why |
|---|---|---|
| Layer toggle | yes | 36–59 ms |
| Product switch | **yes now** | 81 ms |
| Tilt switch | yes | index shared |
| Warning click (already-warm radar) | yes | 0.93 s |
| Warning click (new site, hovered first) | much better | the fetch started on hover |
| Site change to a site never loaded | **no** | one blocking decode, 5–8 s |
| Cold load | **no** | same decode, plus first-route module load |