# International & Independent Radar Expansion — Report

**Date:** 2026-12-31 · **Branch:** `feat/international-radar`
**Rule applied throughout:** only verified, no-cost integrations ship; everything
else is documented with the exact blocker. NEXRAD / TDWR (FAA terminal) / MRMS
paths were not modified.

## Priority 1 — Existing architecture (inspected, preserved)

- Single-site: IEM Level III tiles + verified Level II decode/render
  (`/api/radar/level2-tile`, volume endpoints), TDWR via the same NEXRAD product
  map. MRMS: GRIB2 decode path (`lib/radar/mrms.ts`, `/api/radar/mrms-tile`)
  for hazard fields (azshear/mesh/tops) — **not** reflectivity tiles (documented
  UNAVAILABLE in the registry with probe evidence).
- Composites: `lib/radar/composite-sources.ts` registry drives the Composite
  selector (IEM N0Q/N0R VERIFIED, ECCC GeoMet WMS VERIFIED). MapLibre raster
  source with `{bbox-epsg-3857}` WMS templating already supported.
- RainViewer timeline route (`/api/radar/tiles`) existed but had **no UI
  consumer** and an UNVERIFIED label. Now integrated into the selector (below).
- `lib/international-radar-registry.ts` existed as an unverified wishlist;
  updated in place with verified statuses/blockers.

## Successfully integrated

| Source | Route / registry | Verification |
|---|---|---|
| **RainViewer worldwide composite** (P2) | `/api/radar/rainviewer/{z}/{x}/{y}.png` proxy resolving the latest **past** frame; `rainviewer_world` VERIFIED in Composite selector | Live: weather-maps.json (13 past frames, 0 nowcast — free nowcast discontinued), tilecache PNG 200 real bytes. 60 s metadata cache, 120 s tile cache, frame time in `X-RainViewer-Frame-Time`. Observations never labeled forecast. |
| **OPERA site discovery** (P3, first step) | `/api/radar/opera/sites` (24 h cache, normalized GeoJSON: name, WIGOS id, parameters, OSCAR detail link) | Live: anonymous 200, full locations feed. Imagery NOT claimed (see below). |
| **DWD availability monitoring** (P5, metadata step) | `/api/radar/dwd/status` (latest RV/RADOLAN files + timestamps from DWD's own listings) | Live: `composite_rv_LATEST.tar` (5.7 MB, 5-min) + RADOLAN rw HDF5 listings parse correctly. No imagery served. |
| **Canada composite truth-up** (P4) | Registry entry corrected: WMS TIME dimension exists (PT6M steps, default=latest, ~5 min observed lag), refresh 10→6 min | Live GetCapabilities parse. Animation via TIME documented, not wired (composite selector is latest-frame). |

## Could not be integrated (with exact blockers)

| Source | Blocker |
|---|---|
| **OPERA/EUMETNET imagery** (P3) | API anonymous ✓, but EDR `area` returns CoverageJSON **PointSeries**, not a gridded composite; `locations` items offer ODIM HDF5 per radar. Rendering either needs a verified grid/COG output or per-radar ODIM volume rendering — explicitly out of the "easiest reliable composite first" step. Sites are integrated; imagery stays UNAVAILABLE (honest). |
| **DWD imagery** (P5) | Products are per-elevation HDF5 bundles. Correct rendering requires verified RADOLAN stereographic georeferencing; a wrong transform = mislocated radar (accuracy violation). Metadata route shipped; rendering is a follow-up verification task. |
| **REDEMET Brazil** (P6) | Free key exists but requires owner registration; docs (ajuda.decea.mil.br) are Cloudflare-challenged (403) from this network, so endpoints could not be verified. No credentials hardcoded, no guessed endpoints. **Owner action:** register for a free REDEMET key; then verify + integrate. |
| **RaXPol / PX-1000** (P7) | Official viewers live (moment products Z/V/W/ZDR/PhiDP/RhoHV) but no documented third-party API on the pages. Per spec: official-link registry entries only — no scraping undocumented endpoints. |
| **Additional discovery** (P8) | BoM/JMA/SMN-radar etc. not integrated: no verified no-cost documented API completed in this pass. RainViewer already provides worldwide composite coverage of those regions as provider-merged imagery (labeled as such). |

## API documentation references

- RainViewer: https://www.rainviewer.com/api.html (free tier; pass-through zoom, provider-enforced limits)
- OPERA/EUMETNET: https://eumetnet.github.io/openradardata-documentation/ · https://api.meteogate.eu/eu-eumetnet-weather-radar (CC BY 4.0)
- ECCC GeoMet: https://eccc-msc.github.io/open-data/en/msc-data/obsradar/readmeradar/ · https://api.weather.gc.ca/
- DWD Open Data: https://www.dwd.de/EN/ourservices/opendata/opendata.html (CC BY 4.0)
- REDEMET: https://ajuda.decea.mil.br/artigos/api-redemet-produtos-radar (registration required)

## API keys the user must obtain (none required for what shipped)

- **REDEMET** (Brazil): free registration by the project owner — the only key-gated
  item in this phase. Everything integrated above works keylessly.
- No other new keys. (Existing env keys unchanged.)

## Tests performed

- TypeScript: `npx tsc --noEmit` (see commit).
- Production build: exit 0; new routes present (`/api/radar/rainviewer/[...tile]`,
  `/api/radar/opera/sites`, `/api/radar/dwd/status`); total API route count in log.
- Live payload checks (not status-only): RainViewer frame+tile PNG bytes & frame
  timestamp; OPERA sites count/shape; DWD latest-file timestamps; GeoMet TIME
  dimension parse; existing NEXRAD/MRMS endpoints untouched (regression: homepage,
  tiles route, sounding suite unaffected — see commit notes).
- Fake-data guard suite re-run.

## Files modified

- `app/api/radar/rainviewer/[...tile]/route.ts` (new)
- `app/api/radar/opera/sites/route.ts` (new)
- `app/api/radar/dwd/status/route.ts` (new)
- `lib/radar/composite-sources.ts` (RainViewer VERIFIED; Europe blocker rewritten; Canada TIME/latency truth-up)
- `lib/international-radar-registry.ts` (DWD/OPERA/REDEMET/research-radar statuses)

## Known limitations

- RainViewer composite is provider-merged imagery (semantics per RainViewer);
  it is labeled a composite, never an individual radar scan. Latest-frame only
  in the selector; the 12-frame timeline remains at `/api/radar/tiles`.
- OPERA/DWD imagery pending renderer verification (above) — registries say
  UNAVAILABLE rather than showing nothing misleading.
- Canada animation (WMS TIME) not wired into playback; documented capability.
- REDEMET blocked on owner registration + docs access.
