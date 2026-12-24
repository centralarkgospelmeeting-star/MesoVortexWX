const { app, BrowserWindow, dialog, utilityProcess, ipcMain } = require('electron');
const path = require('node:path');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const { performance } = require('node:perf_hooks');

// 1. Force the computer's graphics card to handle radar loops at 60-120 FPS
app.commandLine.appendSwitch('enable-gpu-rasterization');
app.commandLine.appendSwitch('ignore-gpu-blocklist');
app.commandLine.appendSwitch('enable-zero-copy');

const PORT = '3217';
const SHARPPY_PORT = '8000';
const APP_URL = `http://127.0.0.1:${PORT}`;
const STARTUP_MARKS = {};
let serverProcess;
let pythonProcess;
let mainWindow;
let serverOutput = '';
let serverExitDetails = '';
let focusWhenReady = false;

app.setAppUserModelId('org.mesovortexwx.desktop');

// --- Python SHARPpy service paths ---
const isDev = process.env.NODE_ENV !== 'production' || !app.isPackaged;
const PYTHON_DIR = isDev
  ? path.join(process.cwd(), 'sharppy_service')
  : path.join(app.getAppPath(), 'sharppy_service');
const PYTHON_EXE = isDev
  ? path.join(
      process.cwd(),
      'sharppy_service',
      'venv',
      process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python'
    )
  : path.join(
      PYTHON_DIR,
      'venv',
      process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python'
    );
const PYTHON_SCRIPT = path.join(PYTHON_DIR, 'app.py');
const SHARPPY_HEALTH_URL = `http://127.0.0.1:${SHARPPY_PORT}/api/health`;

// In packaged production mode, the application MUST use the bundled Python
// virtual environment. System Python fallback is disabled: ordinary users
// must not need Python installed. The Windows build workflow (see
// docs/WINDOWS-BUILD-PROCESS.md) creates a Windows-compatible venv with
// Scripts/python.exe and all required packages.
function resolvePythonExe() {
  if (fs.existsSync(PYTHON_EXE)) return PYTHON_EXE;
  if (isDev && process.platform === 'win32') {
    // Development mode only: allow system Python discovery for convenience.
    const candidates = ['python.exe', 'python3.exe', 'py.exe'];
    for (const name of candidates) {
      try {
        const { spawnSync } = require('child_process');
        const res = spawnSync('where', [name], { encoding: 'utf8' });
        if (res.status === 0 && res.stdout.trim()) return name;
      } catch { /* continue */ }
    }
  }
  // Packaged mode: no fallback. Return the expected path so the caller can
  // report a clear "not found" error.
  return PYTHON_EXE;
}

// Prevent Windows (or another launcher) from starting multiple app processes.
// A second launch will ask the first instance to focus its existing window.
const gotTheLock = app.requestSingleInstanceLock();

function mark(label) {
  STARTUP_MARKS[label] = performance.now();
  console.log(`[startup] ${label}: +${(STARTUP_MARKS[label] - (STARTUP_MARKS.previous || 0)).toFixed(0)}ms (total ${STARTUP_MARKS[label].toFixed(0)}ms)`);
  STARTUP_MARKS.previous = STARTUP_MARKS[label];
}

function appendServerOutput(source, chunk) {
  const text = chunk.toString().trim();
  if (!text) return;
  serverOutput = `${serverOutput}\n[${source}] ${text}`.slice(-8000);
}

function appendPythonOutput(source, chunk) {
  const text = chunk.toString().trim();
  if (!text) return;
  serverOutput = `${serverOutput}\n[${source}] ${text}`.slice(-8000);
}

