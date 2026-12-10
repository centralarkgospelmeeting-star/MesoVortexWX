# Phase 24 — Sounding Data Audit

Phase 23 classified the sounding path as NOT READY: the Atmospheric Analysis
panel rendered `NO SOUNDING PROFILE` and `NO WIND PROFILE`, and every parameter
read `DATA UNAVAILABLE`. This audit traces the request path end-to-end, finds the
cause, and records what is now true.

## Request path before

```
menu → Forecaster Workspace → analysisPoint → /api/sounding?lat&lon&hours=6
      → process.env.WEATHERPOWER_API_KEY missing → 503 { error: 'DATA UNAVAILABLE -
        WEATHERPOWER_API_KEY is not configured on the server.' }
      → panel: levels [] → canvas captions "NO SOUNDING PROFILE" / "NO WIND PROFILE"
      → computeEnvironmentalIndices([]) → every index null
```

The client-side behaviour was correct; the server had no feed it could reach
without a paid key. The tile route, radar and surface paths were unaffected.

## Classification

| Path | Before | Now |
| --- | --- | --- |
| Observed profile source | **UNAVAILABLE** (key-gated, 503) | **WORKING** — IEM RAOB, public, no key |
| Forecast profile source | **UNAVAILABLE** (same key) | **WORKING** — public model profile API, model named |
| `/api/sounding` (WeatherPower) | key-gated 503 | unchanged, still honest, no longer used by the panel |
| Observed nearest-station search | single nearest station | tries the 6 closest, reports which answered and its distance |
| Display/response path | honest empty states | draws both profiles; captions only when genuinely absent |

## Verified requests (production build, 2026-12-10)

```
GET /api/sounding/nearest?lat=34.836&lon=-92.262   → 200, 3.27 s (cold), 0.10 s (warm)
  {"available":true,"source":"IEM RAOB observed sounding","station":"KLZK",
   "stationName":"North Little Roc  AR/US","distanceKm":6,"observedAt":"2026-12-10T12:00:00Z",
   "levels":[{"pres":1000,"hght":125,"tmpc":null,...}, ...125 levels...]}

GET /api/sounding/forecast?lat=34.836&lon=-92.262 → 200, 0.84 s (cold), 0.07 s (warm)
  {"available":true,"source":"Model forecast profile — GFS (seamless, public API)",
   "model":"gfs_seamless","station":"MODEL PROFILE","validAt":"2026-12-10T16:00",
   "horizonHours":0,"levels":[... 24 pressure levels ...]}

GET /api/sounding/forecast?lat=34.836&lon=-92.262&model=nope
  → 400 {"available":false,"error":"DATA UNAVAILABLE - unsupported forecast model \"nope\"..."}
```

A point with no recent balloon launch (Kansas, 39.83/-98.58) reports:

```
{"available":false,"source":"IEM RAOB",
 "error":"DATA UNAVAILABLE - no recent observed profile at the 6 closest stations
          (KFRI, KDDC, KLBF, KGLD, KOAX, KICT). Balloon launches that have not
          published today give no profile to draw.",
 "station":"KFRI","distanceKm":183}
```

which is the exact reason, not a blank chart. The panel still offers the Forecast
profile at the same point.

## What changed in code

| File | Change |
| --- | --- |
| `app/api/sounding/forecast/route.ts` (new) | public model profile API allow-list (`gfs_seamless`, `icon_seamless`, `gem_global`, `ecmwf_ifs04`), 24 pressure levels, dew point from the model or derived from RH, km/h→kt conversion at the source boundary, expiry and honest 400/503 payloads |
| `app/api/sounding/nearest/route.ts` | tries the 6 nearest RAOB stations over 3 days of synoptic times, reports station name, distance and observed time; unavailable lists the stations tried |
| `components/sounding/AtmosphericAnalysisPanel.tsx` | Forecast now reads the new route; source/valid-time/density are shown in the header; the forecast density caveat is printed |
| `lib/sounding/analysis.ts` | MLCAPE/MUCAPE/DCAPE/PWAT are now computed from the real profile; parcel integration is LFC/EL-gated and capped at the measured tropopause |

## Latency

| Call | Cold | Warm |
| --- | ---: | ---: |
| observed nearest (first point) | 3.27 s | 0.10 s |
| forecast profile | 0.84 s | 0.07 s |
| unsupported model | 4 ms | 4 ms |

The observed path is slower because it may try several stations; that cost buys
"the profile that actually exists" over "the closest station, whatever its
state".