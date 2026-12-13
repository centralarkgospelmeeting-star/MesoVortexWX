
## Milestone 3 — DOT camera pilot (Travel Midwest)
- API: /api/cameras/midwest returns 1000 normalized features (name,
  proxied image, age, attribution); stale TooOld cameras excluded.
- Image proxy: HTTP 200 image/jpeg (67,893B real snapshot verified);
  non-allowlisted host → 403.
- UI: DOT Cameras workspace overlay (default OFF, persisted pref,
  per-workspace memory) renders zoom-gated (≥5.5) blue markers —
  screenshot-verified at Chicago (KLOT) zoom; popup click path uses
  the proven MapLibre popup pattern (synthetic-click tooling cannot
  drive layer clicks, so popup itself was not click-verified).
- UDOT evaluated and rejected: ArcGIS image URLs all dead (301 →
  homepage); documented in camera-pilot.md.

## Milestone 4 — VTX foundation, adaptive polish, SW fix
- VTX deterministic briefing live in ForecastWorkspace: real counts
  rendered ("532 total (198 warnings, 18 watches, 316 advisories)",
  SPC selection line, sounding pointer line, sources listed).
- Adaptive period label live: "Adaptive: Night at map center ·
  switches 07:46 AM" with Adaptive button active state.
- **Service-worker stale-bundle bug found live**: cache-first static
  handling served previous-build dev chunks indefinitely (VTX section
  absent until hard reload). Fixed: network-first fetch handler +
  CACHE_NAME v3; verified briefing appears after SW update reload.
- Commands: typecheck PASS, test:verify PASS (incl. updated Phase 30
  suite), build PASS, dev server restarted (Rule 1: dev on :3000).
