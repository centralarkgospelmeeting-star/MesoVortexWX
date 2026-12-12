# Phase 27 Adaptive Theme Proposal (Design Only — Not Implemented)

##Modes
- **Day:** light basemap style, light UI surfaces where applicable.
- **Night:** current dark theme (default today).
- **Adaptive:** automatic Day/Night from local sunrise/sunset at the
  map center (or selected location), with hysteresis so twilight
  transitions don't flicker.

##Feasibility (existing building blocks)
- Basemap styles already include dark/light variants via
  `buildBasemapStyle` + basemap selector (`custom-weather`, dark,
  light…), and the menu exposes a Dark/Light toggle — Adaptive needs
  a third state in the same preference (`themeMode: 'day' | 'night' |
  'adaptive'`), persisted like other prefs.
- Sunrise/sunset computation is pure astronomy math (NOAA solar
  calculator algorithm): ~60 lines, no dataset/API dependency,
  deterministic and testable. Inputs: map-center lat/lon + local
  time/date. Edge cases: polar day/night (clamp to day/night),
  missing geolocation (fall back to Night, today's default).
- Transition: switch basemap style + `dark` class/root token swap at
  civil-twilight boundaries; radar/satellite/warning layers are
  theme-independent and unaffected.

##UX rules (WeatherWise preservation)
- Default stays **Night** (zero behavior change for existing users).
- Adaptive is opt-in from the existing Dark/Light menu control
  (segmented Day/Adaptive/Night) — no new panel, no extra clicks in
  the default path.
- Manual override always wins until the next solar boundary.
- Show next-switch time in the tooltip ("Night until 06:12") so the
  change is never surprising during operations.

##Cost/risk
Low: style swap already exists for basemap changes; main risks are
mid-operation theme flips (mitigated by hysteresis + manual override)
and light-theme label contrast over bright radar (mitigated by the
Phase 27 label-above-radar ordering).

##Recommendation
Implement only after the Phase 26/27 duplicate-surface cleanups, as a
single-preference change with solar-math unit tests. Not built in
Phase 27 (design-only per scope).
