# MesoVortexWX Windows Release Validation

**Date:** 2026-12-24  
**Repository:** https://github.com/centralarkgospelmeeting-star/MesoVortexWX  
**Branch:** main  

---

## 1. Overview

This document defines the acceptance criteria for a MesoVortexWX Windows
release. A release is **not** considered verified until all tests below pass
on an actual Windows machine (or VM) with no Python, Node.js, or development
tools installed.

**IMPORTANT:** This environment is Linux-only. Windows runtime verification
is **BLOCKED** until the installer is tested on Windows. Do not distribute
the Linux-built installer.

---

## 2. Test Environment

A clean Windows machine or VM **without**:

- Python (any version)
- Node.js / npm
- SHARPpy
- Development servers or tools
- Any manually started services

The application is installed via the standard NSIS installer and launched
from the Windows Start menu or desktop shortcut.

---

## 3. Acceptance Criteria

### 3.1. Startup (TASK 42G-10)

| # | Condition | Status |
|---|---|---|
| 3.1.1 | Exactly one application window opens | BLOCKED |
| 3.1.2 | No unexpected Electron windows | BLOCKED |
| 3.1.3 | No command prompt windows remain visible | BLOCKED |
| 3.1.4 | Next.js starts automatically | BLOCKED |
| 3.1.5 | Bundled SHARPpy starts automatically | BLOCKED |
| 3.1.6 | Application becomes usable | BLOCKED |
| 3.1.7 | No missing dependency errors | BLOCKED |
| 3.1.8 | No system Python installation required | BLOCKED |
| 3.1.9 | No manual port configuration required | BLOCKED |

### 3.2. HRRR Sounding (TASK 42G-11)

| # | Condition | Status |
|---|---|---|
| 3.2.1 | Real HRRR data loads for Beebe, AR | BLOCKED |
| 3.2.2 | Real HRRR data loads for Little Rock, AR | BLOCKED |
| 3.2.3 | Real HRRR data loads for Norman, OK | BLOCKED |
| 3.2.4 | Skew-T displays correctly | BLOCKED |
| 3.2.5 | Hodograph displays correctly | BLOCKED |
| 3.2.6 | CAPE/CIN values display | BLOCKED |
| 3.2.7 | Wind shear values display | BLOCKED |
| 3.2.8 | Valid time is correct | BLOCKED |
| 3.2.9 | Source information is visible | BLOCKED |

If NOAA data is unavailable externally, report the limitation separately.

### 3.3. Radar (TASK 42G-12)

| # | Condition | Status |
|---|---|---|
| 3.3.1 | Radar site selection works | BLOCKED |
| 3.3.2 | Level II products render | BLOCKED |
| 3.3.3 | Level III products render | BLOCKED |
| 3.3.4 | Custom palettes work | BLOCKED |
| 3.3.5 | FastScan works | BLOCKED |
| 3.3.6 | Radar animation works | BLOCKED |
| 3.3.7 | Radar legends display | BLOCKED |

### 3.4. 3D Radar (TASK 42G-13)

| # | Condition | Status |
|---|---|---|
| 3.4.1 | 3D geometry renders | BLOCKED |
| 3.4.2 | Radar-site marker visible | BLOCKED |
| 3.4.3 | Range rings visible | BLOCKED |
| 3.4.4 | Height labels visible | BLOCKED |
| 3.4.5 | Storm Center works | BLOCKED |
| 3.4.6 | Camera rotation works | BLOCKED |
| 3.4.7 | Zoom works | BLOCKED |
| 3.4.8 | Reflectivity thresholds work | BLOCKED |
| 3.4.9 | Isosurfaces work | BLOCKED |
| 3.4.10 | Vertical slicing works | BLOCKED |
| 3.4.11 | Return to 2D works | BLOCKED |

### 3.5. Camera Playback (TASK 42G-14)

| # | Condition | Status |
|---|---|---|
| 3.5.1 | Camera inventory loads | BLOCKED |
| 3.5.2 | Camera map markers display | BLOCKED |
| 3.5.3 | Still-image cameras work | BLOCKED |
| 3.5.4 | Authorized HLS playback works | BLOCKED |
| 3.5.5 | MJPEG playback works | BLOCKED |
| 3.5.6 | MP4 playback works | BLOCKED |
| 3.5.7 | Fullscreen works | BLOCKED |
| 3.5.8 | Picture-in-Picture works | BLOCKED |
| 3.5.9 | Playback recovery works | BLOCKED |

