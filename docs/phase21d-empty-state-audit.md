# Phase 21D — Empty State Audit

Part 6. Rule: no blank panels, no blank canvases, no mystery failures. Missing
data must show **UNAVAILABLE · reason · suggested action**.

## 1. Audit result

| Surface | Before | After | Evidence |
|---|---|---|---|
| **Skew-T** (no levels) | blank `#071426` canvas, no caption | `NO SOUNDING PROFILE — temperature/pressure levels unavailable for this location` (amber, same colour as the index chips) | `components/sounding/AtmosphericAnalysisPanel.tsx` |
| **Hodograph** (no winds) | blank canvas | `NO WIND PROFILE — wind direction/speed levels unavailable for this location` | same file |
| **Sounding indices** | 19 `DATA UNAVAILABLE` chips | unchanged (honest), recommended to collapse into one expandable count | `AtmosphericAnalysisPanel.tsx:259-276` |
| **Forecast sounding** (no key) | honest 503 with reason | honest `DATA UNAVAILABLE - WEATHERPOWER_API_KEY is not configured on the server`; **suggested action missing** | `app/api/sounding/route.ts` |
| **MesoAI** | red error box with the message; "Reading verified sources…" while loading; empty watcher says "No new time-bounded summaries." | unchanged — meets the rule | `components/MesoAIPanel.tsx` |
| **Lightning Workspace** | `DATA UNAVAILABLE` + "Flash counts are not shown as zero, because an empty layer and a missing feed are different findings." | unchanged — meets the rule (no zeros dressed as data) | `components/LightningWorkspace.tsx` |
| **Radar tile** | `DATA UNAVAILABLE` chip + honest route reason | unchanged | `components/RadarMap.tsx` |
| **Failing Level II site** (e.g. KOUN → 502) | the map cleared the radar and showed no tile error in the DOM | **still imperfect**: the loading chip clears when the previous source's tile loads, so a failed new site can look like "no data here" | measured in the radar-switch diagnosis |
| **View status / Data Sources** | stubs removed in Phase 21C | gone | `app/page.tsx` |

## 2. The one gap this phase found

A site switch to a site whose Level II fetch fails (502 from upstream, e.g. KOUN
during testing) clears the radar and leaves no explanation. The rule requires
UNAVAILABLE + reason + action. Recommended fix: keep the ingest chip visible when
the *new* source has produced no tile within a few seconds **and** a tile error
has been raised, so the state reads "no data for KOUN — upstream unavailable"
rather than "no echoes here".

## 3. Not classified as empty-state failures

- A quiet sky with no echoes (a real, empty radar).
- A site outside the radar's range (no tiles requested by design).
- Products the capability matrix marks UNAVAILABLE: they are listed with their
  reason in the product catalog, which is the honest presentation.