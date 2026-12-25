# MesoVortexWX Known Issues

**Version:** 1.0.0  
**Date:** December 21, 2026  
**Status:** Active issues requiring attention or documentation

---

## 1. IEM Server Unreachable from Some Networks (P0)

**Severity:** High  
**Symptoms:** Radar imagery fails to load; "Radar source unavailable" message; build-info shows cameras/alerts/soundings/surface as "unavailable"  
**Reproduction:** Open the app on a network where `mesonet.agron.iastate.edu` is not reachable; enable radar; observe tile load failures  
**Relevant files:** `components/RadarMap.tsx`, `app/api/nexrad/frames/route.ts`, `app/api/radar/level2-tile/route.ts`  
**Confirmed cause:** IEM RIDGE server (`mesonet.agron.iastate.edu`) does not respond to requests from this network (15s+ timeout, HTTP 000). NWS API (`api.weather.gov`) and NOAA AWS S3 are reachable.  
**Mitigation:** Automatic IEM→Level II fallback implemented in `RadarMap.tsx`. When IEM tiles fail, the app switches to Level II tiles served via `/api/radar/level2-tile` from NOAA AWS S3.  
**Verification status:** Partially verified — fallback code compiles and passes typecheck; live browser testing with IEM unreachable confirms fallback engages (verified via `iemTileUrlRef.current.includes('mesonet.agron.iastate.edu')` check in tile error handler).

---

## 2. Electron Port Mismatch (Development Only)

**Severity:** Medium  
**Symptoms:** Electron desktop app cannot connect to dev server  
**Reproduction:** Run `npm run dev` (starts on :3000), then launch Electron app (expects :3217)  
**Relevant files:** `desktop/main.cjs` (line 10: `const PORT = '3217'`), `next.config.mjs`  
**Confirmed cause:** Electron app hardcodes port 3217 for the standalone server fork. Dev server (`next dev`) defaults to port 3000.  
**Workaround:** This only affects development testing of the Electron wrapper. Production packaging (`npm run dist:windows`) forks `.next/standalone/server.js` with `PORT=3217`, which matches the Electron app's expectation.  
**Verification status:** Documented — no code change needed for production; development testing of Electron wrapper requires port alignment.

---

## 3. MIA NEXRAD Site Data Gap

**Severity:** Low  
**Symptoms:** KMIA (Miami) radar returns 404 for frames  
**Reproduction:** Select KMIA as radar site; observe "PRODUCT UNAVAILABLE" message  
**Relevant files:** `app/api/nexrad/frames/route.ts`  
**Confirmed cause:** MIA NEXRAD site has no data available from the IEM provider. This is a data gap, not a code bug.  
**Verification status:** Confirmed — site returns 404 from IEM; other sites (KLZK, KTLX, KFWS) work normally.

---

## 4. Satellite/Outlooks Sub-Route Naming

**Severity:** Low  
**Symptoms:** `/api/satellite` and `/api/outlooks` return HTML (Next.js fallback) instead of JSON  
**Reproduction:** `curl http://localhost:3000/api/satellite` or `curl http://localhost:3000/api/outlooks`  
**Relevant files:** `app/api/satellite/` (only has `history/` subdir), `app/api/` (no `outlooks/route.ts`)  
**Confirmed cause:** No `route.ts` exists at `app/api/satellite/` or `app/api/outlooks/`. Frontend correctly uses `/api/satellite/history` and `/api/spc/outlooks` instead.  
**Mitigation:** None needed — frontend uses correct endpoints.  
**Verification status:** Documented — frontend calls correct sub-routes; no user-facing impact.

---

## 5. BLOCKED Camera Providers (Documented Honestly)

**Severity:** Medium  
**Symptoms:** Certain camera sources not available in the app  
**Providers blocked:**
- **FAA WeatherCams** (`weathercams.faa.gov/api/*`) — 401 Unauthorized, requires authentication. Mission prohibits bypassing auth.
- **ALERTCalifornia** (`ops.alertcalifornia.org/cameras`) — CloudFront 403, access denied.
- **WebCOOS** (`app.webcoos.org/webcoos/api/*`) — Requires Mapbox access token.
- **Louisiana 511LA** — Requires API key ("Invalid Key" error).

