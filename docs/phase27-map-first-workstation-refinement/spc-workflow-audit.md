# Phase 27 SPC Workflow Audit

##User report
Convective outlook workflow feels weaker than expected. Verified
each product against the live routes + UI product list
(`lib/outlooks.ts`: `spc_convective`, `spc_fire`, `wpc_ero`, …).

##Live probe results (this phase, prod :3000)

| Product | Endpoint | Live result | Classification |
|---|---|---|---|
| Categorical (Day 1–3) | `/api/spc/outlooks?day=N` | 200, real GeoJSON (e.g. Day 1 "General Thunderstorms Risk", VALID/EXPIRE/forecaster props) | **WORKING** |
| Tornado (probabilistic) | SPC `day{1,2}otlk_torn.nolyr.geojson` | File exists (Day 1: "2% Tornado Risk"); route now serves it via `?hazard=tornado`; Day 3 correctly 404 upstream (SPC publishes no Day-3 hazards) | **PARTIAL** — endpoint real; Outlooks UI has no hazard picker yet |
| Wind (probabilistic) | `day{1,2}otlk_wind…` | Day 1 "5% Wind Risk" served via `?hazard=wind` | **PARTIAL** (same UI gap) |
| Hail (probabilistic) | `day{1,2}otlk_hail…` | Day 1 "5% Hail Risk" served via `?hazard=hail` | **PARTIAL** (same UI gap) |
| Fire Weather | `/api/spc/fire-outlooks` | 200, `ok:true`, features [] today (no fire polygons in current issuance — valid empty, not an error) | **WORKING** |
| ERO (WPC Excessive Rainfall) | `/api/wpc/ero?day=1..5` | Day 1/2/3 → 200, 1–2 features, `ok:true` | **WORKING** |

##Root cause of the "weaker" feeling (before fix)
The outlooks route hard-coded the **categorical** GeoJSON per day and
silently ignored any hazard parameter — `?product=tornado` returned
the categorical layer as if it were the tornado layer (verified live
pre-fix: identical geometry). Users expecting tornado/wind/hail
breakouts saw only general thunderstorm polygons.

##Fix implemented
`app/api/spc/outlooks/route.ts` now accepts
`?hazard=categorical|tornado|torn|wind|hail` (default categorical),
maps to the real SPC `day{N}otlk_{cat,torn,wind,hail}.nolyr.geojson`
files, rejects invalid hazards with an honest 400, and stamps
`_meta.hazard`. Day-3 hazards surface the upstream 404 as an honest
error payload (SPC publishes none). Verified live for all four
hazards + invalid-hazard rejection.

##Remaining gap (honest)
The Outlooks UI product list still exposes a single "SPC Convective
Outlook" entry — no hazard picker. Endpoint capability now exists;
wiring a hazard selector into the Outlooks panel is a separate
one-at-a-time change (tracked here, not bundled into this audit).
Until then Tornado/Wind/Hail classify **PARTIAL**, not WORKING.
