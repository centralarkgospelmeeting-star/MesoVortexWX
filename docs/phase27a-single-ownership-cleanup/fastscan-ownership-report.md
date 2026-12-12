# Phase 27A FastScan Ownership Report

##Before
Fast Scan on/off was controlled from two surfaces bound to the same
state: the WeatherWise card checkbox ("Fast Scan (verified scan
reveal)") and the Radar Workspace Display toggle (added Phase 25B so
the control existed in Forecaster/Expert mode). Two answers to
"which one should I use?", plus the read-only map FASTSCAN chip.

##After (single owner)
- **Owner:** Radar Workspace → Display → Fast Scan toggle
  (10s polling + verified reveal; unchanged semantics).
- **Card:** status row (`data-fastscan-owner-status`):
  "Fast Scan: ON/OFF" + "Settings…" deep link to the workspace
  Display section. No checkbox.
- **Map chip:** unchanged read-only status
  (FASTSCAN READY verified-time / LIVE ONLY), never a control.

##Verification
Contract test (no card checkbox/handler; workspace toggle retained;
page no longer passes a card toggle handler) + live check that the
card status flips with the workspace toggle.
