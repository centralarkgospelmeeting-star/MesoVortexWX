# Phase 22 — Workstation Comparison (technical reasons only)

The question is honest and specific: *during active weather, what would still
make a serious user choose a different workstation?* This is a capability
assessment against mature radar-analysis platforms (desktop supercell-analysis
suites, government AWIPS-class workstations, enthusiast mobile radar apps,
commercial web platforms). No design or branding element is copied, and no
competitor feature is claimed without a matching gap in this codebase.

Evidence column cites only what exists in this repository. "Phase 21D" refers to
previously measured behaviour recorded in `docs/phase21d-verification.md`.

## P0 — would stop an operational user during a warning

### P0-1. No archive or verified loop playback
Evidence: loop is explicitly disabled (`title="LIVE ONLY - no verified archive
loop"`); storm analysis returns `quality.archive: false`, `liveOnly: true`.
Impact: a tornado warning issued at 03:10 and ending at 03:30 cannot be
re-examined at 09:00. Mature workstations replay Level II/Level III volumes for
hours to days with scan-to-scan alignment.
This is the largest single functional gap remaining, and it is a data/integrity
constraint (this project only renders verified live feeds), not a performance
issue.

### P0-2. Objective algorithm suite: no calibrated tracking, hail sizing or motion products
Evidence: `lib/radar/storm-analysis.ts` method strings state plainly that the
couplet screen is "not a tornado detector", the NROT implementation is
"NROT-style … not GR2 Analyst NROT", velocity is continuity-dealiased but
"not ROC/RPG 2DVDA", reflectivity is a "measured REF gate distribution", and
altitude/terrain corrections are absent (`terrainCorrectedHeights: false`,
`stormMotionCorrected: false`).
Impact: an operator wants a TVS/algorithm chain with a track history, hail
diameter estimates and projected storm motion. Screening diagnostics with
honest caveats are not the same product as a maintained, calibrated algorithm
library.

### P0-3. Lightning data is currently unavailable
Evidence: `docs/screenshots/phase22/08-lightning-workspace.png` shows
`DATA UNAVAILABLE - GLM parser/runtime not available` and the workspace
explicitly refuses to display zeros.
Impact: for convective storm confirmation, flash-rate trends are a primary
tool. Honest absence is correct, but it is a real capability gap during the
exact scenario this phase optimises for.

### P0-4. Regional, multi-radar interactive analysis depth
Evidence: the live rendered product is a single radar (`quality.singleRadar:
true`), range rings cap interaction at 460 km, and the volume cache is
`VOLUME_CACHE_MAX = 4` sites. A CONUS workflow that touches ten sites re-decodes
each one (Phase 22: 5.1 s of worker decode, 78% of the cold cost).
Impact: storm-scale work over a multi-state outbreak means re-visiting sites and
paying a decode each time.

### P0-5. 3-D / height-space products are not terrain-corrected
Evidence: the cross-section is a live Level II reflectivity plane on a radar
axis (see the 460 km guard in `app/page.tsx`), and
`quality.terrainCorrectedHeights: false`.
Impact: contour/height-of-top, storm-top, and terrain-aware slice products are
assumed available in mature workstations.

## P1 — strong but noticeably behind

### P1-1. Cold-site decode latency dominates a first look
Evidence: `docs/phase22-cold-site-latency.md` — 6.5 s cold, of which decode
5.1 s (78.3%). Warm interactions are 4–334 ms.
Impact: an operator drifting across several counties meets one cold decode per
new site.

### P1-2. Model/ensemble coverage is limited to verified fields
Evidence: `lib/model-registry.ts` marks significant vertical-velocity and
ensemble fields `NEEDS_SOURCE`/`RESTRICTED` with reasons.
Impact: no ensemble plume or postage-stamp interaction for spread judgment.

### P1-3. Scale limits on alert polygon handling
Evidence: the live feed carried 384 alerts / 164 warnings during this phase; the
map renders all selected polygons client-side.
Impact: a large outbreak with hundreds of active polygons is where client-side
limitations would appear before they would on a dedicated desktop app.

### P1-4. Export, print and recommendation output
Evidence: reports exist as ephemeral renderings and spotter reports; there is no
one-click warning-ready analysis package (map + numbers + method statement).
Impact: amateur and office workflows both benefit from a formatted output.

### P1-5. Station/profiling provenance
Evidence: skew-T/inspection tools exist and METAR/ASOS are wired, but there is
no integrated radiosonde ascent browser with parcel diagnostics to compare
against observed soundings on-site.

## P2 — quality-of-life differences

- Keyboard density, layout persistence across sessions, and multi-monitor
  behaviour are desktop-first luxuries in this build.
- Mobile/touch parity is limited: "Install MesoVortexWX" app mode is supported
  but the desktop layout is the primary target.
- Collaboration by design does not exist here (no accounts, no cloud sync), so
  team awareness depends on in-app spotter networking rather than shared state.
- Palette/annotation customisation is present but nowhere near a desktop
  app's weight.

## Where this workstation is stronger (relevant evidence)

- **Honest empty states and failure reporting.** Every failure path measured in
  this phase names the cause and the action; an unavailable feed is never shown
  as zero or as blank ("an empty layer and a missing feed are different
  findings"). This is rarer than it should be in the platforms listed above.
- **No fabricated data.** Verified-source labelling, `liveOnly: true`,
  publication of the verification chain (`npm run test:verify`), and explicit
  method statements for every derived diagnostic.
- **Responsiveness.** Phase 21D removed the freezes; Phase 22 additionally keeps
  the event loop ticking during a 5 s storm analysis (17 event-loop ticks
  measured during 4.7 s of analysis).
- **Auditable cost.** `Server-Timing` on every Level II tile exposes
  index/download/decode/render independently, so latency claims are checkable
  rather than asserted.