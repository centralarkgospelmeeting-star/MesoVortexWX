# Phase 25 Sounding Validation Report

## Scope
Validate Observed Soundings, Forecast Soundings, Skew-T, Hodograph, and derived sounding products against trusted operational sources. No new features.

## Trusted references used for comparison
- **Observed RAOB**: IEM RAOB (real balloon profile JSON, same class of source used operationally; SPC observed soundings are also RAOB-based).
- **Operational forecast soundings**: SPC forecast soundings / model soundings (RAP/NAM/GFS class). MesoVortexWX forecast path uses Open-Meteo pressure-level model profiles (GFS/ICON/GEM/ECMWF options) — **different pipeline**.
- **Live sample (real data)**: IEM RAOB `KOUN 2026-12-11T00:00:00Z` (fetched during Phase 25). Surface `982 mb / 13.6C / -0.4C / 275°@3kt`; deep profile to 10 mb; 128 parsed levels.

## What was validated (code + real sample)

### Temperature / Dewpoint / Wind profile
- **Observed**: parsed directly from IEM RAOB levels (`tmpc/dwpc/drct/sknt/hght/pres`) via `lib/sounding/analysis.ts::parseSoundingLevels`. No interpolation/fabrication. Real sample shows physically plausible dry/stable December profile (surface 13.6C, 500mb -17.9C, 200mb -59.3C, strong veering/strengthening winds aloft).
- **Forecast**: mapped from Open-Meteo model pressure levels (temp/dewpoint/height/wind). Real sample (GFS seamless, OKC point) returns coherent profile (850mb 5.3C, 500mb -17.9C, winds increasing with height).
- **Verdict**: **WORKING** (profiles are real source values).

### Parcel traces
- **Issue found (fixed in Phase 25):** parcel path started from the first height-bearing level even when that level had missing temp/dew (common RAOB structure). For KOUN sample this anchored at 194m/1000mb-missing-temp then used surface temp, producing a degenerate 3-point parcel (194→357→1750) and misleading overlay.
- **Fix:** `lib/sounding/analysis.ts::parcelPath` now anchors on the first level with **height+temp** (real thermodynamic surface), and returns empty when none. LCL point is added from the last real parcel point.
- **Post-fix (real sample):** parcel starts at 357m (actual thermodynamic surface), 6 points, ends at LCL 1750m, stable (no positive buoyancy). Consistent with indices (SBCAPE 0, CIN 9418 J/kg).
- **Verdict**: **WORKING after fix** (previously PARTIAL/UNTRUSTWORTHY for parcel overlay shape).

### Hodograph
- Built from real wind dir/speed levels (`windComponents`/`computeEnvironmentalIndices` use actual u/v). Real sample contains 100+ wind-bearing levels; storm-motion/Bunkers uses real mean wind.
- Limitation: storm-motion is a Bunkers approximation from available wind layers (standard) — may differ slightly from SPC’s exact layer bounds.
- **Verdict**: **WORKING** (real winds; minor method differences possible).

### Derived parameters (see Parameter Report for detail)
- Computed from real parsed levels only; missing inputs return `null`/`DATA UNAVAILABLE` (no defaults).
- **Issue found (fixed):** Lifted Index sign was inverted (`parcel-env`); real stable sample reported LI -9.3 (falsely “extremely unstable”). Fixed to meteorological convention `LI = T_env(500mb) - T_parcel(500mb)`; real sample now LI +9.3 (stable). **This was a trust-critical bug.**
- **Verdict**: **PARTIAL** overall (core thermodynamics fixed/credible; some indices/method choices differ from SPC SFCOA and need continued validation on unstable cases).

## Comparison to SPC / operational soundings (honest)
- **Observed vs SPC observed:** same source class (RAOB). Values should match station/time; minor differences only from station selection/time window. MesoVortexWX shows station, distance, observed time (good).
- **Forecast vs SPC forecast soundings:** **not equivalent**. SPC uses RAP/NAM/observed-objective analysis with specific parcel/shear/SRH conventions; MesoVortexWX uses Open-Meteo model pressure-level profile (GFS seamless etc.). Expect differences in CAPE/CIN/SRH/STP/shear on active days. This is real model data but not SPC-SFCOA.
- **Parameter method differences:** mixed-layer uses lowest 100mb AGL mean (reasonable); Bunkers storm motion uses 0-6km mean + 7.5 m/s deviant (simplified but common); SRH integrates over sampled wind layers (sensitive to layer density); DCAPE only when sufficient moist low/mid profile present.

## Overall classification
| Item | Status | Notes |
|---|---|---|
| Observed sounding (RAOB profile) | **WORKING** | Real IEM RAOB, provenance shown |
| Forecast sounding (model profile) | **PARTIAL** | Real Open-Meteo model profile; not SPC-equivalent pipeline |
| Skew-T (T/Td profiles) | **WORKING** | Real levels, no fabrication |
| Parcel trace | **WORKING (fixed)** | Anchoring bug fixed; now matches thermodynamic surface |
| Hodograph | **WORKING** | Real winds; Bunkers approximation |
| Derived parameters | **PARTIAL** | LI sign fixed; methods reasonable but not SPC-identical; see parameter report |

## Remaining trust risks
- Forecast sounding is not an SPC mesoanalysis substitute (model/source/method differences).
- No automated parity test against SPC numeric output on a known severe case (needs a captured reference case).
- Some indices depend on sparse model pressure levels (forecast) vs dense RAOB (observed) — panel already warns.
