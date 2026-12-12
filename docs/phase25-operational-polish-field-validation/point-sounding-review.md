# Phase 25 Point Sounding UX Review

## Workflow evaluated
Click point → read sounding (Skew-T) → read hodograph → read diagnostics
→ make a forecast decision. Friction measured by step count and trust cues.

## Step-by-step (code + browser verified)

1. **Click point — 3 actions.** Open the sounding panel → `Pick point`
   (`data-sounding-pick-point="true"`, `AtmosphericAnalysisPanel.tsx:348`;
   label flips to "Click the map…") → click the map (crosshair cursor,
   `toolMode='sounding'`). `onSoundingPoint` sets `analysisPoint`, disarms
   the tool, panel stays open. *Friction: low-moderate* — clear affordance,
   but arming requires finding the panel button first.
2. **Read sounding — 1 glance.** Skew-T renders from levels refetched for
   the exact point (`/api/sounding/nearest` observed IEM RAOB, or
   `/api/sounding/forecast` model profile). Provenance line shows source,
   station + distance-from-point, valid time / model+run, point coords.
   *Friction: low.*
3. **Read hodograph — same glance.** Real-wind hodograph with storm
   motion/SRH from the same fetch. *Friction: low.*
4. **Read diagnostics — 1 glance.** CAPE/CIN/LI/SRH/shear/STP/SCP/PWAT/
   LCL/LFC/EL grid; missing stays `DATA UNAVAILABLE`. *Friction:
   moderate* — decision confidence depends on understanding that the
   forecast profile is a labeled model profile, not SPC mesoanalysis
   (see Sounding Validation), and on deep-stable CIN magnitudes.

## What is good
- Never leaves the workspace (no route/tab jump); re-clicking re-aims all
  three views at the new point in place.
- No fabricated profiles/indices; errors and unavailable states are
  explicit, with the source named.
- Post-Phase-25 fixes (LI sign, forecast wind units, parcel anchor) mean
  the numbers a forecaster reads are now meteorologically coherent
  (live-verified: LI +9.3 stable observed; plausible forecast winds).

## Friction to polish (recommendations, not implemented here)
1. One-click re-aim: allow map click to re-point directly while the panel
   is open, without re-arming via "Pick point" each time.
2. Persistent "forecast = model profile, not SPC" chip next to the
   Observed/Forecast toggle (currently only in provenance text).
3. Cap/contextualize extreme CIN display on very stable profiles.

## Verdict
**WORKING mechanics / PARTIAL decision confidence.** The interaction is
fast and in-workspace; remaining friction is trust-context (source
parity), not clicks.
