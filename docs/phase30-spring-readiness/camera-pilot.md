# Phase 30 DOT Camera Pilot (Travel Midwest)

## Source evaluation
- **UDOT (Utah DOT) — evaluated, rejected:** official TOC Devices ArcGIS
  service returns 482 cameras with `commuterlink.utah.gov` JPEG URLs,
  but every tested image URL 301-redirects to the homepage (dead paths);
  the current udottraffic.utah.gov site is a JS app with no clean public
  image API. Shipping dead images would be placeholder functionality.
- **Travel Midwest (TrafficCamerasTM_Public ArcGIS) — selected:**
  public FeatureServer (3,878 cameras, IDOT/ISTHA area), each with a
  live `SnapShot` JPEG (verified HTTP 200 image/jpeg, 360×240) and
  `AgeInMinutes`/`TooOld` freshness fields.

## Implementation
- `GET /api/cameras/midwest` — normalized proxy: name (location +
  direction), proxied image URL, age; stale `TooOld=true` cameras
  excluded; 120s cache. Capped at the service's first 1000 records
  (documented limitation; bbox filtering is future work).
- `GET /api/cameras/midwest/image?u=…` — host-restricted proxy
  (only `cctv.travelmidwest.com` JPEG/PNG), 60s cache.
- Map layer: **DOT Cameras** workspace overlay, **ON by default** and
  visible from national zoom (`minzoom 0`) with grid sampling; circle
  markers never cluster into count bubbles; click popup shows snapshot,
 camera name, and "Travel Midwest" attribution. Overlay state
  participates in per-workspace memory + persisted prefs like other
  overlays. (Phase 34 changed this from the original opt-in/zoomed-gated
  pilot: the layer must be present at every zoom. Existing installations
  migrate to cameras-on once; the operator's later on/off choice is
  respected.)
- Registry: `live-cameras` PARTIAL with pilot scope noted; other
  DOT/weather/tower sources remain unwired pending per-source terms.

## Legal/operational note
Snapshots are public traveler-information imagery from the source
service; we proxy (no hotlink, no redistribution beyond the map
popup), attribute in every popup, and exclude stale feeds. Broader
rollout requires per-source terms verification (Caltrans/Iowa DOT/
RWIS are reference-only until then).
