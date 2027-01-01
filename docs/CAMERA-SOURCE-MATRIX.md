# Camera & Observation Source-Access Matrix (Spec §§5–23)

**Date:** 2026-12-31 · **Branch:** `feat/faa-weather-cameras`
**Access classes:** A free/suitable · B public, conditions review · C key-gated free ·
D paid/permission · E research/no verified API · ⛔ blocked pending credentials

| Source | § | Auth | Free tier | Media | Status in MesoVortexWX |
|---|---|---|---|---|---|
| State DOTs (16 states) | — | none | public | HLS/MJPEG/stills (live-verified) | ✅ integrated (14,652) |
| Travel Midwest | — | none | public | stills | ✅ integrated (375) |
| FAA WeatherCams | 4 | none (browser-like headers) | public API | refreshing stills + 17 panoramas | ✅ integrated (3,645) |
| ALERTCalifornia (UCSD) | 9 | none | public JSON feed | PTZ stills `latest-thumb.jpg` | ✅ integrated (1,310, Hazard) |
| OpenWebcamDB | 5 | Bearer key | **25 req/day**, 1 key, attribution link | directory + thumbs; stream_url on detail only | ⛔ adapter built, 503 without `OPENWEBCMDB_API_KEY`; 20/day hard cap + 24h cache |
| Windy Webcams v3 | 6 | `X-WINDY-API-KEY` | free key; **image tokens ~10 min**; offset ≤1000 (free) | stills + timelapse players (no continuous video) | ⛔ adapter built, 503 without `WINDY_WEBCAMS_API_KEY`; previews refetched per open, never cached past 9 min |
| weatherUSA SkyCams | 7 | n/a (directory site) | listings page | mixed (operator-owned) | 🔍 discovery-only per spec; no supported API found — do not scrape en masse; use for source discovery |
| webcam.io | 8 | account (hosting) | n/a | hosted streams/timelapse | 🔍 future opt-in user-camera registration only; never control others' cameras |
| meteoblue | 9 | key (weather API) | varies | webcams not in documented weather API | 🔍 no verified public webcam API — do not assume |
| Windfinder | 9 | widget terms | embed widgets | webcams via widget | 🔍 check embed terms before any use; no API integration |
| LiveWeather.cam | 9 | unknown | directory | operator cameras | 🔍 unverified licensing — discovery only |
| OpenCam | 9 | unknown | map app | public cameras | 🔍 verify rights per camera before any adoption |
| ALERTWildfire | 9 | none (site) | sister network to ALERTCalifornia | PTZ imagery via regional consortia | 🔍 feeds are per-consortium (UNR etc.); ALERTCalifornia covered; others need per-source adapters |
| Ontario 511 | 10 | **developer key required** | key-gated | stills | ⛔ adapter built, 503 without `ONTARIO511_API_KEY`; payload shape unverified until a key is supplied |
| DriveBC / Open511 BC | 10 | web app / events API | Open511 = road **events**, not imagery | cameras on website only | 🔍 no documented public camera API found — do not fabricate coverage |
| Other CA provinces (AB/SK/MB/QC/ATL/North) | 10 | varies | varies | varies | 🔍 per-province official adapter required; not yet investigated live |
| Mexico: SMN EMA (SIVEA) | 14 | none | public PHP/JSON endpoints | station obs (temp/wind/…) | ✅ integrated for §17 overlay (236 stations; per-variable endpoints `?per=T30`) |
| CENAPRED volcano imagery | 11 | none (web reports) | report pages | Popocatépetl monitoring stills | 🔍 pages are JS-driven; no verified direct still endpoints — link to official reports only, never assume restreaming rights |
| Open-Meteo | 12 | none (free, **noncommercial**) | rate-limited | forecasts (not observations) | 🔍 candidate forecast source only; reassess if monetized; never substitute for obs |
| ECCC GeoMet (SWOB/alerts/radar…) | 13 | none | public OGC API | obs/alerts/radar/models | ✅ SWOB integrated (§17 overlay); radar composite already in app; alerts collection available for Phase 4 |
| Ambient / Davis / WU PWS | 15 | per-user keys/tokens | owner-scoped | personal station obs | ⛔ no public aggregation without owner keys — opt-in registration model only (§15) |
| WeeWX | 15 | software | n/a | publishing toolchain | 🔍 not a network; future opt-in contribution path |
| NOAA MADIS | 15/6 | public HTTP subset; LDM for full | public | aggregated obs w/ QC | ⚠️ adapter exists as **untracked WIP** — needs commit + live verification |
| Synoptic Data | 15/6 | API key (server proxy) | key-gated | 100+ networks | ⚠️ untracked WIP; key-gated |
| Broadcastify | 19 | developer access (paid/approval) | limited | scanner audio | ⛔ **link-only** to official feed pages; never rebroadcast unauthorized audio |
| SKYWARN / ARRL / RadioReference | 20 | public info | public | net schedules/directories | 🔍 verified-info directory only; radio traffic ≠ confirmed observations |
| Storm-chaser YouTube | 18 | channel embeds | creator terms | live/archived streams | 🔗 registry in `lib/storm-chasers.ts` (4 verified handles; Brandon Adair unverified); live status needs YT Data API key — never restream/download |

## Registry rules (§22) applied

- Every provider above maps to a `lib/data-sources.ts` entry (or a documented
  blocker with the exact env var that unblocks it). Keys live **server-side env only**
  (`OPENWEBCMDB_API_KEY`, `WINDY_WEBCAMS_API_KEY`, `ONTARIO511_API_KEY`).
- Every camera feature preserves: source id, operator attribution, coordinates,
  mediaClass (§3), source URL, capture/last-success timestamp, availability.
- Canada/Mexico use their **official** adapters (GeoMet SWOB, SMN EMA, FAA/NAV CANADA
  sites) — no fabricated coverage. Metric units are native in SWOB/SMN payloads and
  preserved with explicit conversion labels (km/h→kt) where converted.

## Development sequence (§24) status

1. **Phase 1 repairs** ✅ TX TranStar (+656, now 880), MS lazy HLS, media classes.
2. **Phase 2 FAA** ✅ shipped (previous commit).
3. **Phase 3 discovery** ✅ ALERTCalifornia live; OpenWebcamDB/Windy adapters built
   (awaiting maintainer-supplied free keys); weatherUSA/webcam.io documented.
4. **Phase 4 Canada** 🟡 SWOB obs live (§17); Ontario 511 adapter ready (awaiting key);
   DriveBC no public API (documented); GeoMet alerts collection = next increment.
5. **Phase 5 Mexico** 🟡 SMN EMA live (§17 fallback); CENAPRED link-only (documented).
6. **Phase 6 stations** 🟡 METAR/NDBC live; MADIS/Synoptic WIP tracked, mesonet 502 open.
7. **Phase 7 overlays** ✅ §17 nearby-weather strip shipped.
8. **Phase 8 storm comms** 🟡 link-only registries (§§18–20); no audio redistribution.
9. **Phase 9 VEXRA** — may summarize only the verified feeds above; no invented
   camera/station/report data (existing deterministic-briefing contract).
