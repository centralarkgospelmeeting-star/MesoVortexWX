# Phase 25 Point Sounding Workflow Review

## Workflow evaluated
Click point → Read sounding → Read hodograph → Make forecast decision

## Steps / friction (real UI path)
1. **Click point**: Open Sounding panel (Radar Workspace / analysis tool) → click `Pick point` (`data-sounding-pick-point`) → crosshair cursor appears on map (`toolMode='sounding'`) → click map. `onSoundingPoint` sets `analysisPoint`, disarms pick, keeps panel open. **Friction: low-moderate** (2 clicks + map click; clear affordance).
2. **Read sounding**: Skew-T renders from real fetched levels for selected point. Provenance shown (source, station/model, run/valid time, station distance, point coords). Observed/Forecast toggle. **Friction: low**.
3. **Read hodograph**: Hodograph renders from same real wind levels; storm motion/SRH shown as derived values or unavailable. **Friction: low**.
4. **Make forecast decision**: Indices panel (CAPE/CIN/LI/SRH/shear/STP/SCP/PWAT/LCL/LFC/EL etc.). Missing values show `DATA UNAVAILABLE`; caveats note model-level sparsity for forecast profiles. **Friction: moderate** (trust depends on understanding source differences).

## Trust/friction findings
- **Stays in workspace:** PASS (no route/tab jump).
- **Point-specific:** PASS (panel refetches on `[open, lat, lon, kind]`).
- **Real data boundary:** PASS (IEM RAOB observed; Open-Meteo model profile forecast). No fabricated profiles/indices.
- **Decision friction (important):**
  - Forecast sounding is real but not SPC-SFCOA equivalent (source/method differences) — can mislead if user assumes SPC parity.
  - Before Phase 25 fixes, LI sign and forecast wind units could produce wrong decision cues; now fixed.
  - CIN can display very large magnitude on stable profiles (physically integrated) — may need operator context.

## Verdict
**WORKING for workflow mechanics / PARTIAL for decision confidence.** The interaction is smooth and in-workspace, but meteorological decision confidence is limited by forecast-source parity (not by UI friction).
