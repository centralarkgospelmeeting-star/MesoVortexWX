# Phase 25A Sounding Usability Report

## Feedback addressed
"Data may be real, but confidence remains low." Focus: meteorologist
trust at the moment of reading — Skew-T presentation, forecast-sounding
presentation, point-sounding workflow.

## Audit (what a forecaster sees today)
- Provenance line was present (source, station+distance, valid time,
  model/run, point) and missing data stays `DATA UNAVAILABLE` — good.
- But the *trust class* required reading that small text: nothing next
  to the Observed/Forecast toggle said "forecast ≠ SPC analysis", and
  nothing quantified observed representativeness (station distance was
  buried in the provenance line).
- Workflow (Phase 25 review): open panel → Pick point → click map →
  Skew-T + hodograph + diagnostics rebuild in place. Mechanics were
  already low-friction; confidence cues were the gap.

## Fix (implemented, `components/sounding/AtmosphericAnalysisPanel.tsx`)
Persistent in-panel trust chip directly under the provenance, colored
by class:
- **Forecast:** cyan chip — *"Forecast = {model} model profile — not an
  SPC operational analysis. Treat CAPE/SRH/STP as model guidance; prefer
  Observed RAOB for decisions."* (`data-sounding-trust="forecast-model"`)
- **Observed:** emerald chip — *"Observed RAOB — real balloon profile,
  {N} km from your point (representativeness decreases with distance)."*
  (`data-sounding-trust="observed-raob"`)

No data, physics, or workflow changes: same real RAOB/model sources,
same indices, same pick-point flow. The chip only makes the existing
provenance impossible to miss at decision time.

## Verification
- Contract in `scripts/test-phase25a-user-feedback.mjs` (both chips +
  SPC/representativeness wording).
- Existing Phase 24C/25 sounding tests still pass (provenance,
  pick-point, LI sign, forecast wind units unchanged).

## Residual confidence limits (unchanged, documented in Phase 25)
Forecast profiles remain Open-Meteo model data (not SPC SFCOA/RAP);
SRH/STP/SCP/storm-motion are PARTIAL vs SPC effective-layer methods;
deep-stable CIN magnitudes can look extreme. The chip now states the
first two limits where the user reads the numbers.
