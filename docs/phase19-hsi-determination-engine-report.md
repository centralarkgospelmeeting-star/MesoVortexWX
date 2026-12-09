# Phase 19 HSI Deterministic Engine Report

## Scope

Phase 19 asks for an explainable hazard engine over five categories, returning
score, confidence, trend, reasons and a category breakdown, with no AI, no
machine learning, no EF prediction, **no event-name recognition**, and identical
inputs always producing identical outputs.

The engine (`lib/hazard-severity.ts`) already delivered the five categories and
the five return values. Phase 19 closed the one remaining gap against the brief:
the official category classified hazards by **recognizing words in alert prose**
— headlines, descriptions and serialized CAP parameters — to decide whether an
alert was a "Tornado Emergency", "PDS", "confirmed" or "destructive".

## What was wrong

`officialScore()` built a lowercase blob from `alert.event + alert.severity +
alert.headline + alert.description + JSON.stringify(alert.parameters)` and then
regex-matched it:

```
/tornado emergency|catastrophic/          → emergency tier (30 points)
/pds|particularly dangerous situation/     → PDS tier       (24 points)
/confirmed/                                → confirmed tier (20 points)
/destructive/                              → destructive tier (14 points)
```

That is event-name recognition: the score depended on the wording of an NWS
headline, not on the structured fields NWS published. It also meant the same
structured alert could score 16 or 30 points depending on how its text was
phrased.

## What replaced it

Two structured lookups, both exported and both assertion-tested:

| Symbol | Purpose |
|---|---|
| `HSI_CAP_EVENT_CODES` | Fixed table of 10 official CAP event codes with family, product, tier, points and label |
| `hsiCapEventFor(event)` | Exact (case-insensitive, whole-string) resolution to a code; **null** for anything else |
| `hsiSeverityRank(severity)` | Structured escalation from the CAP `severity` field only (`Extreme` 3 / `Severe` 2 / `Moderate` 1 / `Unknown` 0) |

The table:

| CAP event code | Family | Points | Label |
|---|---|---|---|
| Tornado Emergency | tornado | 30 | Tornado Emergency |
| PDS Tornado Warning | tornado | 24 | PDS Tornado Warning |
| Tornado Warning | tornado | 16 | Tornado Warning |
| Tornado Watch | tornado | 6 | Tornado Watch |
| Destructive Severe Thunderstorm Warning | severe | 14 | Destructive Severe Thunderstorm Warning |
| Severe Thunderstorm Warning | severe | 8 | Severe Thunderstorm Warning |
| Severe Thunderstorm Watch | severe | 4 | Severe Thunderstorm Watch |
| Flash Flood Emergency | flood | 14 | Flash Flood Emergency |
| Flash Flood Warning | flood | 8 | Flash Flood Warning |
| Flash Flood Watch | flood | 3 | Flash Flood Watch |

Behavior changes, all deliberate:

1. **Tier comes from an exact code.** `Tornado Emergency` is a distinct CAP
   event, so it is matched as a code, not inferred from prose.
2. **Escalation uses `severity` only.** A `Tornado Warning` with structured
   `severity: Extreme` escalates to its family's top tier — the same escalation
   the old prose path produced, but from a structured field.
3. **Unrecognized codes score as "Other NWS warning" (3 points)** rather than
   being guessed from substrings.
4. **The factor label names the code that actually matched**, so the explanation
   always quotes what NWS published.

## Verification — measured

| Check | Result |
|---|---|
| Prose cannot move the score | A `Tornado Warning` whose headline claims "TORNADO EMERGENCY CONFIRMED CATASTROPHIC DESTRUCTIVE PDS" scores **identically** to the same alert with no prose (official 16, score 2) |
| Structured escalation works | `severity: Extreme` escalates to 30 points labeled `Tornado Emergency` |
| Fuzzy matching rejected | `'Tornado Emergency!!!'`, `'A Tornado Warning'`, `'Tornado Warning and Flood Warning'`, `'Severe Thunderstorm Warning (Pulaski County)'` all resolve to `null` |
| Unknown codes stay ordinary | `Blizzard Warning` → "Other NWS warning", 3 points |
| Determinism | 50 identical runs → 1 unique result |
| No free-text scraping | `alertText`, `.headline`, `.description`, and `JSON.stringify(alert.parameters)` all removed from the source |
| No regex on event strings | `test(alert.event)` patterns removed |
| Existing calibration unchanged | `scripts/test-hsi.mjs` passes with **zero fixture edits** — every score, band, bound and trend assertion still holds |

The last row is the important one: removing the recognition did not move a
single calibrated number. The old path and the new path produce identical
scores for identical structured inputs, because the prose was never the source
of a structured difference in the fixtures.

## Return contract (unchanged, verified)

`calculateHsi()` returns score, level, band, bandLabel, confidence,
confidenceScore, confidenceDetail, trend, trendDetails (15/30/60-minute
windows), reasons, contributors, factors, subscores, the named category outputs
(`environmentScore`, `radarScore`, `reportScore`, `officialScore`, `impactScore`),
dataCompleteness, summary, sourceCount and areaCount.

Category weights remain fixed and never renormalized: environment 0.30, radar
0.30, reports 0.20, official 0.10, impact 0.10.

## Constraints held

| Requirement | Status |
|---|---|
| Environment / Radar / Reports / Official Signals / Population Impact | ✅ all five scored |
| Score / Confidence / Trend / Reasons / Category Breakdown | ✅ all returned |
| No AI, no machine learning | ✅ no `Math.random`, no learned weights, fixed tables only |
| No EF prediction | ✅ no EF output anywhere |
| No event-name recognition | ✅ **fixed in this phase** |
| Same inputs → same outputs | ✅ verified 50× |
| No network access | ✅ `fetch(` absent; data-URL test harnesses still load the module |

## Files

| File | Change |
|---|---|
| `lib/hazard-severity.ts` | CAP event-code table, severity ranking, `officialScore` rewritten to use both; free-text scraping removed |
| `scripts/test-phase19-hsi-engine.mjs` | New: 6 sections — recognition removal, taxonomy, prose immunity, determinism, return contract, calibration guard |
| `package.json` | `test:verify` includes the new suite |

## Verification

- `npm run typecheck` — PASS
- `npm run test:verify` — PASS — **46** suites (was 45)
- `npm run build` — PASS