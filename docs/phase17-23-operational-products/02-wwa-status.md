# WWA Status Report

**Product family:** Watches, Warnings, Advisories, Statements, tropical and
marine hazards
**Classification:** **WORKING**
**Restoration:** Phase 18

## Ingestion

- `app/api/alerts/route.ts` fetches live NWS geometry-enabled alerts from
  `https://api.weather.gov/alerts/active?status=actual&message_type=alert`.
- `app/api/warnings/route.ts` and `app/api/watches/route.ts` expose focused
  NWS warning/watch geometries.
- `app/page.tsx` drives the map and fast-alert rail through
  `useFastAlerts` + `lib/alerts/model.ts`.

## Rendering / filtering / display

- `lib/alerts/model.ts` normalizes:
  - event name
  - NWS severity, urgency, certainty
  - headline, description, instruction
  - `areaDesc`, NWS sender/WFO
  - sent/effective/onset/ends/expires times
  - event codes and VTEC parameters
  - real NWS zone geometry attached to the alert
- Active-alert count and categories are displayed in the amber alert control.
- Category filters (`warning`, `watch`, `advisory`, `statement`, `other`)
  are persisted through user preferences and used by the alert rail and map.

## Product coverage

`lib/alerts/categories.ts` now defines **105 operational NWS product
families**, well beyond the 60-product target.

Coverage includes Tornado Warning, Tornado Emergency, PDS/Confirmed Tornado
Warning, Tornado Watch, Destructive/Severe Thunderstorm Warning and Watch,
Severe Weather Statement, Flash Flood Emergency/Warning/Watch, Flood,
Areal Flood, River Flood, Flood Statement, Hydrologic Outlook, Blizzard,
Ice Storm, Winter Storm Warning/Watch, Lake Effect Snow Warning/Advisory,
Snow Squall, Freezing Rain, Hard Freeze, Freeze Watch, Wind Chill,
Extreme Cold, High Wind Warning/Watch, Extreme Wind, Blowing Dust, Dust
Storm, Heat/Excessive Heat/Watch, Frost/Freeze, Red Flag, Fire Weather
Watch, Hurricane/Typhoon/Tropical Storm/D depression warnings and watches,
Hurricane Local Statement, Storm Surge Warning/Watch, Coastal and
Lakeshore Flooding, Marine/Special Marine/Gale/Storm/Hazardous Seas, Small
Craft, High Surf, Rip Current, Beach Hazards, Dense Fog, Dense Smoke, Air
Quality, Ashfall, Avalanche, Tsunami, Volcano, Civil Emergency, Shelter in
Place, Evacuation Immediate, Hazardous Materials, Local Area Emergency,
Nuclear/Radiological, 911/Blue Alert and administrative messages.

## Verification evidence

- Live ingestion returned 285 national alerts, including:
  `Small Craft Advisory (119)`, `Gale Warning (80)`, `Dense Fog Advisory (20)`,
  `Winter Weather Advisory (14)`, `Special Weather Statement (13)`,
  `Storm Warning (9)`, `Heavy Freezing Spray Warning (8)`,
  `Flood Advisory (7)`, `Flash Flood Warning (3)`, `High Wind Watch (2)`,
  `Wind Advisory (2)`, `Blizzard Warning (1)`, `Flood Warning (1)`,
  `Freeze Warning (1)`, `Winter Storm Watch (1)`.
- Screenshot `01-wwa-radar-alerts.jpeg` shows the production workstation with
  **288 alerts**, active geometry, surface station overlays and radar loaded.

## Classification rationale

Ingestion is the real NWS alert API, geometry and metadata are preserved,
filtering is user-controlled, and rendering works across the modernized alert
rail and the map. This is operational functionality, so WWA is **WORKING**.