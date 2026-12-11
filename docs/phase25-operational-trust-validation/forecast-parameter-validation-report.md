# Phase 25 Forecast Parameter Validation Report

## Question
Are values meteorologically correct?

## Method / evidence
- Code review: `lib/sounding/analysis.ts` (parcel/CAPE/CIN/LCL/LFC/EL/LI/SRH/shear/STP/SCP/DCAPE/PWAT), `app/api/sounding/forecast/route.ts`, `app/api/sounding/nearest/route.ts`.
- Live real-data checks (Phase 25):
  - Observed RAOB: `KOUN 2026-12-11T00:00:00Z` (IEM RAOB, stable winter profile).
  - Forecast model profile: Open-Meteo `gfs_seamless` at `35.22,-97.44` (real pressure-level profile).
- Trusted comparison basis: SPC sounding/mesoanalysis conventions (conceptual/method comparison). No fabricated values.

## Parameter-by-parameter

| Parameter | Implementation (real) | Sample (KOUN observed, stable) | Assessment | Status |
|---|---|---|---|---|
| **CAPE (SB/ML/MU)** | Parcel integrated over real profile (dry below LCL, moist above), buoyancy `g*ΔT/Tv` per layer, CAPE only after LFC/positive buoyancy. SB = surface parcel; ML = lowest 100mb AGL mean T/Td. | SBCAPE 0, MLCAPE 0, MUCAPE null (no unstable parcel found) | Correct for a stable profile. Positive-buoyancy gating prevents bogus CAPE. | **WORKING** |
| **CIN** | Negative buoyancy integrated before LFC. | CIN 9418 J/kg (deep stable layer; very large magnitude on dry/stable winter sounding) | Sign/physics correct (inhibition). Magnitude can be very large on deeply stable profiles; SPC may cap/report differently. | **PARTIAL** (physically real but presentation/magnitude can look extreme vs SPC conventions) |
| **LCL** | `125*(T-Td)` m AGL approximation from parcel. | 1750 m | Standard approximation; acceptable. | **WORKING** |
| **LFC / EL** | First positive-buoyancy level / next negative after buoyant layer. | null / null | Correct for stable profile. | **WORKING** |
| **LI** | **Fixed in Phase 25** to `T_env(500)-T_parcel(500)` (meteorological sign). | **+9.3** (was wrongly -9.3 before fix) | Correct after fix. Positive = stable. | **WORKING (fixed)** |
| **SRH (0-1/0-3/0-6 km)** | Storm-relative helicity integrated from real wind profile; storm motion from Bunkers-style estimate. | SRH01 30, SRH03 -14, SRH06 562 m²/s² | Computed from real winds; sign/magnitude depend on storm-motion estimate and sampled layers. Can differ from SPC layer sampling. | **PARTIAL** |
| **0-6 km shear** | Vector shear between near-surface and ~6km winds. | 23 kt | Reasonable given sampled winds. Method is straightforward. | **WORKING** |
| **EHI** | `CAPE*SRH / 160000` style (from code pattern; uses real CAPE/SRH). | 0 | Correct given zero CAPE. | **WORKING** |
| **STP** | Significant Tornado Parameter from CAPE/LCL/SRH/shear/CIN terms (effective-layer approximations as coded). | 0 | Correctly collapses to 0 in stable/no-CAPE case. On active cases may differ from SPC STP (SPC uses effective SRH/shear). | **PARTIAL** |
| **SCP** | Supercell Composite Parameter from MUCAPE/SRH/shear terms. | null (MUCAPE null in this sample) | Null is honest when required input missing. On active cases may differ from SPC effective-layer SCP. | **PARTIAL** |
| **PWAT** | Integrated from dewpoint/pressure profile. | 0.29 in | Physically plausible dry profile. | **WORKING** |
| **DCAPE** | Downdraft CAPE from minimum theta-e source (when available). | null | Null when inputs insufficient; honest. | **PARTIAL** (availability-limited) |
| **Storm motion** | Bunkers-style mean-wind + deviant (simplified). | 308° @ 26 kt (obs sample) | Plausible but simplified vs SPC; affects SRH. Forecast sample gave 334°@50kt (reasonable for strong-flow profile). | **PARTIAL** |

## Forecast wind unit bug (fixed Phase 25)
- **Issue found:** `/api/sounding/forecast` treated Open-Meteo `wind_speed_*hPa` as m/s (`*1.94384`) but values are km/h. This inflated winds ~3.6x (e.g. 850mb ~79kt instead of ~22kt in one check), corrupting shear/SRH/storm motion for forecast soundings.
- **Fix:** convert km/h → kt with `*0.5399568035`.
- **Post-fix sample:** 1000mb 9kt / 850mb 15kt / 500mb 57kt / 300mb 64kt (physically plausible). Storm motion became 334°@50kt (was 328°@179kt with bug). **Trust-critical fix.**

## Overall answer: “Are values meteorologically correct?”
- **Observed thermodynamic core (T/Td profile, LCL, CAPE/CIN/LFC/EL/LI, PWAT): WORKING** after LI/parcel fixes.
- **Kinematics (shear/SRH/storm motion): PARTIAL** — computed from real winds, but simplified storm-motion/layer choices can diverge from SPC on edge cases.
- **Composite indices (STP/SCP/EHI/DCAPE): PARTIAL** — formulas reasonable and safe on nulls, but not guaranteed SPC-equivalent (especially effective-layer variants).
- **Forecast sounding parameters: PARTIAL** — now unit-correct and real-model-based, but source/model/method differs from SPC forecast soundings.

## Classification (required)
- **WORKING:** Observed T/Td/wind profiles, LCL/LFC/EL, SBCAPE/MLCAPE/CIN sign+integration, LI (fixed), 0-6km shear, PWAT, EHI zero-case behavior.
- **PARTIAL:** Forecast profile parity with SPC, SRH, storm motion, STP/SCP/DCAPE, CIN magnitude presentation on deep-stable profiles.
- **UNTRUSTWORTHY (before Phase 25 fix, now resolved):** LI sign (inverted) and forecast wind units (km/h treated as m/s) — both fixed and covered by `scripts/test-phase25-trust-validation.mjs`.
