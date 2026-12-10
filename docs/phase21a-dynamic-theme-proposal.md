# Phase 21A — Dynamic Day/Night Theme Proposal

Part 6. Feasibility of Day / Sunrise-Sunset Adaptive / Night with gradual
brightness transitions driven by location, sunrise and sunset. No account system
required.

## 1. Feasibility: yes, with the pieces that already exist

| Requirement | What exists today |
|---|---|
| Location | `mapCenter` is already published by the map (`onCameraChange` → `{lat, lon, zoom}`) and `nearestRadarSite` already turns a coordinate into a site |
| Sunrise/sunset | pure astronomical math from latitude, longitude and date; no network call, no dataset, no API key |
| A theming token surface | `app/globals.css` + Tailwind classes; Phase 21 introduced `PANEL_Z`/`PANEL_CHROME` tokens for panels and one chrome recipe per workspace |
| Gradual transition | `transition-*` utilities are already used across panels; the radar raster already cross-fades (`raster-fade-duration`) |
| Basemap switching | basemap selection is a single state (`basemap` + `handleSelectBasemap`) |

There is **no external dependency** and no new dataset: sunrise/sunset is
computable, and a theme is a set of tokens the app already owns.

## 2. Proposed implementation

### 2.1 Solar position (new, pure, testable)

`lib/ui/solar.ts`:

```ts
export type SolarDay = {
  sunriseUtc: Date | null;      // null in polar day/night
  sunsetUtc: Date | null;
  solarNoonUtc: Date;
  /** 0 = full night, 1 = full day, linear between civil twilight bounds. */
  daylightFactor: number;       // now, at a given lat/lon
};
export function solarDay(lat: number, lon: number, at: Date): SolarDay;
export function daylightFactor(day: SolarDay, at: Date): number;
```

NOAA's solar-position algorithm (declination, equation of time, hour angle) —
about 40 lines, deterministic, no I/O. `scripts/test-phase21a-*.mjs` asserts known
values (e.g. a solstice at a known longitude) so the maths is verified rather
than trusted.

### 2.2 Theme tokens

`lib/ui/themes.ts` + a `data-theme` attribute on the root:

| Token | Day | Night |
|---|---|---|
| `--mv-surface` | `#0f172a` → `#f8fafc` inversion of panel chrome | |
| `--mv-panel-bg` | `bg-[#111827]` / `bg-[#0b1220]` | lighter equivalent |
| `--mv-map-overlay-opacity` | 1.0 | 0.72 (map imagery reads brighter at night) |
| `--mv-accent` | sky-400 | sky-300 (cooler) |
| `--mv-chart-grid` | slate-800 | slate-700 |

Chosen because it is a **token swap**, not a rewrite: every panel uses a Tailwind
class today, so a `data-theme` selector that overrides the four tokens above
changes every surface at once.

### 2.3 Modes and transitions

Three operator-selectable modes, defaulting to Adaptive:

- **Day** — `daylightFactor` forced to 1.
- **Night** — forced to 0.
- **Sunrise/Sunset Adaptive** — recompute `daylightFactor` every 60 s from the
  map centre; apply the factor to `--mv-map-overlay-opacity`,
  `--mv-panel-bg` brightness and radar raster `raster-opacity`
  (already a paint property we control).

Transition rules (all measurable):

- Interpolate over **10 minutes of clock time**, not instantly: at the equinox
  the factor moves ~0.017/min, so the visible change per minute is small.
- Never animate on a timer loop that re-renders React: write the tokens with
  `document.documentElement.style.setProperty(...)` from a single interval
  (same pattern as the imperative map updates already used to keep radar off
  React's render path).
- Respect `prefers-reduced-motion`/broadcast-mode chrome (both already exist as
  modes).
- During civil twilight only (± ~25 min around sunrise/sunset) the factor is
  between 0 and 1, which is the only range where a gradient is even visible —
  outside it the theme is stable.

### 2.4 Placement of the control

Settings → **Display & Map** (Phase 21's display section): a three-button mode
picker plus the current local sunrise/sunset readout for the map centre, e.g.
`Sunrise 07:12 · Sunset 17:04 (map centre)`. This keeps a display preference in
the display section rather than inventing a new surface.

## 3. Explicit non-goals

- No geolocation permission prompt: the theme follows the **map centre**, which
  the operator already controls, not the device location.
- No per-pane themes: a pane's origin must not change another pane's chrome
  (the Phase 21 pane-independence contract).
- No new imagery, no new map style, no satellite/basemap datasets — brightness
  and token colours only.
- No account, no sync; the mode is a preference in the existing prefs blob.

## 4. Risks

| Risk | Mitigation |
|---|---|
| Polar day/night makes sunrise/sunset undefined | `solarDay` returns `null` and the theme pins to day or night — stated in the UI |
| A theme swap hides a DATA UNAVAILABLE colour cue | the palette warning colours (`amber`/`emerald` status chips) are part of the token set and are asserted to keep ≥ 3:1 contrast in both themes |
| Transitions during a live warning fight the alert colours | alert colours are owned by Alert Settings and are excluded from the token swap |