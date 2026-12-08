# Phase 18A Verification

## Commands

| Command | Result |
|---|---|
| `npm run typecheck` | PASS — `tsc --noEmit` clean |
| `npm run test:verify` | PASS — **42** scripts (was 41 in Phase 20) |
| `npm run build` | PASS — clean production build |

New suite:
`PASS: Phase 18A radar product restoration, alert navigation, and auto radar contracts`

### test:verify (tail)

```
PASS: radar render config and map integrity contract
PASS: Phase 18A radar product restoration, alert navigation, and auto radar contracts
PASS: fake-data guards (157 API/lib files; index.html, app/api/copilot/**, and radar frame time checks scanned)
PASS: capability wording matches radar matrix
...
PASS: Rotation detection engine deterministic contracts
PASS: Phase 20 HSI dashboard, explainability, trend engine, and MesoAI preparation contracts
PASS: Phase 4 performance responsiveness contracts
```
PASS count in the log: **42**.

### build (tail)

```
+ First Load JS shared by all            87.2 kB
  ├ chunks/117-ffbf7986c4f1b162.js       31.6 kB
  ├ chunks/fd9d1056-1020d24f6d85272a.js  53.6 kB
  └ other shared chunks (total)          1.96 kB

○  (Static)      prerendered as static content
ƒ  (Dynamic)     server-rendered on demand
```

## Live product verification (KLZK, real NOAA data)

| Product | Route | Result |
|---|---|---|
| Super-Resolution Reflectivity | `/api/nexrad/frames?product=super_res_ref` | `available: true` → `/api/radar/level2-tile?product=sr_ref&tilt=0.5…` |
| Super-Resolution Reflectivity tile | `/api/radar/level2-tile?product=sr_ref&z=8&x=62&y=101` | HTTP 200, 2404 opaque pixels, 7 dBZ colors |
| Super-Resolution Velocity | `/api/nexrad/frames?product=super_res_vel` | `available: true` → `product=sr_vel` |
| Super-Resolution Velocity tile | same point | HTTP 200, **10 838 opaque pixels**, 532 colors (green inbound, yellow outbound) |
| Differential Phase | `/api/nexrad/frames?product=phi` | `available: true` → `product=phi` |
| Differential Phase tile | same point | HTTP 200, 17 811 opaque pixels |
| 3h Accumulation | `/api/nexrad/frames?product=qpe_3h` | `available: true` → `/api/radar/mrms-tile?product=qpe_3h` |
| MRMS `MultiSensor_QPE_03H_Pass1` upstream | `https://mrms.ncep.noaa.gov/2D/…` | HTTP 200 |
| MRMS storm-total products | same endpoint | HTTP 403 → honestly UNAVAILABLE |
| Default product on load | app start | `Super-Resolution Reflectivity`, 0.5°, KLZK |
| Auto radar (on) | Settings → Layers | Toggle checked, auto-selected **KUEX** (Hastings, NE) after pan |

## Live UI verification (browser)

| Check | Result |
|---|---|
| Default product card | `RADAR SITE KLZK · PRODUCT Super-Resolution Reflectivity · SINGLE RADAR · 0.5°` |
| Super-Resolution Velocity card | `PRODUCT Super-Resolution Velocity · 0.5°` |
| Differential Phase card | `PRODUCT Differential Phase · 0.5°` |
| Auto radar toggle | `data-settings-auto-radar` present, checked, note `Auto: nearest radar to the map center (Hastings, NE)` |
| Catalog surfaces | `Super-Resolution Reflectivity` and `Differential Phase` selectable in the radar product picker |

Screenshots: `docs/phase18a-screenshots/`.

| File | Shows |
|---|---|
| `phase18a-01-super-resolution-reflectivity.png` | Default product rendering decoded Level II reflectivity over Little Rock, with the product card showing `Super-Resolution Reflectivity · 0.5°` |
| `phase18a-02-super-resolution-velocity.png` | Super-Resolution Velocity — green inbound / yellow outbound radial gates around KLZK |
| `phase18a-03-differential-phase.png` | Differential Phase rendered from the decoded Level II PS moment |
| `phase18a-04-auto-radar-setting.png` | Settings → Layers with `Auto radar selection` on and the live nearest-site note |

## Guards updated (with reasons)

| Suite | Change | Reason |
|---|---|---|
| `scripts/test-product-catalog.mjs` | Super-resolution must now be `WORKING`, `superResolutionSupport: 'YES'`, cite a Level II source, and report `realData: true`; `storm_total_qpe` must stay `UNAVAILABLE` | The old guard prohibited claiming super-resolution *because no renderer existed*. Phase 18A added a real verified renderer, so the guard now enforces the evidence instead of the prohibition. |
| `scripts/test-legend-integrity.mjs` | Radar must start from `super_res_ref`; the legacy `product: 'ref'` default must not return | Phase 18A changes the documented default. |
| `scripts/test-alert-integrity.mjs` | The alert-selection invariant is asserted on the single `openAlertOnMap` helper plus its call sites, and the warning click regex now covers the fill and both outline layers | The four steps were centralized into one helper instead of duplicated inline sequences; the duplicate regex had to match the new handler binding. |

`lib/hazard-severity.ts`, the HSI dashboard (Phase 20), the rotation engine
(Phase 18), and every calibration fixture are untouched and still pass.

## Negative checks (must stay true)

- No product is claimed WORKING without a real renderer and tile route — enforced
  by the updated `test-product-catalog.mjs` evidence assertions.
- No estimated, substituted, or synthetic data: `storm_total_qpe` is UNAVAILABLE
  with a reason; `nrot` stays UNAVAILABLE.
- No alert is moved to a fabricated location: `alertFocusTarget` returns `null`
  for geometry it cannot read.
- Auto radar is off by default and cannot loop (unchanged-nearest guard).
- `scripts/test-fake-data-guards.mjs`, `scripts/test-capability-consistency.mjs`
  and `scripts/test-capability-matrix.mjs` all pass unchanged.