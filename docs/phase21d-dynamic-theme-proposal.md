# Phase 21D — Dynamic Theme Proposal

Part 7. Day / Adaptive / Night.

## 1. Feasibility: yes, no new dependencies

| Requirement | What exists today |
|---|---|
| Location | `mapCenter` is already published by the map (`onCameraChange`) and drives auto radar |
| Sunrise/sunset | pure astronomical maths (declination, equation of time, hour angle) — ~40 lines, no I/O |
| A token surface | `app/globals.css` + Tailwind classes; panels already share `PANEL_Z`/`PANEL_CHROME` |
| Gradual transition | `transition-*` utilities exist; the radar raster already cross-fades |
| Mode selection | a single state + `DEFAULT_PREFS` entry |

No geolocation permission, no new dataset, no API key, no account.

## 2. Design

### 2.1 Solar position

`lib/ui/solar.ts`:

```ts
export type SolarDay = { sunriseUtc: Date | null; sunsetUtc: Date | null; solarNoonUtc: Date };
export function solarDay(lat: number, lon: number, at: Date): SolarDay;
export function daylightFactor(day: SolarDay, at: Date): number; // 0 night … 1 day
```

NOAA's approximation is accurate to ~1 minute for mid-latitudes, which is far
inside the tolerance of a visual theme. Polar day/night returns `null` sunrise or
sunset, and the theme pins to day or night — stated in the UI rather than
guessing.

### 2.2 Tokens

A `data-theme` attribute on the root plus four CSS custom properties:

| Token | Day | Night |
|---|---|---|
| `--mv-surface` | `#f8fafc` | `#0b1220` |
| `--mv-panel-bg` | `rgba(255,255,255,.9)` | `rgba(11,18,32,.9)` |
| `--mv-map-overlay-opacity` | 1.0 | 0.72 |
| `--mv-accent` | sky-500 | sky-300 |

Because every panel already consumes one chrome recipe
(`PANEL_CHROME.panel`), the token swap changes all surfaces at once.

### 2.3 Modes and transitions

- **Day / Night** — the factor is pinned to 1 or 0.
- **Adaptive** — recompute every 60 s from the map centre; write the tokens with
  `document.documentElement.style.setProperty` from one interval (the same
  imperative pattern the map uses to stay off React's render path).
- **Transition**: interpolate over **10 minutes of clock time**, not instantly,
  and only between civil twilight bounds (± ~25 min). At mid-latitudes the factor
  changes ~0.017/min, so the visible change per minute is small by construction.
- Respect `prefers-reduced-motion` and broadcast mode (the theme switch still
  happens, the *animation* does not).

### 2.4 Placement

Settings → **Display & Map**: a three-button mode picker plus the current
`Sunrise 07:12 · Sunset 17:04 (map centre)` readout.

## 3. Mockups

No theme implementation exists yet, so the mockups below describe the measurable
target rather than a built screen:

| Mode | Map | Panels | Alert chips |
|---|---|---|---|
| Day | satellite basemap unchanged; radar opacity 1.0 | light slate on white, dark text | unchanged (alert colours are excluded from the token swap) |
| Adaptive | unchanged | tokens interpolate over ~30 min around sunrise/sunset | unchanged |
| Night | radar opacity 0.72 | dark slate, light text, cooler accent | unchanged |

Screenshots for this phase show the current dark workstation
(`docs/phase21d-screenshots/phase21d-01..04`) as the Night baseline; Day and
Adaptive would be captured after the token swap.

## 4. Non-goals and risks

- No device geolocation, no per-pane theme (a pane's theme must never differ from
  the workstation's), no new imagery or basemap.
- `DATA UNAVAILABLE` amber and status colours are **excluded** from the swap and
  asserted to keep ≥ 3:1 contrast in both themes.
- Polar day/night must not produce a broken state.