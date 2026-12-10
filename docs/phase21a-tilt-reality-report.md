# Phase 21A — Tilt Reality Report

Part 2. Question: are the crossed-out tilts genuinely unavailable, or is another
source available?

## 1. Sources of tilt state

| Source | What it decides | Where |
|---|---|---|
| `lib/radar/capability-matrix.ts` `tiltSupport` | which tilts a **product** can express (`['0.5','0.9','1.3','1.8']` for Level II and IEM base products, `[]` for TDWR/national grids/derived fields) | `getRadarCapability(product).tiltSupport` |
| `/api/radar/tilt-availability` (live probe) | which of those tilts the **upstream tile route actually serves today** | card probe → `tiltOptions` (live) / `tiltUnavailable` (struck through) |
| `/api/radar/level2-tile` | the tile renderer; `tilt` selects the elevation from the site's own Level II volume | `site.radarId`, `product`, `tilt` |
| IEM raster routes | legacy `ref`/`vel` tiles, keyed by code `N0B/N1B/N2B/N3B`, `N0U/N1U/…` | tile route |

## 2. Live measurement (KLZK, production build)

**Tilt probe, legacy raster products:**

```
ref   0.5° HTTP 200 (available)   0.9° HTTP 503   1.3° HTTP 503   1.8° HTTP 503
vel   0.5° TypeError              0.9° HTTP 503   1.3° HTTP 503   1.8° HTTP 503
```

**Tilt probe, Level II products** (`super_res_ref`, `super_res_vel`, `phi`, `cc`):

```
all four tilts: available, detail = "not probeable (Level II or TDWR);
tilt validity is the capability matrix"
```

**Do the Level II tilts really render distinct data?** Yes — four tiles of
`sr_ref` at KLZK at the same z/x/y, tilt 0.5/0.9/1.3/1.8:

| tilt | HTTP | size | opaque pixels |
|---|---|---|---|
| 0.5° | 200 | 6182 B | 2322 |
| 0.9° | 200 | 2626 B | 471 |
| 1.3° | 200 | 1735 B | 128 |
| 1.8° | 200 | 1255 B | 3 |

Distinct, plausible (decreasing echo with height near this range ring), and
identical request cost (0.01–0.16 s once the volume is cached).

**Live UI confirmation** (Radar Workspace, tilt block):

| selected product | tilt pills |
|---|---|
| Super-Resolution Reflectivity / Velocity / Differential Phase (Level II) | 0.5°, 0.9°, 1.3°, 1.8° — all live, none struck |
| Base Reflectivity / Base Velocity (legacy raster) | 0.5° live; **0.9°, 1.3°, 1.8° struck through** |

## 3. Answer

- **Tilts are not genuinely unavailable.** For every Level II product the app
  renders itself, all four tilts serve real, distinct data at the same site for
  the same request cost.
- **They are unavailable for legacy IEM raster products, right now, upstream.**
  IEM returns 503 for N1B/N2B/N3B and N1U/N2U/N3U, and IEM is the only raster
  provider in this build — there is no alternate raster source to fall back to.
- So the operator's "only one usable tilt" is a **product-selection symptom**,
  not a data limitation. The app's defaults are already Level II, so the symptom
  appears when an operator manually picks `REF`/`VEL` (or opens a saved layout
  that uses them).

## 4. Corrected (implemented)

The tilt block now offers the fix at the moment the limitation appears. When a
tilt is struck through and the selected product is a legacy raster, a button
appears:

```
Use Super-Resolution Reflectivity for all 4 tilts
```

It switches to the Level II product at the same site and tilt. Verified live:

```
LEGACY (Base Reflectivity):  crossedOut=[0.9°,1.3°,1.8°]  liveTilts=[0.5°]  upgrade=true
AFTER UPGRADE:              crossedOut=[]                  liveTilts=[0.5°,0.9°,1.3°,1.8°]
```

The existing strikethrough labels, the amber "not serving at this site right now"
note and the tooltip reason are unchanged.

## 5. Not changed (honest limits)

- A TDWR site still shows `TDWR FIXED` — that is correct, not a defect.
- The probe result for Level II products is a capability-matrix statement, not a
  live HTTP probe, and the card says so ("not probeable"); a genuinely missing
  Level II elevation would surface as a tile error, not a crossed-out tilt.