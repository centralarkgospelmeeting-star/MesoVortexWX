# Camera Weather Observations — Phase 42B Audit

**Date:** 2026-12-24  
**Repository:** https://github.com/centralarkgospelmeeting-star/MesoVortexWX  
**Branch:** main  
**Latest Commit:** 85ba902

---

## 1. Current Camera Infrastructure

### 1.1 Camera Sources

The application integrates cameras from 14 states via regional 511/DOT APIs:

| State | Provider | Camera Count | Media Type | Status |
|---|---|---|---|---|
| AR | Arkansas 511 | ~500 | Still images | WORKING |
| TX | Texas 511 | ~185 | Still images | WORKING |
| TN | TDOT SmartWay | ~100 | Still images | WORKING |
| MO | MoDOT | ~100 | HLS video | WORKING (video only) |
| OK | OK Traffic | ~100 | HLS/MJPEG video | WORKING (video only) |
| IA | Iowa DOT | ~400 | Still + HLS | WORKING |
| FL | FL511 | ~100 | Still images | WORKING |
| KY | KYTC | Location only | None | LOCATION ONLY |
| GA | GDOT NaviGAtor | ~100 | Still images | WORKING |
| MN | Minnesota 511 | ~1,550 | HLS + JPEG | WORKING |
| NY | 511NY / NYC DOT | ~2,900 | HLS + JPEG | WORKING |
| ND | NDDOT | ~800 | Still images | WORKING |
| SD | SD 511/Iteris | ~170 | Still images | WORKING |
| MS | MDOT | ~490 | Location only | LOCATION ONLY |

**Total:** ~5,922 cameras across 14 states

**BLOCKED providers:**
- Louisiana 511LA — Requires API key (removed)
- Alabama — Incapsula bot protection (blocked)
- Pennsylvania — PennDOT ArcGIS requires registration/token (blocked)
- Minnesota 511mn.org direct images — All 404 (no public REST API)

### 1.2 Camera API Routes

| Route | Purpose | Status |
|---|---|---|
| `/api/cameras/regional` | Camera inventory with per-state functions | Active |
| `/api/cameras/regional/image` | Host-restricted image proxy | Active |
| `/api/cameras/regional/video` | HLS/DASH/MJPEG video proxy | Active |

### 1.3 Camera Proxy Cache

| File | Purpose |
|---|---|
| `lib/cameras/proxy-cache.ts` | Shared camera proxy cache (TTL, SWR, dedup, per-host 429 backoff) |

### 1.4 Camera Classification

Cameras are classified into 5 types:
- **LIVE VIDEO** — HLS/DASH/MJPEG video streams
- **REFRESHING IMAGE** — Auto-refreshing still images
- **STATIC IMAGE** — Static JPEG images
- **UNAVAILABLE** — Camera offline or unreachable
- **LOCATION ONLY** — Coordinates only, no media

---

## 2. Camera Weather Observation Integration — GAP ANALYSIS

### 2.1 Current State

**Camera weather observations are NOT currently integrated.** The CameraPopupModal displays camera media (image/video stream) but does not show any weather observation data associated with the camera location.

### 2.2 Required Integration Points

To integrate weather observations with cameras, the following data sources need to be queried:

| Data Source | Endpoint | Status | Weather Fields Available |
|---|---|---|---|
| IEM METAR | `/api/surface/mesonet` | Active | Wind, temp, dewpoint, pressure, visibility |
| IEM ASOS | `/api/surface/awos` | Active | Wind, temp, dewpoint, pressure, visibility, precip |
| IEM Mesonet | `/api/surface/mesonet` | Active | Wind, temp, dewpoint, pressure |
| Buoy data | `/api/surface/buoy` | Active | Wind, temp, dewpoint, pressure, wave height |
| Marine observations | `/api/surface/marine` | Active | Wind, temp, dewpoint, pressure, wave height |

### 2.3 Camera-to-Station Mapping Challenge

**Problem:** Camera locations (lat/lon) need to be mapped to the nearest weather observation station. Currently:

1. Camera data includes lat/lon coordinates
2. Surface observation data includes station lat/lon
3. **No mapping exists** between camera locations and nearest weather stations

**Required:** Implement nearest-station lookup using haversine distance calculation (already available in `lib/radar-utils.ts` as `haversineKm`).

