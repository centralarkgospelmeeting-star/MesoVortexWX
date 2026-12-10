# Phase 23 — Operational Readiness Scorecard

Scale: **READY** (a user can execute the scenario start-to-finish now),
**PARTIAL** (core steps work, a stated limitation blocks parts), **NOT READY**
(the scenario cannot be executed with verified data). Scored from the measured
evidence in the eight audit reports; nothing is scored by feature count.

| Area | Score | Basis |
| --- | --- | --- |
| Radar Readiness | **9 / 10** | fast warning→radar (1.28 s), site switch 754 ms, product switch 34–893 ms, honest failure states; −1 for single-radar scope and 19 s cold volume |
| Warning Readiness | **8 / 10** | live rail + polygons, warning click jumps and addresses the nearest site; −2 for untested large-outbreak list performance and no archive replay |
| Forecast Readiness | **2 / 10** | no sounding/hodograph/indices (`503`, `WEATHERPOWER_API_KEY`); surface obs (1,106/1,106) and outlooks partially substitute |
| Lightning Readiness | **1 / 10** | GLM unavailable; workspace honest but empty |
| Tropical Readiness | **6 / 10** | NHC + JTWC live, storm layer works; forced satellite tab, no jump-to-storm |
| Winter Readiness | **5 / 10** | surface obs strong, radar strong; vertical profile missing |
| Broadcast Readiness | **6 / 10** | mode, toolbar, full-screen alert and presenter work; not an enforced safe frame |
| Storm-Chasing Readiness | **5 / 10** | radar/site/product cycle is chaser-fast, roads present; no lightning, no vehicle layout |
| Severe (convective) Readiness | **6 / 10** | radar + warnings + outlooks fast; lightning and MesoAI latency limit assessment |
| Tornado Readiness | **5 / 10** | velocity/CC fast; rotation analysis is a proxy, no tracking, no reports in the run |
| Flood Readiness | **6 / 10** | ERO + QPE + warnings live; workflow spread across three surfaces |

## Overall Operational Readiness: **6 / 10 — PARTIAL, radar-grade, forecast-limited**

### Would the five user classes trust this during an actual event?

| User | Answer | Why (evidence) |
| --- | --- | --- |
| Weather enthusiast | **Yes** | radar/warnings/outlooks are fast and honest; missing lightning/soundings are labelled, not faked |
| Emergency manager | **Mostly** | warning navigation and radar view are trustworthy; lightning and analysis latency limit situational assessment |
| Storm chaser | **Partially** | radar/site/product loop is fast (34 ms product switch), roads present; no lightning, no strike-rate trend, MesoAI ~12.6 s late |
| Broadcaster | **Partially** | broadcast machinery works and never puts unlabelled data on screen; no enforced minimal safe frame |
| Forecaster | **No** | no vertical profile data at all, so profile-based decisions cannot be made; nowcast (radar/outlooks/obs) works |

### The single sentence answer

A forecaster could not yet make sounding-based decisions on this workstation,
but every user class could trust what it *does* show, because the
absent inputs are stated as absent rather than filled in — and the radar core
they would come back to is the fastest part of the product.