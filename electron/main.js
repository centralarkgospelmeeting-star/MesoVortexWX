/**
 * MesoVortexWX Electron Main Process (Phase 40B P1 — Windows Packaging)
 *
 * Runs the Next.js production server and the SHARPpy Python sounding service
 * as child processes. The renderer loads the Next.js app via http://localhost:3000.
 *
 * Python service is launched from the bundled resources. On Windows, the
 * Python runtime is embedded (no user installation required).
 */

import { app, BrowserWindow, ipcMain, protocol, session } from 'electron';
import { spawn, ChildProcess } from 'child_process';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// --- Paths ---

const isDev = process.env.NODE_ENV === 'development' || !app.isPackaged;

const NEXT_DIR = isDev
  ? process.cwd()
  : path.join(process.resourcesPath, 'next');

const PYTHON_DIR = isDev
  ? path.join(process.cwd(), 'sharppy_service')
  : path.join(process.resourcesPath, 'python');

const PYTHON_EXE = isDev
  ? path.join(process.cwd(), 'sharppy_service', 'venv', 'bin', 'python')
  : path.join(
      PYTHON_DIR,
      process.platform === 'win32'
        ? 'python.exe'
        : 'bin/python'
    );

const APP_PORT = 3000;
const SHARPPY_PORT = 8000;

let nextProcess: ChildProcess | null = null;
let pythonProcess: ChildProcess | null = null;
let mainWindow: BrowserWindow | null = null;

// --- Ensure single instance ---

const gotTheLock = app.requestSingleInstanceLock();
if (!gotTheLock) {
  app.quit();
  process.exit(0);
}

app.on('second-instance', () => {
  if (mainWindow) {
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  }
});

// --- Process management ---

function spawnNext(): ChildProcess {
  const env = { ...process.env, NODE_ENV: 'production', PORT: String(APP_PORT) };
  const nextBin = path.join(NEXT_DIR, 'server.js');
  const proc = spawn(process.execPath, [nextBin], {
    cwd: NEXT_DIR,
    env,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  proc.stdout?.on('data', (d) => {
    const msg = d.toString().trim();
    if (msg) console.log(`[next] ${msg}`);
  });
  proc.stderr?.on('data', (d) => {
    const msg = d.toString().trim();
    if (msg) console.error(`[next-err] ${msg}`);
  });
  return proc;
}

function spawnPython(): ChildProcess {
  const env = { ...process.env, PYTHONUNBUFFERED: '1' };
  const proc = spawn(PYTHON_EXE, ['app.py'], {
    cwd: PYTHON_DIR,
    env,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  proc.stdout?.on('data', (d) => {
    const msg = d.toString().trim();
    if (msg) console.log(`[sharppy] ${msg}`);
  });
  proc.stderr?.on('data', (d) => {
    const msg = d.toString().trim();
    if (msg) console.error(`[sharppy-err] ${msg}`);
  });
  return proc;
}

function killTree(proc: ChildProcess | null) {
  if (!proc) return;
  try {
    if (process.platform === 'win32') {
      spawn('taskkill', ['/PID', String(proc.pid), '/T', '/F'], {
        stdio: 'ignore',
      });
    } else {
      proc.kill('SIGTERM');
    }
  } catch {
    /* best effort */
  }
}

function cleanup() {
  killTree(nextProcess);
  killTree(pythonProcess);
  nextProcess = null;
  pythonProcess = null;
}

app.on('before-quit', cleanup);
app.on('will-quit', cleanup);

// --- Window creation ---

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 1024,
    minHeight: 768,
    show: false,
    title: 'MesoVortexWX',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  mainWindow.webContents.on('did-fail-load', (event, errorCode, errorDescription) => {
    console.error('Failed to load:', errorCode, errorDescription);
  });

  mainWindow.once('ready-to-show', () => {
    mainWindow?.show();
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  const url = isDev
    ? `http://localhost:${APP_PORT}`
    : `http://localhost:${APP_PORT}`;

  mainWindow.loadURL(url).catch((err) => {
    console.error('Failed to load URL:', err);
  });
}

// --- App lifecycle ---

app.whenReady().then(async () => {
  // Register scheme so Electron can intercept /api/skewt calls to the Python service
  const ses = session.fromPartition('persist:mesovortexwx');
  ses.webRequest.onBeforeSendHeaders({ urls: [`http://localhost:${SHARPPY_PORT}/*` ] }, (details, callback) => {
    callback({ requestHeaders: details.requestHeaders });
  });

  if (isDev) {
    // Dev mode: expect Next.js and Python service to be running already
    createWindow();
    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
    return;
  }

  // Production mode: start Next.js standalone server
  try {
    nextProcess = spawnNext();
  } catch (err) {
    console.error('Failed to start Next.js server:', err);
  }

  // Start Python SHARPpy service
  try {
    pythonProcess = spawnPython();
  } catch (err) {
    console.error('Failed to start SHARPpy Python service:', err);
  }

  // Wait briefly for servers, then open window
  setTimeout(() => {
    createWindow();
  }, 3000);

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

// --- IPC: expose service status to renderer ---

ipcMain.handle('get-service-status', async () => {
  return {
    nextRunning: nextProcess !== null && !nextProcess.killed,
    pythonRunning: pythonProcess !== null && !pythonProcess.killed,
    nextPort: APP_PORT,
    sharppyPort: SHARPPY_PORT,
  };
});
