# MesoVortexWX Windows Build Process

**Date:** 2026-12-24  
**Repository:** https://github.com/centralarkgospelmeeting-star/MesoVortexWX  
**Branch:** main  

---

## 1. Overview

This document describes how to build a self-contained Windows installer for
MesoVortexWX. The installer bundles:

- The Electron application (Next.js production build)
- A Windows-compatible Python virtual environment with the SHARPpy service
- All required Python packages (fastapi, uvicorn, numpy, scipy, requests, pydantic)

Ordinary Windows users install and run the application **without installing
Python, Node.js, or any development tools**.

---

## 2. Build Environment

The Windows installer **must** be built on a Windows machine. A Linux-created
Python virtual environment contains `bin/python`, but the Windows Electron
application expects `Scripts/python.exe`. A Linux venv is **not** usable on
Windows.

| Component | Version | Notes |
|---|---|---|
| OS | Windows 10/11 (64-bit) | CI runner: `windows-latest` |
| Node.js | 20.x | `actions/setup-node@v4` |
| Python | 3.11 | `actions/setup-python@v5` |
| Electron | 35.x | From package.json devDependencies |
| electron-builder | 26.x | From package.json devDependencies |

---

## 3. Build Steps (CI)

The build is defined in `.github/workflows/windows-installer.yml`:

1. **Check out source** — `actions/checkout@v4`
2. **Set up Node.js** — `actions/setup-node@v4` with node 20
3. **Set up Python** — `actions/setup-python@v5` with python 3.11
4. **Install Node.js dependencies** — `npm install`
5. **Create Windows-compatible Python venv** — `python -m venv sharppy_service/venv`, then install `sharppy_service/requirements.txt`
6. **Run Python scientific tests** — `test_scientific.py` and `test_service.py`
7. **Build installer** — `npm run dist:windows`
8. **Verify installer contents** — Check that `venv/Scripts/python.exe` and Python service files are present
9. **Publish installer** — GitHub Release (via `softprops/action-gh-release@v2`)

---

## 4. Build Steps (Local Windows)

On a Windows machine with Node.js and Python installed:

```powershell
# Clone the repository
git clone https://github.com/centralarkgospelmeeting-star/MesoVortexWX.git
cd MesoVortexWX

# Install Node.js dependencies
npm install

# Create and configure the Python virtual environment
node scripts/build-python-windows.mjs

# Build the Windows installer
npm run dist:windows
```

The output is `dist/MesoVortexWX-Setup.exe`.

---

## 4.1. Build Script: `scripts/build-python-windows.mjs`

This Node.js script runs on Windows and:

1. Creates `sharppy_service/venv/` using `python -m venv`
2. Upgrades pip
3. Installs `sharppy_service/requirements.txt`
4. Verifies all required imports (fastapi, uvicorn, numpy, scipy, requests, pydantic)
5. Runs the Python scientific test suite (`test_scientific.py`, `test_service.py`)
6. Reports the venv python.exe path

**Must be run on Windows.** It refuses to run on Linux/macOS.

---

## 5. Packaging Configuration

| File | Purpose |
|---|---|
| `package.json` (`build.files`) | Lists files included in the installer: `desktop/**/*`, `.next/standalone/**/*`, `public/service-worker.js`, `sharppy_service/app.py`, `sharppy_service/hrrr_decoder.py`, `sharppy_service/requirements.txt` |
| `electron-builder.json` | Windows (NSIS) packaging configuration: appId, productName, icon, publisher, oneClick installer |
| `desktop/main.cjs` | Electron main process: launches Next.js standalone server + bundled Python service, waits for health endpoints, creates single BrowserWindow |
| `desktop/preload.cjs` | Preload script: exposes `mesovortex` API via contextBridge (contextIsolation, nodeIntegration disabled) |

---

## 6. Python Service Packaging

The SHARPpy Python service (`sharppy_service/app.py`) requires:

| Package | Version | Purpose |
|---|---|---|
| fastapi | 0.104.1 | Web framework |
| uvicorn | 0.24.0 | ASGI server |
| numpy | >=1.15 | Numerical computing |
| scipy | >=1.7 | Scientific computing |
| requests | >=2.28 | HTTP client (HRRR GRIB2 download) |
| python-dateutil | >=2.8 | Date utilities |
| pydantic | >=2.0 | Data validation |

The venv is located at `sharppy_service/venv/` relative to the repository root.
On Windows, the Python executable is `sharppy_service/venv/Scripts/python.exe`.

The Electron main process (`desktop/main.cjs`):

1. Locates the bundled Python executable at `resources/app/sharppy_service/venv/Scripts/python.exe` (packaged) or `sharppy_service/venv/Scripts/python.exe` (dev)
2. Launches `sharppy_service/app.py` as a child process
3. Waits for `http://127.0.0.1:8000/api/health` to respond (30s bounded timeout)
4. Only then launches the Next.js server and opens the BrowserWindow
5. On shutdown, kills both processes

---

## 7. CI Configuration

`.github/workflows/windows-installer.yml` runs on `windows-latest` and:

- Builds on every push to `main` and on manual dispatch
- Creates the Windows venv and installs Python dependencies
- Runs Python scientific tests before building
- Verifies installer contents (venv python.exe present, service files present)
- Publishes the installer as a GitHub Release

**Does not** auto-publish a public release. The release is created as a draft
that requires manual review.

---

## 8. Version Numbers

| Component | Source |
|---|---|
| Node.js | 20 (actions/setup-node@v4) |
| Python | 3.11 (actions/setup-python@v5) |
| Electron | ^35.0.0 (package.json devDependencies) |
| electron-builder | ^26.0.12 (package.json devDependencies) |
| fastapi | 0.104.1 (sharppy_service/requirements.txt) |
| uvicorn | 0.24.0 (sharppy_service/requirements.txt) |
| numpy | >=1.15 (sharppy_service/requirements.txt) |
| scipy | >=1.7 (sharppy_service/requirements.txt) |
| requests | >=2.28 (sharppy_service/requirements.txt) |
| pydantic | >=2.0 (sharppy_service/requirements.txt) |

Do not invent dependency versions. Use the versions listed above.
