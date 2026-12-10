# Phase 23 — Friction Report

Every place a user pauses and asks **"where is it?"** or **"why did that
happen?"**, classified P0 (blocks the workflow) / P1 (costs seconds and
attention) / P2 (polish).

## P0 — blocks or derails an operational decision

| # | Friction | Evidence |
| --- | --- | --- |
| F1 | **Lightning is unavailable and the app never says so until the workspace is opened.** The map shows a small in-layer label; the menu still offers "GLM Lightning". During a convective event, lightning is a primary input. | `07-lightning-workspace.png`; `/api/lightning/glm` → `available=false` |
| F2 | **No sounding/hodograph/indices at all.** The Atmospheric Analysis panel renders `NO SOUNDING PROFILE`, `NO WIND PROFILE`, every index `DATA UNAVAILABLE` and still says `ATMOSPHERIC ANALYSIS · LOADING…` (a permanently loading state). | `21-forecaster-workspace.png`; `/api/sounding` → 503 |
| F3 | **MesoAI takes ~12.6 s** (and its watcher ~30.4 s) before any answer exists; the panel sits on `Reading verified sources…`. During a fast event this is a stall between seeing and understanding. | `08-mesoai-analysis.png`; API probe |
| F4 | **Rotation analysis is a labelled proxy, not an algorithm.** The operator still performs the visual couplet diagnosis; nothing tracks a mesocyclone over time. | method strings in `lib/radar/storm-analysis.ts` |

## P1 — costs seconds and attention

| # | Friction | Evidence |
| --- | --- | --- |
| F5 | **Cross-section mode gives no instruction.** After clicking `XSEC cross-section` there is no hint, no cursor change and no toolbar; a line drag is expected but never announced (6.8 s observed with no feedback). | `18-xsec-draw-mode.png` |
| F6 | **The HSI dashboard entry is labelled just "HSI"** in the menu, next to "Show Hazard Severity Index (HSI)" which opens the rail panel — two controls, near-identical names, different surfaces. | menu inspection; `16-hsi-panel.png` vs `17-hsi-dashboard-full.png` |
| F7 | **Flood tools are spread across three surfaces.** Settings → Flooding links to Radar Workspace (QPE), Toolbox (basin tools) and Outlooks (ERO); no single flood surface exists. | `app/page.tsx` settings section |
| F8 | **HSI reports `DATA INCOMPLETE` / low confidence** and 34 unavailable inputs in the national scale, so it costs a read without contributing when inputs are missing. | `17-hsi-dashboard-full.png` |
| F9 | **Entering modes changes the radar away.** Tropical Mode forces the satellite tab; a radar user must return manually. | tropical audit |
| F10 | **Broadcast mode is not a safe frame.** Panels opened beforehand stay open and `LOADING …` chips remain visible on the on-air frame. | `23-broadcast-mode.png` |
| F11 | **Panel-open latency is uneven** (surface obs 3.5 s, toolbox 5.5 s, dashboard 5.7 s) with no progress indication for the slow ones. | timing report |
| F12 | **Cold volume (19 s)** still lands on the first view of a new site; hover warming (Phase 22) helps only for sites the pointer has already visited. | API probe; Phase 22 |

## P2 — polish

| # | Friction |
| --- | --- |
| F13 | Many section links in Settings now point at the owning workspace instead of holding the control — honest, but the operator must follow the link. |
| F14 | The compact radar strip keeps site/product/tilt in narrow columns; labels truncate ("Super-Resolution Reflect…") until hovered. |
| F15 | No vehicle-mode / minimum layout for driving use; full-screen exists but keeps the app's chrome. |
| F16 | Menu grouping mixes modes, tools and settings sections in one scroll, so entries are found by reading. |
| F17 | "Hide/Show" menu labels flip per state, so muscle memory targets move. |

## What did *not* cause friction (audited clean)

- Warning → radar jump (1,276 ms) and site switch (754 ms) never confused the
  operator; the `LOADING … RADAR` chip explains the gap instead of showing stale
  data (Phase 22).
- Product switching never produced a blank or unexplained state.
- Every unavailable feed found in this audit was explicitly labelled
  `DATA UNAVAILABLE` with a reason — no silent gaps, no zeros.