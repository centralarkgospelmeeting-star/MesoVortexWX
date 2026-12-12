# Phase 25A Auto Radar UX Report

## User feedback addressed
"Auto radar works, but metro areas still feel overly sensitive"
(OKC / DFW / Chicago), and the operator cannot tell at a glance why the
radar changed.

## Audit (before fix)
- Ownership model (unchanged, validated Phase 25): NEXRAD-only,
  gain ≥30 km (≥45 km inside 180 km ownership radius), 2 s settle,
  explicit lock. Field simulation passed all five metros with zero
  thrash — the *feeling* of sensitivity comes from unexplained rare
  handoffs plus no visible state, not from oscillation.
- Lock control existed only inside the Radar Workspace; auto-follow
  state likewise. With the workspace closed: nothing in the chrome said
  AUTO vs LOCKED vs MANUAL.

## Fix (implemented)
Persistent top-bar indicator (`app/page.tsx`, in `data-top-nav`, always
visible next to the basemap control):

- `data-auto-radar-mode` = `LOCKED` when `radarLocked`, else `AUTO` when
  `autoRadar`, else `MANUAL` — rendered as **RADAR · AUTO / LOCKED /
  MANUAL** with mode color (emerald/amber/slate) and a title explaining
  the behavior ("Radar locked: the site will not change while you pan…",
  "Auto radar: the site follows the nearest NEXRAD…", "Manual radar:
  auto-follow is off…").
- The workspace toggle/lock controls remain the place to *change* the
  mode; the chip makes the current mode and its meaning unmissable.

## Verification
- `scripts/test-phase25a-user-feedback.mjs` asserts the indicator, its
  derivation from `radarLocked`/`autoRadar`, and its top-nav placement.
- Browser (prod): `document.querySelector('[data-auto-radar-mode]')`
  present after load with no React/hydration errors.

## Residual metro sensitivity (honest)
Ownership is still a distance/settle heuristic: a legitimate handoff at a
metro boundary (e.g. KOUN→KTLX after a long pan with >45 km gain) will
still occur — now explained by the indicator's AUTO state. Storm-aware
ownership remains a future refinement, not implemented here.
