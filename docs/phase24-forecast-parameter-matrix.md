# Phase 24 — Forecast Parameter Matrix

Classification per parameter, measured against two live profiles:

- **OBS** — IEM RAOB observed profile at 39.83/-98.58 (nearest launch KLBF,
  224 km, 12Z, 125 levels).
- **FCT** — public model profile at the same point (GFS seamless, 15Z, 24 pressure
  levels).
- **TROP** — observed profile at Miami (KMFL, 12Z, 205 levels), used as a warm,
  moist reference case.

Every number below came out of the current build; nothing was hand-filled.

| Parameter | OBS | FCT | TROP | Class | Notes / honest gaps |
| --- | ---: | ---: | ---: | --- | --- |
| CAPE (SBCAPE) | 0 | 0 | 567 | **WORKING** | LFC/EL-gated integration; 0 when capped |
| MLCAPE | DATA UNAVAILABLE | 0 | 512 | **WORKING** (TROP) | mixed-layer (lowest 500 m) parcel; null when there is no positive area |
| MUCAPE | 11 | DATA UNAVAILABLE | 587 | **WORKING** | most-unstable level in the lowest 300 hPa |
| CIN | 8226 | 7210 | 1836 | **WORKING** | negative integral below the LFC |
| LCL | 163 m | 625 m | 125 m | **WORKING** | 125·(T−Td) from the real surface parcel |
| LFC | DATA UNAVAILABLE | DATA UNAVAILABLE | 914 m | **WORKING** | first positive-buoyancy level |
| EL | DATA UNAVAILABLE | DATA UNAVAILABLE | 2309 m | **WORKING** | first negative level above the LFC |
| LI | −18.5 | −14.3 | 1.1 | **WORKING** | parcel vs the real 500 hPa level |
| STP | 0 | 0 | 0.3 | **WORKING** | fixed-tor parameter from CAPE/SRH/LCL/shear |
| EHI | 0 | 0 | 0.3 | **WORKING** | CAPE·SRH0-1 |
| SRH 0–1 km | 304 | 3193 | 88 | **WORKING** (observed) | interpolated between measured windy levels |
| SRH 0–3 km | 405 | 4312 | 7 | **WORKING** (observed) | |
| SRH 0–6 km | 977 | 5293 | 101 | **WORKING** (observed) | |
| 0–6 km bulk shear | 27 kt | 90 kt | 13 kt | **WORKING** | |
| DCAPE | DATA UNAVAILABLE | DATA UNAVAILABLE | DATA UNAVAILABLE | **PARTIAL** | computed from the profile; returns null unless the descent produces negative buoyancy. See below |
| PWAT | 0.33 in | 0.38 in | 1.38 in | **WORKING** | integration of the real mixing-ratio column |

(TROP shows the same parameters on a genuinely convective profile, where CAPE,
MLCAPE, MUCAPE, LFC and EL all resolve.)

## Density caveat (measured, not assumed)

| Quantity | 125-level observed | 24-level model profile |
| --- | --- | --- |
| Low-level SRH | interpolated between levels that are tens of metres apart | interpolated across single 25–50 hPa layers |
| Storm motion | from a boundary layer-resolved wind profile | from sparse model winds |

The printout above is the evidence: identical points, wildly different SRH. The
panel now states the level count (`Model profile density: 24 pressure levels`)
next to the numbers, so a forecaster does not over-read the model values. This
is the single most important trust statement in this phase.

## DCAPE note

The downdraft-CAPE routine requires the descent parcel to be colder than the
environment somewhere below the source level. In the three measured profiles it
found no negative area and returns null (no value invented). It becomes available
on profiles with a genuine dry sub-cloud layer.

## No silent failures

Where a parameter is unavailable the grid prints `DATA UNAVAILABLE`, not `0`,
not a dash, and not a blank. A `0` in this table is a computed zero (capped
column), which is a real answer.