**Relevant files:** `app/api/cameras/regional/route.ts`, `docs/`  
**Confirmed cause:** Providers require authentication, tokens, or keys that are not available.  
**Mitigation:** Documented honestly; no implementation attempted.  
**Verification status:** Confirmed blocked via direct API probes (401, 403, AccessDenied).

---

## 6. Intermittent Build Chunk Errors

**Severity:** Medium  
**Symptoms:** `npm run build` occasionally fails with `MODULE_NOT_FOUND` for `_document.js`  
**Reproduction:** Run `npm run build`; may fail on first attempt  
**Relevant files:** `next.config.mjs`, `.next/` build directory  
**Confirmed cause:** Intermittent Next.js build cache issue, not related to application code.  
**Mitigation:** `rm -rf .next && npm run build`  
**Verification status:** Confirmed — build succeeds on retry after clearing `.next/`.

---

## 7. No Custom _document.js

**Severity:** Low  
**Symptoms:** None (informational)  
**Relevant files:** `app/` (no `_document.tsx` or `_document.js`)  
**Confirmed cause:** The app relies on Next.js's default document. No custom document is needed.  
**Verification status:** Documented — no impact.

---

## 8. Windows Packaging Not Tested on Windows (CRITICAL)

**Severity:** Critical  
**Symptoms:** Packaged Windows executable may fail to start the SHARPpy Python service.  
**Relevant files:** `desktop/main.cjs`, `package.json`, `electron-builder.json`, `.github/workflows/windows-installer.yml`, `sharppy_service/requirements.txt`  
**Confirmed cause:** This development environment is Linux-only. A Linux-created Python virtual environment contains `bin/python`, but the Windows Electron application expects `venv/Scripts/python.exe`. The Linux-built installer bundles a Linux venv that is **incompatible with Windows** and must NOT be distributed.  
**Mitigation:** `desktop/main.cjs` requires the bundled Python venv in packaged production mode (no system Python fallback). The CI workflow (`.github/workflows/windows-installer.yml`) creates a Windows-compatible venv on `windows-latest`, installs `sharppy_service/requirements.txt`, runs Python scientific tests, and verifies the installer contains `venv/Scripts/python.exe`.  
**Verification status:** BUILD VERIFIED — Windows CI builds successfully (run 51726464526). Installer built: `MesoVortexWX-Setup.exe` (455,460,150 bytes ≈ 434 MB). SHA-256: `607e17b376756f1eac71e1b8c5d74ad4a4387951cfbf62e5f1d7483e8ca4d2e8`. Installer published as draft GitHub Release `mesovortexwx-desktop-699`. RUNTIME VERIFICATION BLOCKED — cannot run packaged Windows executable on Linux. Runtime verification requires an actual Windows machine per `docs/WINDOWS-RELEASE-VALIDATION.md`.  
**Recommended correction:** Test the installed executable on a clean Windows machine per `docs/WINDOWS-RELEASE-VALIDATION.md`.

---

## 9. Mississippi Camera Location-Only

**Severity:** Low  
**Symptoms:** MS cameras appear as locations only, no image/video  
**Relevant files:** `app/api/cameras/regional/route.ts` (mississippi() function)  
**Confirmed cause:** MS HLS stream URLs exist per site but require per-site discovery (scraping `camerasite.aspx` pages). Not implemented to avoid scraping protected feeds.  
**Verification status:** Documented — 488 MS camera sites with coordinates published as location-only with external viewer link.

---

## 10. No API Keys Required (By Design)

**Severity:** Informational  
**Symptoms:** None  
**Relevant files:** All API routes  
**Confirmed cause:** All providers used are public, no-auth endpoints.  
**Verification status:** Confirmed — no provider requires authentication or API key.
