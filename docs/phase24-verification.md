# Phase 24 — Verification

Phase 24 restored the forecast/sounding workflow. Verification covers the three
required commands and the screenshots.

## Commands

| Command | Result |
| --- | --- |
| `npm run typecheck` (`tsc --noEmit`) | pass, 0 errors |
| `npm run test:verify` | pass, 53 suites, including `test-phase24-forecast-readiness.mjs` (9 checks) |
| `npm run build` | pass, `/api/sounding/forecast` present in the build output |

## Live verification (production build, 2026-12-10)

| Request | Result |
| --- | --- |
| `/api/sounding/nearest?lat=34.836&lon=-92.262` | 200, 3.27 s cold / 0.10 s warm — KLZK, 6 km, 12Z, 125 levels |
| `/api/sounding/nearest?lat=39.828&lon=-98.579` | 200 — KLBF, 224 km (after trying the 6 closest) |
| `/api/sounding/forecast?lat=34.836&lon=-92.262` | 200, 0.84 s / 0.07 s — GFS profile, 24 levels |
| `/api/sounding/forecast?...&model=nope` | 400 with a named reason |
| `/api/sounding?lat=34.836&lon=-92.262` | 503 `WEATHERPOWER_API_KEY is not configured` (unchanged, no longer used) |

Parameter values from the live panel are recorded in
`phase24-forecast-parameter-matrix.md` (three profiles, 16 parameters).

## Screenshots (`docs/screenshots/phase24/`)

| File | Shows |
| --- | --- |
| `01-sounding-observed.png` | Forecaster Workspace with the observed profile loaded (source, station, valid time in the panel header) |
| `02-sounding-forecast.png` | Forecast profile: `Model forecast profile — GFS (seamless, public API) valid 2026-12-10T16:00`; Skew-T with T/Td, surface and mixed-layer parcel paths, wind barbs; hodograph with 1/3/6 km markers and the storm-relative trace; SRH 0-1/0-3/0-6, storm motion, and the density caveat |

## Phase 24 contract suite

`scripts/test-phase24-forecast-readiness.mjs` (9 checks) enforces:

1. the observed path uses the key-free IEM RAOB source and reports its distance;
2. the gated route still refuses with a named reason and is no longer used by the
   panel;
3. the forecast route uses a real model API, names the model, and converts units;
4. every requested parameter is computed or nulled (CAPE, ML/MU, CIN, LI, LCL,
   LFC, EL, SRH ×3, shear, EHI, STP, DCAPE, PWAT);
5. no defaults: no levels / no surface parcel return nulls;
6. the parcel integration is LFC/EL-gated and capped at the measured tropopause,
   with the lapse rate per kilometre to match the height steps;
7. the panel draws the same integrated path it computes with (no private
   lapse-rate formula);
8. no blank charts: the reason is drawn on the canvas, and the forecast level
   count is printed so sparse indices are not over-read;
9. the suite is registered in `test:verify`.

## Known limits carried forward

- Analysis point is set once on workspace entry (roadmap R1).
- Convective-scale profiles and HRRR/RAP/NAM fields remain unavailable (R4, R5).
- DCAPE resolves only when the profile has a negative buoyancy area on descent
  (R9).