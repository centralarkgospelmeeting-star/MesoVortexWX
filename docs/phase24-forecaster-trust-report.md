# Phase 24 — Forecaster Trust Report

Question: can a meteorologist make forecast decisions with the forecast tools
this workstation now provides?

## Surfaces

| Surface | Before Phase 24 | Now | Evidence |
| --- | --- | --- | --- |
| Observed sounding (RAOB) | NOT READY (key-gated 503) | **TRUSTED** | IEM RAOB, key-free; station, distance and observed time reported; 3.27 s cold |
| Forecast profile | NOT READY | **PARTIAL / usable** | public model profile, model named; 24 levels; low-level indices caveated in the panel |
| Skew-T | NOT READY (blank captions) | **TRUSTED** | `02-sounding-forecast.png` |
| Hodograph | NOT READY | **TRUSTED** (density caveat for models) | `02-sounding-forecast.png` |
| CAPE family (SB/ML/MU, CIN, LI, LFC/EL, STP, EHI) | NOT READY | **TRUSTED** for the parameters the profile supports | matrix: MUCAPE 11 J/kg observed, 587 J/kg on the Miami case; 0 where capped |
| SRH / shear | NOT READY | **PARTIAL** | trusted on observed profiles; interpolated on 24-level model profiles |
| PWAT | NOT READY | **TRUSTED** | 0.33 / 0.38 / 1.38 in on the three measured profiles |
| DCAPE | NOT READY | **PARTIAL** | computes when the profile has a negative area; null otherwise |
| Convective-model profiles/fields | NOT READY | **UNAVAILABLE** (unchanged) | HRRR 1/33 fields, RAP/NAM 0/33 |
| Surface observations | TRUSTED | TRUSTED | unchanged from Phase 23 (1,106/1,106 plotted) |

## Answer

**A meteorologist can now make sounding-based decisions from this workstation,
with two limits that are visible on screen.**

What they can do: point at a location, get the observed balloon profile and a
global-model profile, read a Skew-T with two parcel paths, a hodograph with
storm-relative vectors, and 19 indices that are computed from real levels —
including CAPE, MLCAPE, MUCAPE, CIN, LCL/LFC/EL, LI, STP, EHI, SRH, shear and
PWAT — with the profile's station, distance and validity printed.

What they cannot do (yet): use a convective-scale profile, and re-point the
analysis without leaving the workspace. Both are on the roadmap with the
evidence above.

## Trust properties preserved

- No fabricated meteorology: every number is computed from levels the panel
  received; unsupported terms print `DATA UNAVAILABLE`.
- No silent substitution: the model density caveat is printed next to the
  numbers so sparse-model indices are not over-read.
- Source is always named: `IEM RAOB observed sounding` with station + distance,
  or `Model forecast profile — GFS (seamless, public API)` with valid time.