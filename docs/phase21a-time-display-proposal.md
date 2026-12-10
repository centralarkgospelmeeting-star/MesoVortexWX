# Phase 21A — Local + Zulu Time Display Proposal

Part 7. Add local time and Zulu (UTC) time, e.g. `4:13 PM CST` / `2213Z`.

## 1. Why both, and for whom

Severe weather time is spoken in three clocks at once: Zulu for products, local
for the public, and "storm-relative" for the operator's own shift window. The app
already emits Zulu everywhere in its data (`scanTime: "…Z"`, product labels,
frame labels) and nowhere in its chrome.

| User | What they need | Measured today |
|---|---|---|
| **Broadcaster** | a clock they can read on air, in local time, with the zone letter | No clock in the UI at all; broadcast mode only enlarges type (`globals.css .broadcast-mode`) |
| **Forecaster** | Zulu to match SPC/NWS product timestamps and the GLM window | `scanTime` appears inside the FastScan chip text only (`VERIFIED … UTC`) |
| **Storm chaser** | local time + zone while driving, and whether the warning expires before they arrive | Alert expiry is relative ("Expires in 11h 43m") — good — but no absolute clock |

## 2. Best placement

Recommended: **one clock cluster in the header, right of the search button** —
the one element that is always visible in every layout (verified: the header
renders in single, expert 2/3/4-pane and quad layouts; panes never cover it).

```
[ 4:13 PM CST ]  [ 2213Z ]
   local · zone      Zulu
```

Format rules (all deterministic, `Intl`-based):

- Local: `h:mm AM/PM` + `ZoneAbbreviation` (e.g. `CST`, `CDT`, `AKST`), from the
  map centre's time zone, not the browser's — a chaser in Memphis watching
  Oklahoma needs Oklahoma's clock.
- Zulu: `HHMM` + literal `Z`, from `Date.UTC*` parts, zero-padded. Never
  `Intl` with `timeZone: 'UTC'` and `AM/PM`, because `12:00 AM Z` is ambiguous on
  air.
- Optional third token, hidden by default, toggled in Display & Map: the active
  radar's **last verified scan time** in local time, so the operator can see
  data age at a glance.

Rejected placements:

- The footer: measurable — `app/page.tsx` renders a footer with the Psalm and
  credits; a clock there is below the fold at 1000 px height and is a different
  landmark than the controls.
- A floating map chip: competes with the 10+ existing map chips (`z-30` band) and
  disappears with the panels.
- Settings only: a setting that displays a clock makes the operator hunt for the
  time.

## 3. Implementation shape

- `lib/ui/clock.ts` — `formatLocalTime(date, lat, lon)`, `formatZulu(date)`,
  `zoneAbbreviation(lat, lon, date)`. Pure functions, no I/O.
- One `useEffect` interval (1 s) in `app/page.tsx` writing to a single `<time>`
  element via a ref, so a clock tick never re-renders the workstation (the same
  imperative pattern the map already uses to stay off React's render path).
- The zone is resolved from the map centre with `Intl.DateTimeFormat`
  `timeZone` lookup — no geo database; `Intl` already carries the zone polygons.

## 4. Verification plan

- `scripts/test-phase21a-time-display.mjs`: `formatZulu(new Date('2026-12-09T22:13:00Z')) === '2213Z'`; zero padding at `00:13Z`; `zoneAbbreviation` for Little Rock in January is `CST` and in July is `CDT`; the clock updates without a React re-render (assert the interval writes through a ref).
- Broadcast usability: the clock tokens must be ≥ 14 px in broadcast mode (the
  mode already enlarges 10 px → 12 px; the clock gets its own broadcast class).
- No account work; the preference (show/hide scan age) lives in the existing
  prefs blob.