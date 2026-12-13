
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
