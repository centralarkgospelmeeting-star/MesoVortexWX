# Phase 29A Per-Workspace Overlay Memory + Panel Size Audit

## Per-workspace overlay memory — FIXED (was missing)
- **Before:** one global overlay set (warnings/watches/MCD/lightning/
  range rings/counties/spotters/reports/LSR/METARs/storm tracks/
  hurricanes/tornado analysis) shared by Radar, Satellite, Outlooks
  and Models tabs — toggling in one workspace leaked into all.
- **After:** snapshot-on-switch memory in `app/page.tsx`
  (`overlayMemoryRef`): leaving a tab saves its overlay toggles;
  entering a tab restores its own snapshot if one exists.
- **Live verification:** Radar warnings OFF → Satellite inherits OFF,
  toggled ON there → back to Radar: warnings OFF again (Radar
  snapshot restored). Session-scoped (not persisted across reloads),
  matching the "remember during operations" requirement without new
  storage semantics.

## Radar control panel size audit
Measured at 510×593 test viewport (before):
- Radar Workspace drawer: `w-[calc(100vw-1rem)]` below sm = **494px
  (97% of viewport)** — effectively full-screen, map invisible.
- Expanded radar card panel: `w-[min(22rem,…)] max-h-[min(60vh,32rem)]`.

Fixes (density only):
- Workspace width: `w-[min(24rem,calc(100vw-1rem))]` base,
  `sm:w-[min(28rem,calc(60vw-1rem))]` (was 30rem) — at 510px: 384px
  (75%), leaving a map edge visible; desktop 480→448px.
- Expanded card panel (Phase 29): 22rem/60vh → 20rem/54vh caps.
- Compact bottom bar already viewport-fit with internal scroll
  (Phase 29).

Weather remains dominant: panels overlay (don't consume layout
height) after Phase 28, and now also don't span the full width at
small viewports.
