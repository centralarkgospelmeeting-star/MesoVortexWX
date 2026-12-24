# MesoVortexWX Camera Weather Integration — Phase 42C

**Date:** 2026-12-24  
**Repository:** https://github.com/centralarkgospelmeeting-star/MesoVortexWX  
**Branch:** main  
**Latest Commit:** 21980e9  

---

## 1. Investigation Question

Can weather observations associated with existing cameras be integrated accurately?

---

## 2. Camera Provider Data Inventory

None of the 14 integrated DOT camera providers publish weather sensor data. Each camera API returns only:

| Field | AR | TX | TN | MO | OK | IA | FL | KY | GA | MN | NY | ND | SD | MS |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Camera ID | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Coordinates | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Camera name | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Image/Video URL | ✓ | ✓ | ✓ | ✗ | ✗ | ✓ | ✓ | ✗ | ✓ | ✓ | ✓ | ✓ | ✓ | ✗ |
| Status | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Route / Highway | ✓ | ✓ | ✓ | ✗ | ✗ | ✓ | ✓ | ✗ | ✓ | ✓ | ✗ | ✗ | ✓ | ✗ |
| Direction | ✓ | ✓ | ✓ | ✗ | ✓ | ✗ | ✓ | ✗ | ✓ | ✗ | ✗ | ✓ | ✗ | ✗ |
| Update timestamp | ✓ | ✓ | ✓ | ✗ | ✓ | ✓ | ✓ | ✓ | ✗ | ✓ | ✗ | ✗ | ✓ | ✗ |
| **Wind speed** | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ |
| **Wind direction** | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ |
| **Wind gust** | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ |
| **Air temperature** | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ |
| **Dewpoint** | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ |
| **Relative humidity** | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ |
| **Atmospheric pressure** | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ |
| **Precipitation** | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ |
| **Pavement temperature** | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ |
| **Road surface condition** | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ |
| **Visibility** | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ |

---

## 3. Classification: Camera-to-Observation Relationship

| State | Classification | Reason |
|---|---|---|
| AR | NO ASSOCIATED OBSERVATIONS | No station ID, no weather data in camera API |
| TX | NO ASSOCIATED OBSERVATIONS | No station ID, no weather data in camera API |
| TN | NO ASSOCIATED OBSERVATIONS | No station ID, no weather data in camera API |
| MO | NO ASSOCIATED OBSERVATIONS | No station ID, no weather data in camera API |
| OK | NO ASSOCIATED OBSERVATIONS | No station ID, no weather data in camera API |
| IA | NO ASSOCIATED OBSERVATIONS | No station ID, no weather data in camera API |
| FL | NO ASSOCIATED OBSERVATIONS | No station ID, no weather data in camera API |
| KY | NO ASSOCIATED OBSERVATIONS | No station ID, no weather data in camera API |
| GA | NO ASSOCIATED OBSERVATIONS | No station ID, no weather data in camera API |
| MN | NO ASSOCIATED OBSERVATIONS | No station ID, no weather data in camera API |
| NY | NO ASSOCIATED OBSERVATIONS | No station ID, no weather data in camera API |
| ND | NO ASSOCIATED OBSERVATIONS | No station ID, no weather data in camera API |
| SD | NO ASSOCIATED OBSERVATIONS | No station ID, no weather data in camera API |
| MS | NO ASSOCIATED OBSERVATIONS | No station ID, no weather data in camera API |

---

## 4. Available Observation Sources (Not Linked to Cameras)

MesoVortexWX already has these surface observation sources:

| Source | API Route | Coverage | Key Fields |
|---|---|---|---|
| METAR | `/api/metar/geojson` | CONUS airports | Wind, temp, dewpoint, pressure, visibility |
| AWOS | `/api/surface/awos` | Partial (via METAR) | Wind, temp, pressure |
| Mesonet | `/api/surface/mesonet` | Sparse (ISUSM verified) | Varies by network |
| Buoy | `/api/surface/buoy` | Coastal/Great Lakes | Wind, temp, pressure |
| PWS | `/api/surface/pws` | Sparse (5 stations) | Varies |
| NDBC Marine | `/api/surface/marine` | Coastal/Marine | Wind, temp, pressure, wave |
| Storm Reports | `/api/lsr` | Event-based | Hail, wind, tornado |

None of these are linked to camera locations by proximity.

---

## 5. Integration Feasibility

### 5.1 What Would Be Required

To integrate camera-associated weather observations:

1. **Nearest-station lookup:** For each camera coordinate, find the nearest METAR/ASOS/mesonet station using haversine distance
2. **Distance threshold:** Define what counts as "colocated" (e.g., < 5 km) vs "nearby" (5-50 km) vs "none" (> 50 km)
3. **Camera feature enrichment:** Add `nearestStationId`, `stationDistanceKm`, `observationTimestamp`, `observationQuality` to camera feature properties
4. **Popup display:** Show observation data in camera popup with provenance labels

### 5.2 Classification Scheme (Recommended)

| Classification | Criteria |
|---|---|
| COLOCATED WEATHER STATION | Station within ~5 km of camera |
| NEARBY WEATHER STATION | Station 5-50 km from camera |
| NO ASSOCIATED OBSERVATIONS | No station within 50 km |

### 5.3 Required Observation Fields (Where Available)

| Field | Source Available? |
|---|---|
| Wind speed | Yes (METAR) |
| Wind direction | Yes (METAR) |
| Wind gust | Yes (METAR) |
| Air temperature | Yes (METAR) |
| Dewpoint | Yes (METAR) |
| Relative humidity | Yes (METAR, derived) |
| Atmospheric pressure | Yes (METAR) |
| Precipitation | Partial (METAR, limited) |
| Pavement temperature | No (not in any integrated source) |
| Road surface condition | No (not in any integrated source) |
| Visibility | Yes (METAR) |

---

## 6. Data Integrity Rules

1. **Do not invent missing measurements** — if no station is near a camera, show "NO ASSOCIATED OBSERVATIONS"
2. **Do not imply nearby observations were recorded at the camera** — always show station ID, distance, and timestamp
3. **Use quality flags** from the source observation (METAR flight category, observation type)
4. **Show observation timestamp** so operators know data freshness

---

## 7. Recommendation

**P2 — Not implemented in current build.** Camera-to-weather-observation linkage is feasible using the existing METAR/mesonet network but is not currently integrated. Recommended as a future enhancement:

1. Add nearest-station lookup to camera features (haversine distance to nearest METAR)
2. Classify as COLOCATED / NEARBY / NONE
3. Display observation summary in camera popup with provenance

This does not require new upstream providers — it reuses existing observation infrastructure.

---

## 8. Conclusion

Camera-associated weather observations **cannot be integrated from camera providers directly** — none publish weather sensor data. However, they **can be integrated indirectly** by associating each camera with the nearest METAR/mesonet station from the existing observation network. This is a P2 feature, not a blocker.
