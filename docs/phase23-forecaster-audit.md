# Phase 23 — Forecaster Workflow Audit

Scenario: soundings, hodographs, models, outlooks, radar, satellite. Question:
can forecast decisions be made efficiently?

## Measured state of each input

| Input | State | Evidence |
| --- | --- | --- |
| Soundings | **NOT READY** — `503`, `DATA UNAVAILABLE - WEATHERPOWER_API_KEY is not configured on the server`; the panel shows `NO SOUNDING PROFILE` and `NO WIND PROFILE` | `21-forecaster-workspace.png` |
| Hodograph | **NOT READY** — `HODOGRAPH · 0-1/0-3/0-6 km` renders as a frame with `DATA UNAVAILABLE` wind levels | `21-forecaster-workspace.png` |
| SRH / shear indices | **NOT READY** — all `DATA UNAVAILABLE - storm motion real winds. No synthetic SRH` | `21-forecaster-workspace.png` |
| Models | **PARTIAL/WORKING** — fields are exposed with explicit status (`READY_NOW`, `NEEDS_SOURCE`, `RESTRICTED`); temperature/precip-type work, vertical velocity and ensembles do not | Models surface; `lib/model-registry.ts` |
| Outlooks (SPC convective, ERO, fire, drought) | **WORKING** — Day 1 convective in 27 ms, ERO in 31 ms, MCD in 267 ms | API probe |
| Radar | **WORKING** — Level II moments, 4 tilts, warm switches in 34–893 ms | timing report |
| Satellite | **WORKING** — verified GOES platforms/products; the entry point forces the satellite tab (see tropical audit) | tropical audit |

## Efficiency of a forecast decision

A profile-based decision (instability, shear, storm mode) **cannot be made here**
because the vertical-profile inputs are absent; the workstation substitutes
surface observations (1,106/1,106 plotted), radar, outlooks and models. A
nowcast/decision-support question ("where is the hail/rotation core") **can** be
answered quickly (radar products, MesoAI screening, HSI ranking).

## Findings

1. **Soundings are the missing keystone** for this user class. The substitute
   surface observations are excellent, but no vertical profile = no CAPE/CINH/
   shear diagnosis, and nothing on screen pretends otherwise. **P0 for
   forecasters.**
2. **Entering forecaster mode is one click** (`Open Forecaster Workspace`, 1,960
   ms) and gives Expert radar+satellite plus the analysis panel — a good
   layout, starved of data. **No friction.**
3. **Model field honesty** is a trust positive: fields that cannot be verified
   are labelled rather than half-rendered.
4. **MesoAI's ~12.6 s** latency discourages use as a live decision aid; it is
   best used as a debrief document.

## Verdict

**PARTIAL.** Radar, outlooks, satellite and observations support nowcast
workflow decisions; forecast (profile-based) decisions cannot be made with data
this workstation can verify.