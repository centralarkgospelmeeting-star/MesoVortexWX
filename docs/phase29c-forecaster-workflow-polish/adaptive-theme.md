# Phase 29C Adaptive Day/Night Theme (Implemented, Basemap Scope)

## Scope decision
Implemented as **basemap-only adaptive** (the low-risk form proposed
in Phase 27): UI chrome stays dark; the map basemap follows
sunrise/sunset at the map center. Full UI light theme remains future
work (hard-coded dark surfaces throughout).

## Implementation
- `lib/solar.ts`: NOAA fractional-year sunrise/sunset (~1–2 min
  accuracy), polar day/night handling. Verified: NYC 2026-06-21
  09:24Z/00:30Z (05:24/20:30 EDT), London 2026-12-21 08:03/15:53Z,
  Tromsø polar day/night, OKC day/night sanity.
- `themeMode` preference (`night` default | `day` | `adaptive`),
  persisted in user prefs. Manual Dark/Light menu picks set
  night/day and exit Adaptive; the new menu **Adaptive** button
  (`data-theme-adaptive`) opts in.
- Effect on map-center change: computes `isDaytimeAt(center)` and
  flips basemap light/custom-weather only when the period changes
  (no tile thrash while panning within one period).

## Verification
Solar unit values above (asserted in contract test via known
sunrise/sunset windows); live: Adaptive menu button present and
selecting it applies the computed basemap for the current center.
