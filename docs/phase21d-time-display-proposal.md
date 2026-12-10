# Phase 21D — Local + Zulu Time Proposal

Part 8. Local time and Zulu.

## 1. Why both

Severe-weather time is spoken in two clocks: Zulu for products (scan times,
SPC outlook valid times, GLM windows) and local for the public and the operator's
own shift. Today Zulu exists only inside a FastScan chip; local time is absent
entirely.

| User | Need |
|---|---|
| Forecaster | Zulu, to match `scanTime`, outlook valid times and the GLM 5-minute window |
| Broadcaster | local with the zone letter, readable on air |
| Storm chaser | local + zone while driving, and whether a warning expires before arrival |

## 2. Best placement

Recommended: **one clock cluster in the header, right of the search button** —
the only element that is always visible in every layout (verified in single,
expert 2/3/4-pane and quad layouts; panes never cover it).

```
[ 4:13 PM CST ]  [ 2213Z ]
```

Format rules (deterministic, `Intl`-based):

- **Local**: `h:mm AM/PM` + `ZoneAbbreviation`, from the **map centre's** time
  zone, not the browser's — a chaser in Memphis watching Oklahoma needs
  Oklahoma's clock.
- **Zulu**: `HHMM` + literal `Z`, from `Date.UTC*` parts, zero-padded. Never
  `AM/PM` in Zulu: `12:00 AM Z` is ambiguous on air.

Rejected placements:

- the footer: measurable — it is below the fold at 1000 px and a different
  landmark from the controls;
- a floating map chip: competes with the 10+ existing `z-30` chips;
- Settings only: a setting that displays a clock makes the operator hunt for the
  time.

## 3. Implementation shape

- `lib/ui/clock.ts`: `formatLocalTime(date, lat, lon)`, `formatZulu(date)`,
  `zoneAbbreviation(lat, lon, date)` — pure, no I/O.
- One 1 s interval in `app/page.tsx` writing through a ref to a single `<time>`
  element, so a clock tick never re-renders the workstation (the same imperative
  pattern the map and this phase's theme proposal use).
- Optional third token, off by default, in Display & Map: the active radar's last
  verified scan time in local time, so data age is visible at a glance.

## 4. Verification plan

- `scripts/test-phase21d-clock.mjs`: `formatZulu(new Date('2026-12-09T22:13:00Z')) === '2213Z'`; zero padding at `00:13Z`; `zoneAbbreviation` for
  Little Rock is `CST` in January and `CDT` in July; the tick writes through a
  ref (no React re-render).
- Broadcast usability: the clock tokens must be ≥ 14 px in broadcast mode, which
  now hides operator chrome and could otherwise hide the clock.
- No account work; the show/hide preference lives in the existing prefs blob.

## 5. Least clutter

Two pills, monospace, 11–12 px, in the existing header gap. No new panel, no new
drawer entry, no extra row.