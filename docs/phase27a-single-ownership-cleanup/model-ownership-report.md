# Phase 27A Model Ownership Report

##Before
Model + field selection existed twice:
1. WeatherWise card Models-mode lists (model buttons, field grid)
2. Models panel selects (Model / Product / Run / Forecast Hour),
   beneath the ForecastWorkspace capability matrix

##After (single owner)
- **Owner:** Models panel (☰ → Model data): model, field, run and
  forecast-hour selects + ForecastWorkspace matrix/comparison.
- **Card Models mode:** read-only status
  (`data-model-owner-status`) — current model · field as text —
  plus "Change model…" deep link (`onOpenModelControls` →
  `setOpenPanel('Models')`). The map layer + VERIFIED chip are
  unchanged (status, not control).

##Why the panel, not the card
The panel already owns run/forecast-hour (card never had them) and
the capability matrix that explains availability; splitting run/hour
from model/field across surfaces was the actual confusion. The card
keeps the one-glance "what am I looking at" status.

##Verification
Contract test (no model/field buttons in card render; deep-link
wired at both card usages) + live Models-tab check in
`verification.md`.
