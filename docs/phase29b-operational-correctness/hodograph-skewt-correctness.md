# Phase 29B Hodograph + Skew-T Correctness

## Skew-T (continued from Phase 29A fix)
Verified the Phase 29A transform is mathematically sound:
- Pressure: `y(p)` logarithmic between 1000–200mb (gridlines at
  1000/850/700/500/400/300/200 now correctly spaced, denser aloft).
- Isotherms: `x(T,p)` shifts +40°C per pressure decade → straight
  sloped isotherms every 10°C with numeric labels; temperature and
  dewpoint traces and both parcel paths (surface + mixed-layer,
  dashed amber) plot through the same transform, so chart and
  indices cannot disagree.
- Wind barbs: shaft direction correct (toward FROM-direction);
  feather count = round(kt/10) with no half-barb convention —
  coarse (±5kt) but honest; logged as minor, unchanged.

Verdict: **WORKING** (presentation now matches the data's physics).

## Hodograph (audited this phase)
Math verified correct:
- Components `u = −spd·sin(dir)`, `v = −spd·cos(dir)` (FROM convention),
  plotted `px = cx + u·s`, `py = cy − v·s` (north up) ✓.
- Storm-relative trace subtracts the (now corrected) Bunkers motion ✓.
- 1/3/6 km layer markers use nearest measured level to the target
  height-inclusive of ground offset ✓.

Defects found & fixed:
1. **Trace plotted full depth (to 200mb) while labeled "0–6 km"** —
   the dense scribble from Phase 27B's log. Now traces (ground +
   storm-relative) are filtered to 0–6 km AGL, matching the label
   and the shear/SRH layers being diagnosed.
2. **No axis/ring labels** — speed rings (10/20/30/50kt) were
   unreadable and cardinals absent. Added ring value labels and
   N/E/S/W markers.
3. **No storm-motion marker** on the ground-relative hodograph —
   added pink motion point.

Verdict: **WORKING** after fixes (speed scale is dynamic per sounding
via ring labels, so values remain readable).