---

## 3. Implementation Plan

### 3.1 Phase 1: Camera Weather Data Lookup

**Files to modify:**
- `components/CameraPopupModal.tsx` — Add weather observation display
- `lib/surface/` — Add nearest-station lookup function

**New function needed:**
```typescript
// lib/surface/camera-weather.ts
export function findNearestWeatherStation(
  lat: number, 
  lon: number, 
  surfaceData: SurfaceObservation[]
): WeatherObservation | null {
  // Find nearest station within reasonable distance (e.g., 50 km)
  // Return weather observation data
}
```

**Data fields to display:**
| Field | Source | Format |
|---|---|---|
| Station name | Surface station metadata | String |
| Station ID | Surface station metadata | String (e.g., "KLZK") |
| Provider | Surface data source | String (e.g., "IEM RAOB", "METAR") |
| Observation timestamp | Surface observation timestamp | ISO 8601 |
| Wind speed | Surface observation | Number (knots/mph) |
| Wind direction | Surface observation | Number (degrees) |
| Wind gusts | Surface observation | Number (knots/mph) |
| Air temperature | Surface observation | Number (°F/°C) |
| Dewpoint | Surface observation | Number (°F/°C) |
| Relative humidity | Surface observation | Number (%) |
| Pressure | Surface observation | Number (inHg/hPa) |
| Precipitation | Surface observation | Number (inches/mm) |
| Pavement temperature | Surface observation | Number (°F/°C) — if available |
| Road surface condition | Surface observation | String — if available |
| Visibility | Surface observation | Number (miles/km) |

### 3.2 Phase 2: Camera UI Integration

**Files to modify:**
- `components/CameraPopupModal.tsx` — Add weather observation display section

**UI Layout:**

```
┌─────────────────────────────────────┐
│  Camera: [Site Name]                │
│  [Camera Image / Video Stream]      │
├─────────────────────────────────────┤
│  Weather Observations               │
│  Station: KSLG (Salina, KS)         │
│  Provider: IEM RAOB                 │
│  Observed: 2026-12-24 15:30 UTC     │
│  Wind: 15 mph @ 220° (Gusts: 22 mph)│
│  Temperature: 45°F (7°C)            │
│  Dewpoint: 32°F (0°C)               │
│  Pressure: 30.12 inHg               │
│  Visibility: 10 miles               │
└─────────────────────────────────────┘
```

### 3.3 Phase 3: Data Integrity Guardrails

**Rules:**
1. **Never fabricate measurements** — If no data available, show "DATA UNAVAILABLE"
2. **Never imply nearby station is colocated** — Always show station name and distance
3. **Show observation age** — Display how old the observation is
4. **Show missing-data indicators** — Use "DATA UNAVAILABLE" for missing fields
5. **Respect provider licensing** — Do not bypass authentication or API keys

---

## 4. Implementation Checklist

| Task | File | Status |
|---|---|---|
| Add nearest-station lookup function | `lib/surface/camera-weather.ts` | Not started |
| Add weather observation display to CameraPopupModal | `components/CameraPopupModal.tsx` | Not started |
| Add weather observation display to camera popup | `components/CameraPopupModal.tsx` | Not started |
| Add observation age display | `components/CameraPopupModal.tsx` | Not started |
| Add missing-data indicators | `components/CameraPopupModal.tsx` | Not started |
| Test with real camera + station data | Manual testing | Not started |
| Document data integrity rules | This document | Complete |

---

## 5. Data Integrity Rules

| Rule | Implementation |
|---|---|
| Never fabricate measurements | Show "DATA UNAVAILABLE" if no data |
| Never imply nearby station is colocated | Always show station name and distance |
| Show observation age | Display "X minutes old" |
| Show missing-data indicators | Use "DATA UNAVAILABLE" for missing fields |
| Respect provider licensing | No bypassing authentication or API keys |

---

## 6. Verification

| Test | Expected Result |
|---|---|
| Camera with nearby station | Shows station name, distance, observations |
| Camera without nearby station | Shows "No associated weather observations" |
| Camera with no data | Shows "DATA UNAVAILABLE" |
| Observation age display | Shows "X minutes old" |
| Missing dewpoint | Shows "DATA UNAVAILABLE" for dewpoint field |

---
*End of Camera Weather Integration Audit*