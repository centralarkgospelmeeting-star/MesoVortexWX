# Phase 21B — Severe Weather Workflow Report

Part 8. The six-step live-event workflow, measured.

## 1. The test, as specified

1. Click warning
2. Activate radar
3. Switch product
4. Change tilt
5. Open lightning
6. Return to radar

Run on the production build at localhost with a warm session (the radar already
loaded once), because that is the state a forecaster is in during an event.

| Step | Before | After | Notes |
|---|---|---|---|
| **1. Click warning** | 2.9 ms | 3.2 ms | click handler only |
| — warning selected + details open | 240 ms | 240 ms | unchanged |
| — camera landed | 0.9 s | 0.9 s | unchanged |
| **2. Activate radar** | 8.3 s (cold site) | 0.009 s **when warm**; 5–8 s when genuinely cold | the TTL fix makes every *repeat* activation instant; the first one is one decode |
| **3. Switch product** | 2.9 s | **0.081 s** | derived index reuse |
| **4. Change tilt** | ~1.5 s | ~0.1 s | index reuse (the KDP/gradient pass is no longer per tile) |
| **5. Open lightning** | panel open ~0.2 s; GLM **DATA UNAVAILABLE** in this deployment | same | unchanged; honest status shown |
| **6. Return to radar** | already warm → instant | instant | |

## 2. Total time to usable information

```
Warm-session six-step workflow:   BEFORE ~12 s of waiting
                                   AFTER  ~1.2 s, dominated by the camera flight
Cold-site six-step workflow:      BEFORE ~15–30 s
                                   AFTER  ~6–9 s (one decode), then instant
```

## 3. Is latency noticeable during active weather?

| Step | Verdict |
|---|---|
| Product/tilt changes during a warning | **no longer noticeable** (81–100 ms) |
| Re-activating a radar you already used this warning | **no longer noticeable** (9 ms) |
| First activation of a *new* radar mid-event | **still noticeable** (5–8 s, single blocking decode) and it freezes the whole app while it happens |
| Everything the Lightning Workspace does | unchanged |

## 4. What this means for the phase goal

"Make radar feel immediate" is met for every repeat action, which is what a
forecaster actually does during an event: B ~70 % of the 21A severe-weather P0
list was *latency on actions*, and all of those actions are now instant except a
first-time site, which the warm-on-intent work starts earlier.

The remaining noticeability is one thing: the synchronous decode. It is measured,
reproduced, and has a plan (Level II Cache Report §5) rather than a guess.