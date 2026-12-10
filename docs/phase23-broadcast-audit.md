# Phase 23 — Broadcast Workflow Audit

Scenario: Broadcast Mode, workspace clarity, screen cleanliness, on-air
readiness. Classification: WORKING / PARTIAL / UNAVAILABLE.

## Entry points and measured behaviour

| Capability | Classification | Evidence |
| --- | --- | --- |
| Enter/exit Broadcast Mode from the menu | **WORKING** | `data-menu-broadcast` toggle; `[data-broadcast="true"]` observed, ~0.8 s from a clean state |
| Simplified broadcast toolbar | **WORKING** | `[data-broadcast-controls]` with Broadcast badge, Presenter mode, Full-screen alert, Browser fullscreen, Exit broadcast (`23-broadcast-mode.png`) |
| Full-screen alert graphic | **WORKING (route)** | `BroadcastAlertGraphic` rendered from the alert rail; alert data live (395 alerts) |
| Presenter mode | **WORKING** | `[data-presenter]` set alongside broadcast |
| Radar + satellite pairing for on-air | **PARTIAL** | possible (Expert mode with synced pan/zoom), but Tropical Mode forces the satellite tab, so pairing must be built manually |
| Screen cleanliness in broadcast | **PARTIAL** | the toolbar and chrome are reduced, but the left menu, radar control strip, panel chrome and install button remain visible; the observed broadcast frame still showed `LOADING LZK` chips and an open atmospheric-analysis panel (`23-broadcast-mode.png`) |
| On-air readiness (no untrusted items on screen) | **PARTIAL** | unavailable items are labelled honestly on-air (`LIGHTNING DATA UNAVAILABLE · GLM interpreter not available`, `NO SOUNDING PROFILE`), which is safe but not clean |
| Lightning on-air | **UNAVAILABLE** | GLM interpreter not available |
| Soundings on-air | **UNAVAILABLE** | `WEATHERPOWER_API_KEY` not configured |

## Findings

1. Broadcast mode works as a *switch* and a toolbar, but it is not a strict
   on-air safe-frame: nothing forces the workspace into a minimal layout, and
   the panels opened before entering broadcast stay open. **P1.**
2. Nothing fabricated reaches the on-air frame; every unavailable item is
   labelled in place. This is the strongest trust property in the audit. **No
   issue.**
3. Presenter + full-screen alert + browser fullscreen give the essentials for a
   streamed cut-in. **WORKING.**

## Verdict

**PARTIAL** — the machinery exists and is honest; on-air discipline (a true
minimal layout, no stray "LOADING" chips, no open analysis panels) is not
enforced by the mode itself.