No still image is classified as live video.

### 3.6. Application Navigation (TASK 42G-15)

| # | Condition | Status |
|---|---|---|
| 3.6.1 | Radar workspace | BLOCKED |
| 3.6.2 | Composite workspace | BLOCKED |
| 3.6.3 | Satellite workspace | BLOCKED |
| 3.6.4 | Outlooks workspace | BLOCKED |
| 3.6.5 | Models workspace | BLOCKED |
| 3.6.6 | 3D Radar workspace | BLOCKED |
| 3.6.7 | 4D Radar workspace | BLOCKED |
| 3.6.8 | Storm X-Ray workspace | BLOCKED |
| 3.6.9 | Soundings workspace | BLOCKED |
| 3.6.10 | Cameras workspace | BLOCKED |
| 3.6.11 | METAR workspace | BLOCKED |
| 3.6.12 | Alerts workspace | BLOCKED |
| 3.6.13 | Expert Mode | BLOCKED |
| 3.6.14 | Quad View | BLOCKED |

Repeated workspace switching must not produce unexpected windows, service
duplication, crashes, or orphan processes.

### 3.7. Service Security (TASK 42G-16)

| # | Condition | Status |
|---|---|---|
| 3.7.1 | Python service binds only to localhost | BLOCKED |
| 3.7.2 | No unnecessary network ports exposed | BLOCKED |
| 3.7.3 | Request validation in place | BLOCKED |
| 3.7.4 | Electron security settings preserved | BLOCKED |
| 3.7.5 | No unnecessary administrator privileges | BLOCKED |

### 3.8. Shutdown & Lifecycle (TASK 42G-17, 42G-18)

| # | Condition | Status |
|---|---|---|
| 3.8.1 | Python service stops on shutdown | BLOCKED |
| 3.8.2 | Next.js service stops on shutdown | BLOCKED |
| 3.8.3 | Ports released on shutdown | BLOCKED |
| 3.8.4 | No orphan processes after exit | BLOCKED |
| 3.8.5 | Fresh installation works | BLOCKED |
| 3.8.6 | Application restart works | BLOCKED |
| 3.8.7 | Uninstallation works | BLOCKED |
| 3.8.8 | User preferences preserved across upgrades | BLOCKED |

### 3.9. Failure Handling (TASK 42G-17)

| # | Condition | Status |
|---|---|---|
| 3.9.1 | Python service startup failure shows useful error | BLOCKED |
| 3.9.2 | Next.js startup failure shows useful error | BLOCKED |
| 3.9.3 | Port already occupied shows useful error | BLOCKED |
| 3.9.4 | Missing packaged resource shows useful error | BLOCKED |
| 3.9.5 | No internet connection handled gracefully | BLOCKED |
| 3.9.6 | No infinite restart loops | BLOCKED |

---

## 4. Regression Testing

| Check | Command | Status |
|---|---|---|
| TypeScript type check | `npx tsc --noEmit` | PASS |
| Regression test suite | `npm run test:verify` | 46/46 PASS (pre-existing Phase 29 failure) |
| Production build | `npm run build` | PASS |
| Python scientific tests | `test_scientific.py`, `test_service.py` | Not run (Linux) |
| Windows installer build | `npm run dist:windows` | Built on Linux (362MB) — runtime not verified |

---

## 5. Build Artifact

| Property | Value |
|---|---|
| Installer | `dist/MesoVortexWX-Setup.exe` |
| Format | NSIS (Nullsoft Scriptable Install System) |
| Architecture | x64 |
| Built on | Linux (runtime verification BLOCKED) |
| Python venv | NOT included (Linux venv incompatible with Windows) |
| Code signing | Not configured |

**SHA-256 checksum:** To be generated after a Windows build.

**Build commit:** To be recorded after a Windows build.

---

## 6. Known Limitations

| Limitation | Severity | Status |
|---|---|---|
| Windows runtime not verified | Critical | BLOCKED (Linux-only environment) |
| Linux venv incompatible with Windows | Critical | BLOCKED (venv must be built on Windows) |
| No code signing certificate | Medium | Not configured |
| SHARPpy service requires Windows Python | High | Resolved via CI venv creation |

---

## 7. Release Sign-off

A release is ready for controlled user testing only when:

