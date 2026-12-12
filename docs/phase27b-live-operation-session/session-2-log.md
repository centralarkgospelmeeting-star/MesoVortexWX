# Phase 27B Live Session 2 — Continued Operation Log

Continuation of the live-operation session (same phase, no new phase).
Each item: Expected / Actual / Root cause / Fix / Verification.

## S1. Fairbanks "identical" warnings — determination
- **Expected:** list rows are distinguishable warnings.
- **Actual (raw feed):** 15 Heavy Freezing Spray alerts = genuinely
  distinct NWS marine-zone warnings (Saint Lawrence Island, Wales,
  Etolin Strait, Cape Krusenstern…), across two issuances
  (sent 12-11 15:49 exp. 06:00; sent 12-12 03:46 exp. 18:00).
  Presentation hid the areaDesc, so rows looked identical.
- **Root cause:** presentation — grouped row showed only the first
  zone's areaDesc.
- **Fix:** grouped subtitle now lists up to two zone names plus
  "+N more zones" (full list in title tooltip).
- **Verification:** live list shows 2 rows (two issuances) with
  ×7/×8-zone badges and zone names.

## S2. Alert Details + list stack (reverse direction)
- **Expected:** opening one panel closes the other (unless pinned).
- **Actual:** select-warning closed the list (fixed in session 1),
  but REOPENING the list while details were open stacked both
  (reproduced: listOpen=true, detailsOpen=true; screenshot).
- **Root cause:** panel-stack manager covered select→list but not
  list→details; `selectedAlertId` was never cleared on list open.
- **Fix:** opening Fast Alerts (unpinned) clears
  `selectedAlertId`/`locationContext`.
- **Verification:** live sequence select→reopen list: details gone.

## S3. Radar load perception — duplicate startup fetches
- **Expected:** one frames fetch per product/site at startup.
- **Actual:** 3 frames requests at load (1 warm + 2 identical
  RadarMap: `style.load` start + `mapReady` effect), each a Level II
  volume resolution (~0.5–2s cold). Product/site/zoom logged:
  KJGX super_res_vel @0.5°, zoom 4.4 globe, warm server — first tile
  batch ~1.5s window (Phase 27 measure); cold tiles ~4s decode.
- **Root cause:** three independent startup triggers for the same
  context, no single-flight guard.
- **Fix:** `updateRadar` single-flight: identical context key
  (mode/site/product/tilt/palette/clutter/playback/composite/
  satellite/maxRef) within 2s is skipped. Polls (10s) and context
  changes unaffected.
- **Verification:** fresh-load frames request count in live check.

## S4. Road/city readability — running list
- Houston/Galveston (KJGX reflectivity, zoom ~7): labels legible
  after Phase 27 layer-order fix; washed only inside saturated
  yellow/red cores where white-on-bright-yellow is inherently low
  contrast. **Fix applied:** place-label halo width dark 1→1.6,
  light 1.2→1.8 (`lib/map/basemap-styles.ts`) for contrast over
  returns.
- National/globe zoom (510px test viewport): many place labels are
  collision-dropped — expected at that scale; pills already gated
  (Phase 26B). Logged, no change.
- Norman/OKC (KTLX search jump): labels clear.

## S5. Models workflow during weather
- **Expected:** forecast hour changes the displayed model hour.
- **Actual:** set F6 for GDPS Temperature → chip displayed F6 but
  **zero new tile requests**; layer unchanged.
- **Root cause:** no verified layer consumes the hour — the sole
  tile template is fixed F0000 ("forecast-hour selection is not
  wired" per registry note, not surfaced in UI) and all WMS URLs
  carry no TIME parameter. UI implied a working control.
- **Fix (honesty, no fake capability):** hour select disabled unless
  the field template varies by hour; the select and the info box now
  state "Latest run (F0) — hour not wired for this layer"; map chip
  provenance uses the same rule (no more misleading F6).
- **Log only:** run selector has only "Latest" (already honest);
  point-forecast panel absent (sounding forecast profile is the
  point workflow, labeled as such).
- **Verification:** live Models panel F0/shown disabled state +
  chip text; contract test.

## Verification (all)
typecheck / test:verify / build + live re-tests recorded in
`verification.md` (session-2 section appended at commit time).
