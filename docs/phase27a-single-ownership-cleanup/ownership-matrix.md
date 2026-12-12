# Phase 27A Ownership Matrix

One capability · one owner · one workflow. Other surfaces may show
**status** or a **deep link** to the owner — never an independent
control for the same state.

| Capability | OWNER (only editor) | Status/deep-link surfaces | Removed duplicates |
|---|---|---|---|
| Palettes (built-in + custom import) | **Radar Workspace → Color Tables** | WeatherWise card status chip ("Palettes…"), Settings status chip ("Palettes…") | Card `<select>`, Settings `<select>` + Settings `.pal` import |
| Model / field / run / forecast hour | **Models panel** (☰ → Model data) | Card Models-mode status + "Change model…" button | Card model/field button lists |
| Fast Scan on/off | **Radar Workspace → Display** | Card status (ON/OFF + "Settings…"), map FASTSCAN chip (read-only status) | Card checkbox toggle |
| Radar site/product/tilt | Radar Workspace + card product surface (workspace-embedded) — navigation inputs (search, tower pills, auto-radar) remain inputs, not config duplicates | Bottom card site/product readout | — (audited, complementary inputs) |
| Lock / Auto-radar | Radar Workspace → Site (lock + follow toggles) | Top-bar RADAR · AUTO/LOCKED/MANUAL indicator (read-only) | — |
| Alerts visibility policy | Alert Settings panel (⚙) | Workspace overlays assign layer visibility only | — |

## Verification of the rule
Contract test (`test-phase27a-single-ownership.mjs`) asserts:
card has no palette `<select>`, no Fast Scan checkbox, no model
buttons; Settings has no palette select/import input; each former
surface renders its `data-*-owner-status` chip with a deep link;
owners retain their controls.