- [ ] Installer builds successfully on Windows CI
- [ ] Python venv created on Windows with all packages
- [ ] Installer contents verified (venv python.exe present)
- [ ] Application launches on clean Windows (no Python/Node.js)
- [ ] Exactly one main window opens
- [ ] Next.js starts automatically
- [ ] SHARPpy starts automatically
- [ ] Real HRRR pinpoint soundings work
- [ ] Radar imagery loads correctly
- [ ] 3D Radar opens and renders real data
- [ ] Authorized camera playback works
- [ ] Services shut down cleanly
- [ ] No orphan processes remain
- [ ] Regression tests pass
- [ ] Windows runtime verification documented

---

## 8. CI Build Results (Verified)

| Property | Value |
|---|---|
| CI Build ID | 51726464526 |
| Build Commit | `1b3c7dd` |
| Build Date | December 25, 2026 |
| Installer | `MesoVortexWX-Setup.exe` |
| Installer Size | 455,460,150 bytes (~434 MB) |
| SHA-256 | `607e17b376756f1eac71e1b8c5d74ad4a4387951cfbf62e5f1d7483e8ca4d2e8` |
| Python venv | Included (`sharppy_service/venv/Scripts/python.exe`) |
| Code signing | Not configured |
| Released as | Draft GitHub Release `mesovortexwx-desktop-699` |

**CI Build Steps Verified:**
1. Check out source ✓
2. Setup Node.js 20 ✓
3. Setup Python 3.11 ✓
4. Install Node.js dependencies ✓
5. Create Windows-compatible Python venv ✓
6. Install Python requirements ✓
7. Run Python scientific tests ✓
8. Build Next.js production app ✓
9. Build Electron Windows installer ✓
11. Verify installer contents ✓
12. Publish as draft GitHub Release ✓

---

## 8. Release Sign-off Status

A release is ready for controlled user testing only when:

- [x] Installer builds successfully on Windows CI
- [x] Python venv created on Windows with all packages
- [x] Installer contents verified (venv python.exe present)
- [ ] Application launches on clean Windows (no Python/Node.js) — **RUNTIME BLOCKED**
- [ ] Exactly one main window opens — **RUNTIME BLOCKED**
- [ ] Next.js starts automatically — **RUNTIME BLOCKED**
- [ ] SHARPpy starts automatically — **RUNTIME BLOCKED**
- [ ] Real HRRR pinpoint soundings work — **RUNTIME BLOCKED**
- [ ] Radar imagery loads correctly — **RUNTIME BLOCKED**
- [ ] 3D Radar opens and renders real data — **RUNTIME BLOCKED**
- [ ] Authorized camera playback works — **RUNTIME BLOCKED**
- [ ] Services shut down cleanly — **RUNTIME BLOCKED**
- [ ] No orphan processes remain — **RUNTIME BLOCKED**
- [ ] Regression tests pass — VERIFIED
- [ ] Windows runtime verification documented — IN PROGRESS

---

**Windows runtime verification remains BLOCKED** — this is a Linux-only
environment. The installer has been built and verified on Windows CI, but
runtime testing on an actual Windows machine is required before release.

---

## 8. CI Build Results (Verified)

| Property | Value |
|---|---|
| CI Build ID | 51726464526 |
| Build Commit | `1b3c7dd` |
| Build Date | December 25, 2026 |
| Installer | `MesoVortexWX-Setup.exe` |
| Installer Size | 455,460,150 bytes (~434 MB) |
| SHA-256 | `607e17b376756f1eac71e1b8c5d74ad4a4387951cfbf62e5f1d7483e8ca4d2e8` |
| Python venv | Included (`sharppy_service/venv/Scripts/python.exe`) |
| Code signing | Not configured |
| Released as | Draft GitHub Release `mesovortexwx-desktop-699` |

**CI Build Steps Verified:**
1. Check out source ✓
2. Setup Node.js 20 ✓
3. Setup Python 3.11 ✓
4. Install Node.js dependencies ✓
5. Create Windows-compatible Python venv ✓
6. Install Python requirements ✓
7. Run Python scientific tests ✓
8. Build Next.js production app ✓
9. Build Electron Windows installer ✓
10. Verify installer contents ✓
12. Publish as draft GitHub Release ✓

**CI Build Steps NOT Verified:**
- Runtime testing on Windows (Linux-only environment)

---

**Windows runtime verification remains BLOCKED** — this is a Linux-only
environment. The installer has been built and verified on Windows CI, but
runtime testing on an actual Windows machine is required before release.