function spawnPython() {
  const pythonExe = resolvePythonExe();
  const pythonDir = path.dirname(PYTHON_SCRIPT);
  if (!fs.existsSync(pythonExe)) {
    const bundled = isDev ? 'development venv' : 'bundled Python venv';
    console.error(
      `[desktop] Python executable not found: ${pythonExe}\n` +
      `[desktop] Ensure ${bundled} exists at sharppy_service/venv/`
    );
    return null;
  }
  const proc = spawn(pythonExe, [PYTHON_SCRIPT], {
    cwd: pythonDir,
    env: { ...process.env, PYTHONUNBUFFERED: '1' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  proc.stdout?.on('data', (chunk) => appendPythonOutput('sharppy-stdout', chunk));
  proc.stderr?.on('data', (chunk) => appendPythonOutput('sharppy-stderr', chunk));
  proc.on('error', (err) => {
    console.error(`[desktop] Python process error: ${err.message}`);
  });
  proc.on('exit', (code) => {
    console.log(`[desktop] Python process exited with code ${code}`);
  });
  return proc;
}

// Wait for the SHARPpy Python service to become healthy. Bounded with a
// startup timeout so the application does not hang indefinitely if the
// bundled Python service fails to launch.
async function waitForPythonService(timeoutMs = 30_000) {
  const start = Date.now();
  const intervalMs = 500;
  while (Date.now() - start < timeoutMs) {
    if (pythonProcess && pythonProcess.exitCode != null) {
      throw new Error(
        `SHARPpy Python service exited unexpectedly (code ${pythonProcess.exitCode}).\n` +
        `Check the application logs for Python service output.`
      );
    }
    try {
      const response = await fetch(SHARPPY_HEALTH_URL, {
        signal: AbortSignal.timeout(2000),
        headers: { Accept: 'application/json' },
      });
      if (response.ok) return;
    } catch {
      // Service is still starting up
    }
    await new Promise((resolve) => setTimeout(resolve, intervalMs));
  }
  throw new Error(
    `SHARPpy Python service did not become healthy within ${timeoutMs} ms.\n` +
    `Verify that the bundled Python venv contains fastapi, uvicorn, numpy, ` +
    `scipy, requests, and pydantic.`
  );
}

// Phase 34A real-world failure: the released .exe was reported to open new
// windows when the Composite tab was clicked. The renderer itself never calls
// window.open for the Composite tab, but any stray window.open (or a
// target="_blank" link) would reach this handler. Per the verified success
// criteria, no new window may appear: every window.open is denied, whether
// the URL is app-internal or external. External links (target="_blank"
// anchors) are handled by the renderer instead; log every attempt so
// real-world reports can be traced from the main-process stdout.
function windowOpenHandler({ url }) {
  const target = String(url || '');
  console.log(`[desktop] window-open requested: ${target || '(no url)'}`);
  return { action: 'deny' };
}

function blockExternalNavigation(event, url) {
  const target = String(url || '');
  console.log(`[desktop] navigation attempted outside the app: ${target || '(no url)'}`);
  event.preventDefault();
}

async function waitForServer() {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    if (serverProcess && serverProcess.exitCode != null) {
      const details = serverOutput || serverExitDetails || 'The server process exited without reporting an error.';
      throw new Error(`The local weather app server stopped unexpectedly.\n\n${details}`);
    }
    try {
      const response = await fetch(APP_URL);
      if (response.ok) return;
    } catch {
      // Server is still starting up
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  const details = serverOutput || 'No server output was captured.';
  throw new Error(`The local weather app server did not start in time.\n\n${details}`);
}

async function createWindow() {
  // Start the SHARPpy Python service first (bundled with the app).
  // The Next.js server depends on it for HRRR soundings, so Python must be
  // healthy before we open the application window.
  pythonProcess = spawnPython();
  if (!pythonProcess) {
    dialog.showErrorBox(
      'MesoVortexWX could not start',
      'The bundled Python executable was not found. Reinstall the application.\n\n' +
      'If you are building from source, see docs/WINDOWS-BUILD-PROCESS.md.'
    );
    app.quit();
    return;
  }

  try {
    await waitForPythonService();
    mark('python-ready');
  } catch (error) {
    dialog.showErrorBox(
      'MesoVortexWX could not start',
      `${error.message}\n\nPlease check startup diagnostics.`
    );
    app.quit();
    return;
  }

  const serverPath = path.join(app.getAppPath(), '.next', 'standalone', 'server.js');
  serverProcess = utilityProcess.fork(serverPath, [], {
    cwd: path.dirname(serverPath),
    env: {
      ...process.env,
      PORT,
      HOSTNAME: '127.0.0.1',
      NODE_ENV: 'production'
    },
    stdio: ['ignore', 'pipe', 'pipe'],
    serviceName: 'MesoVortexWX Server'
  });

  serverProcess.stdout?.on('data', (chunk) => appendServerOutput('stdout', chunk));
  serverProcess.stderr?.on('data', (chunk) => appendServerOutput('stderr', chunk));
  serverProcess.on('error', (error) => {
    serverExitDetails = `Failed to launch the server process: ${error.message}`;
  });
  serverProcess.on('exit', (code) => {
    serverExitDetails = `Server process exited with code ${code}.`;
  });

  try {
    await waitForServer();
    mark('server-ready');
  } catch (error) {
    // Shut down the Python service we started so we don't orphan it.
    if (pythonProcess && pythonProcess.exitCode == null) pythonProcess.kill();
    dialog.showErrorBox(
      'MesoVortexWX could not start',
      `${error.message}\n\nPlease check startup diagnostics.`
    );
    app.quit();
    return;
  }

  const winCreateStart = performance.now();
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 960,
    minWidth: 900,
    minHeight: 650,
    title: 'MesoVortexWX',
    backgroundColor: '#020817',
    autoHideMenuBar: true,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      preload: path.join(__dirname, 'preload.cjs')
    }
  });
  mark('window-created');

  mainWindow.webContents.setWindowOpenHandler(windowOpenHandler);

  await mainWindow.loadURL(APP_URL);
  mark('url-loaded');

  mainWindow.webContents.on('will-navigate', blockExternalNavigation);

  mainWindow.webContents.on('did-finish-load', () => {
    mark('did-finish-load');
    const total = (STARTUP_MARKS['did-finish-load'] - STARTUP_MARKS['app-ready']).toFixed(0);
    console.log(`[startup] TOTAL app-ready → did-finish-load: ${total}ms`);
  });

  if (focusWhenReady && mainWindow && !mainWindow.isDestroyed()) {
    focusWhenReady = false;
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.show();
    mainWindow.focus();
  }
}

// Any webContents created later (e.g. a stray window) gets the same rules.
app.on('web-contents-created', (event, contents) => {
  contents.setWindowOpenHandler(windowOpenHandler);
  contents.on('will-navigate', blockExternalNavigation);
});

if (!gotTheLock) {
  // Another MesoVortexWX process is already running. Exit without starting
  // another local server or creating another BrowserWindow.
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.show();
      mainWindow.focus();
    } else {
      // The first instance may still be waiting for its local server.
      focusWhenReady = true;
    }
  });

  app.whenReady().then(() => {
    mark('app-ready');
    createWindow();
  }).catch((error) => {
    dialog.showErrorBox('MesoVortexWX could not start', error.message);
    app.quit();
  });

  app.on('window-all-closed', () => app.quit());
  app.on('before-quit', () => {
    if (serverProcess && serverProcess.exitCode == null) serverProcess.kill();
    if (pythonProcess && pythonProcess.exitCode == null) pythonProcess.kill();
  });

  // IPC handler: expose service status to renderer
  ipcMain.handle('get-service-status', async () => {
    return {
      nextRunning: serverProcess !== null && serverProcess.exitCode == null,
      pythonRunning: pythonProcess !== null && pythonProcess.exitCode == null,
      nextPort: PORT,
      sharppyPort: SHARPPY_PORT,
    };
  });
}
