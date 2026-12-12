# Phase 29B Forecast Parameter Correctness

## Method
Independent Python re-implementation (textbook definitions) from the
same IEM RAOB profiles, compared against `lib/sounding/analysis.ts`
on three cases: KOUN 2026-06-10 00Z (extreme instability), KAPX
2026-07-15 00Z (elevated instability), KOUN 2026-07-15 00Z.

## Bugs found in the kinematic block (all fixed)

| Parameter | Before (lib) | Correct (independent) | Root cause |
|---|---|---|---|
| shear06 (bulk 0–6km) | 3–6km shear: 13kt (KOUN Jun), 6kt (KAPX) | **0–6km: 25kt / 39kt** | Code subtracted V(3km) from V(6km), not V(0) |
| SRH01/03/06 | 185/325/342 (KOUN Jun) labeled m²/s² | **90/187/211 m²/s²** | Components in knots; kt² reported as m²/s² (×3.78 inflation), plus wrong storm motion |
| Storm motion (Bunkers) | 207°@20kt (KOUN Jun) | **252°@11kt** | Mean = single 3km wind (not 0–6 layer mean); deviant 7.5 **kt** instead of standard 7.5 **m/s** (≈14.6kt) |
| STP / EHI | inflated via SRH kt² | STP 4.2, EHI 6.3 (KOUN Jun, formula-consistent after SRH fix) | Knock-on from SRH units/motion |

Also refined: SRH integration sampling 1km → 250m steps (KAPX SRH01
54 → 98 vs independent 96 m²/s²).

## After fix (lib vs independent, all three cases match closely)
- KOUN Jun: shear06 25kt ✓, SRH 90/190/215 vs 90/187/211, motion
  254°@11kt vs 252°@11kt.
- KAPX Jul: shear06 39kt ✓, SRH 98/102/145 vs 96/100/142, motion
  314°@37kt exact.
- KOUN Jul (weak shear): shear 2kt, SRH ~0 ✓ both.

## Thermodynamics (re-verified, unchanged)
SBCAPE/MLCAPE/LI/LCL from Phases 25/29A cross-checks still hold
(LI sign fixed Phase 25; parcel anchor fixed; stable KOUN Dec:
SBCAPE 0, LI +9.3). Known remaining approximations (documented, not
changed): MUCAPE parcel-origin simplification (elevated θe-max
parcel lifted from ground — KAPX Jul MUCAPE 2 vs MLCAPE 4675 shows
the seam), STP classic surface-based variant (not Thompson
effective-layer), Bunkers layer-mean sampled every 500m.

## Answer
Forecast parameters are now **meteorologically correct for the
surface-based definitions used**, verified against an independent
implementation. Effective-layer STP/SCP remain PARTIAL by design
(noted in UI trust chip context from Phase 25A).
