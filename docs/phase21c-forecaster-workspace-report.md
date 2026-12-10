# Phase 21C — Forecaster Workspace Report

Part 4. "Skew-T → blank areas → data unavailable." Verified feature by feature.

## 1. What "Forecaster Workspace" actually is

`app/page.tsx:3299-3319`: opening it enables Expert mode with 2 panes
(Radar + Satellite) and drops an Atmospheric Analysis panel at the map centre.
**It is a layout launcher, not a workspace of its own** — which is why it feels
empty: the content belongs to the sounding panel.

`components/model/ForecastWorkspace.tsx` (rendered in the Models panel) contains
a 2×2 grid of four **placeholder boxes** — Model selection, Run selection,
Forecast hour, Product selection — that duplicate the live selects rendered
directly beneath them (`app/page.tsx:3444-3456`). They are inert chrome.

## 2. Capability verification

| Feature | Status | Evidence |
|---|---|---|
| **Skew-T / Log-P** (T/Td traces, parcel path, wind barbs) | **PARTIAL** — works when levels exist | `AtmosphericAnalysisPanel.tsx:101-164`, canvas `:253`; blank fill + now an explicit "NO SOUNDING PROFILE" caption (added this phase) when levels are missing |
| **Hodograph** (0–6 km, range rings) | **PARTIAL** — works when heights + winds exist | `:166-199`, canvas `:257`; same honest-empty caption added this phase |
| **Stability/thunder indices** (19: SBCAPE…WBZ) | **PARTIAL — honest** | `:269-276`; every unavailable index renders `DATA UNAVAILABLE` (correct, by design: `lib/sounding/analysis.ts:184-190` hard-codes `mlcape/mucape/ehi-source/scp/dcwz/pwat = null` rather than inventing them) |
| **Observed sounding feed** | **WORKING** | `/api/sounding/nearest` → IEM RAOB, keyless: returns a full profile for KLZK at 19 km (measured) |
| **Forecast sounding feed** | **UNAVAILABLE in this deployment** | `/api/sounding` requires `WEATHERPOWER_API_KEY`; returns `DATA UNAVAILABLE - WEATHERPOWER_API_KEY is not configured on the server` (measured) |
| Parcel/interpretation/comparison/aviation capability entries | **UNAVAILABLE** | `lib/capabilities/sounding-capabilities.ts` (~200 entries; ~28 PARTIAL, zero WORKING) |

## 3. Why the user sees blanks

The panel defaults to **Observed** (`AtmosphericAnalysisPanel.tsx:54`), which
works. The blank appears when:

1. the operator clicks **Forecast** — the WeatherPower key is not configured, so
   the reply is an error object and the canvases clear; or
2. the nearest RAOB is too far or has null levels at the requested altitude.
3. In case 1 and 2 the canvases used to clear to a dark rectangle with **no
   caption at all** (`:113`, `:179`) — the index chips said DATA UNAVAILABLE,
   the charts said nothing.

## 4. Corrected this phase

- Both canvases now draw an explicit empty state:
  `NO SOUNDING PROFILE — temperature/pressure levels unavailable for this
  location` and `NO WIND PROFILE — wind direction/speed levels unavailable for
  this location`, in the same amber as the index chips. A blank rectangle no
  longer implies a broken chart.
- `lib/capabilities/sounding-capabilities.ts` already states the forecast
  sounding requires a key; the panel's own status line prints the API error, so
  the cause is visible without reading code.

## 5. Recommended (not implemented)

1. **Rename the drawer entry** from "Forecaster Workspace" to
   "Soundings & paired view" — the current name promises a forecasting
   workspace and delivers a 2-pane layout plus a sounding card.
2. **Disable the Forecast tab** (with its reason) when
   `WEATHERPOWER_API_KEY` is absent, instead of rendering an empty chart after
   a click. Requires a capability probe from the client.
3. **Remove the four placeholder boxes** in `ForecastWorkspace.tsx:18-23` — they
   duplicate live controls and add no information.