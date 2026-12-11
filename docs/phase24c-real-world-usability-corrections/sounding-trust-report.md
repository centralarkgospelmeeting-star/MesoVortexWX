# Phase 24C Sounding Trust Report

## Scope
Validate Observed Soundings, Forecast Soundings, Skew-T, Hodograph, Forecast Parameters. Compare with SPC observed soundings / operational forecast soundings. No fabricated data.

## Evidence (code + live source)

### Observed soundings
- Source: `/api/sounding/nearest` (`app/api/sounding/nearest/route.ts`) fetches **IEM RAOB** (`https://mesonet.agron.iastate.edu/json/raob.py`) for the nearest RAOB stations (tries closest 6, recent 00Z/12Z candidates). Returns real profile levels (`pres,hght,tmpc,dwpc,drct,sknt`), station, observedAt, stationDistanceKm.
- Live check (real response): `GET .../raob.py?ts=202612110000&station=KOUN` returned real profile including `{"pres": 982.0, "hght": 357.0, "tmpc": 13.6, "dwpc": -0.4, "drct": 275.0, "sknt": 3.0} ...` (real RAOB levels, not synthesized).
- UI (`components/sounding/AtmosphericAnalysisPanel.tsx`) shows source, station, distance-from-point, observed time, and point coords; states “Real data only…” and keeps missing indices as `DATA UNAVAILABLE` (never fabricated).

### Forecast soundings
- Source: `/api/sounding/forecast` (`app/api/sounding/forecast/route.ts`) fetches **Open-Meteo pressure-level model profile** (public, key-free) for selected model (`gfs_seamless` default; also icon/gem/ecmwf options). Maps model temperature/dewpoint/geopotential/wind to sounding levels. Names model+run/valid time in response.
- Live check: Open-Meteo returned real hourly pressure-level values (e.g. `temperature_850hPa`, `geopotential_height_500hPa`, wind speed/direction) for requested point.
- Not the same pipeline as SPC forecast soundings/SFCOA (SPC commonly uses RAP/NAM/observed-objective analysis products). So it is a real model profile, but not an SPC-equivalent mesoscale analysis.

### Skew-T / Hodograph / Forecast parameters
- Parsing/physics: `lib/sounding/analysis.ts` (`parseSoundingLevels`, `computeEnvironmentalIndices`, `parcelPath`). Indices computed from real parsed levels; parcel path integrated over real profile.
- Missing data behavior: returns `null`/`DATA UNAVAILABLE` when required levels are missing; panel displays `DATA UNAVAILABLE` (no fabrication). Hodograph/SRH/shear use real winds; storm motion computed from real winds.
- Panel labels “Indices are derived from the real levels below…” and “never fabricated”.

## Comparison (honest)
- **Observed vs SPC observed soundings:** SAME CLASS OF SOURCE (real RAOB). IEM RAOB is a real observed sounding archive/feed; values are from actual balloon observations. Minor differences vs SPC page can occur due to station/time selection/interpolation display, but data is real. **No fabricated values.**
- **Forecast vs operational forecast soundings (SPC/RAP/NAM):** DIFFERENT SOURCE/MODEL CHAIN. This is a real Open-Meteo model pressure-level profile (GFS/ICON/GEM/ECMWF), not SPC SFCOA/RAP mesoanalysis. Parameter magnitudes/methods can differ (e.g., parcel method, layer averaging, model resolution, Bunkers/storm motion assumptions). Therefore not “identical to SPC”.

## Verdict
- **Observed Soundings:** **WORKING** (real IEM RAOB; live-verified; provenance shown; missing data marked unavailable).
- **Forecast Soundings:** **PARTIAL** (real model profile, no fabrication; but not SPC-equivalent mesoscale analysis/model source; users should treat as model profile, not SPC sounding).
- **Skew-T:** **WORKING** (rendered from real parsed levels; parcel/indices derived from same real profile).
- **Hodograph:** **WORKING** (real winds; SRH/shear derived from real winds; missing => unavailable).
- **Forecast Parameters (indices):** **PARTIAL** (derived from real available levels with explicit unavailable-on-missing behavior; forecast-profile density/model differences mean values may differ from SPC/RAP operational soundings).

## Trust notes / limitations
- Observed sounding may be far from point (stationDistanceKm shown) or unavailable (no recent RAOB) — panel reports this.
- Forecast profile depends on Open-Meteo availability/model; not a substitute for SPC mesoanalysis.
- No synthetic soundings, no fabricated indices.
