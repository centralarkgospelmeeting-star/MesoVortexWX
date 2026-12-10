# Phase 23 — Tornado Event Workflow Audit

Scenario: tornado warning, multiple warnings, rotation signatures, spotter
reports. Workflow: warning click → radar → velocity → CC → cross-section → HSI →
MesoAI.

## Step-by-step results

| Step | Result | Evidence / time |
| --- | --- | --- |
| Warning click → radar | works | 1,276 ms (`03-warning-jump.png`) |
| Velocity workflow | works; `Super-Resolution Velocity` renders the raw velocity moment with per-radial Nyquist folding; product switch 34–893 ms | `05-velocity-product.png` |
| CC workflow | works; `Correlation Coefficient` product is a real Level II moment (not a placeholder) | `06-cc-product.png` |
| Storm-relative velocity | listed as **PARTIAL** in the catalog, and the label is honest about it | `06-velocity-product.png` (`Storm-Relative Velocity … PARTIAL`) |
| Cross-section workflow | **friction**: selecting `XSEC cross-section` enters a draw mode with **no on-screen instruction, no cursor change and no toolbar** (measured: after 6.8 s the page shows no hint text and no cross-section control) | `18-xsec-draw-mode.png` |
| HSI workflow | opens (panel ~1 s, dashboard ~5.7 s) and consumes radar + environment + ground-truth inputs; shows `DATA INCOMPLETE` with confidence stated | `16-hsi-panel.png`, `17-hsi-dashboard-full.png` |
| MesoAI storm analysis | works; result includes velocity-couplet screening, gate-to-gate shear, normalized-rotation proxy, all labelled "screening only" | `08-mesoai-analysis.png` |
| Spotter reports | feed reachable but **0 reports** in this run; spotter network positions (297) do render | `/api/lsr` → 0 features; `/api/spotter-network` → 297 |

## Can the storm be followed efficiently?

**PARTIAL — the radar and analysis chain works; two links are missing.**

What works: the storm can be followed on one radar and switched between
reflectivity, velocity and CC quickly (34 ms to 0.9 s per switch on warm data).
MesoAI turns the velocity field into an explicit couplet finding with a method
statement. HSI surfaces the same inputs as a ranked hazard with confidence.

What does not:

1. **Cross-section entry gives no feedback.** The operator is put into a draw
   mode with no hint that a line is expected, no visible instruction, and no
   confirmation until a full drag is completed. In a tornado, that is a lost
   10–20 s and a "where is it?" moment. **P1.**
2. **Rotation analysis is a screening proxy, by design.** The method strings say
   it is not NROT and not 2DVDA. During a real tornado warning, the operator
   still has to do the visual couplet diagnosis themselves. **P0 for a tornado
   event** (capability, not UX).
3. **No spotter report feed in this run** (0 LSRs) and no lightning, so ground
   truth confirmation is not available here. **P0 as an environment, P1 as a
   design.**
4. **HSI reports `DATA INCOMPLETE` / `CONFIDENCE LOW (46%)`** in the national
   scale with 34 inputs unavailable in the dashboard, which is honest but means
   it contributes little during the fast part of the event.

## Verdict

**PARTIAL.** Radar-side following is immediate; the diagnostic chain
(analysis, HSI, cross-section, reports) is either proxy-labelled, unguided, or
starved of data.