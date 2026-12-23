#!/usr/bin/env node
/**
 * prepare-python-windows.mjs
 *
 * Prepares the SHARPpy Python service for Windows packaging.
 * Downloads the Python embeddable package, installs dependencies,
 * and stages everything for electron-builder to bundle.
 *
 * Run on a Windows build machine before `npm run dist:windows`.
 */

import { execSync } from 'node:child_process';
import { mkdir, copyFile, readdir, stat } from 'node:fs/promises';
import path from 'node:path';

const root = process.cwd();
const pythonDir = path.join(root, 'sharppy_service');
const distPythonDir = path.join(root, 'dist-python');
const embeddableUrl =
  'https://www.python.org/ftp/python/3.12.3/python-3.12.3-embed-amd64.zip';
const zipPath = path.join(root, 'python-embed.zip');

async function downloadFile(url, dest) {
  const https = await import('node:https');
  const fs = await import('node:fs');
  return new Promise((resolve, reject) => {
    const file = fs.createWriteStream(dest);
    https.get(url, (resp) => {
      resp.pipe(file);
      file.on('finish', () => resolve());
    }).on('error', reject);
  });
}

async function unzip(zip, dest) {
  // Use PowerShell's Expand-Archive on Windows
  execSync(`powershell -Command "Expand-Archive -Path '${zip}' -DestinationPath '${dest}' -Force"`, {
    stdio: 'inherit',
  });
}

async function copyRecursive(src, dest) {
  await mkdir(dest, { recursive: true });
  const entries = await readdir(src, { withFileTypes: true });
  for (const entry of entries) {
    const srcPath = path.join(src, entry.name);
    const destPath = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      await copyRecursive(srcPath, destPath);
    } else {
      await copyFile(srcPath, destPath);
    }
  }
}

async function main() {
  console.log('[prepare-python-windows] Staging Python for Windows packaging…');

  // Stage dist-python directory
  await mkdir(distPythonDir, { recursive: true });

  // Download Python embeddable package if not already present
  if (!require('node:fs').existsSync(zipPath)) {
    console.log('[prepare-python-windows] Downloading Python embeddable package…');
    await downloadFile(embeddableUrl, zipPath);
  }

  // Extract to dist-python
  const extractDir = path.join(distPythonDir, 'python-embed');
  await mkdir(extractDir, { recursive: true });
  await unzip(zipPath, extractDir);

  // Copy the SHARPpy service files
  const svcDir = path.join(distPythonDir, 'sharppy_service');
  await mkdir(svcDir, { recursive: true });
  await copyRecursive(pythonDir, svcDir);

  // Create a .pth file to add the service directory to sys.path
  const pthPath = path.join(extractDir, 'sharppy_service.pth');
  await require('node:fs').promises.writeFile(pthPath, pythonDir + '\n');

  // Install dependencies into the embeddable Python
  const pythonExe = path.join(extractDir, 'python.exe');
  const requirements = path.join(svcDir, 'requirements.txt');
  console.log('[prepare-python-windows] Installing Python dependencies…');
  execSync(`"${pythonExe}" -m pip install --target "${extractDir}\\site-packages" -r "${requirements}"`, {
    stdio: 'inherit',
  });

  console.log('[prepare-python-windows] Done. Staged at: dist-python/');
  console.log('[prepare-python-windows] The electron-builder config will bundle dist-python/python-embed as resources/python.');
}

main().catch((err) => {
  console.error('[prepare-python-windows] Failed:', err);
  process.exit(1);
});
