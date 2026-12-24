#!/usr/bin/env node
/**
 * scripts/build-python-windows.mjs
 *
 * Prepares and validates the Windows-compatible Python virtual environment
 * for the MesoVortexWX SHARPpy service.
 *
 * This script MUST be run on a Windows machine. It cannot be used on Linux
 * because a Linux virtual environment contains bin/python, not
 * Scripts/python.exe, which the Windows Electron application expects.
 *
 * Usage (on Windows, in PowerShell):
 *   node scripts/build-python-windows.mjs
 *
 * What it does:
 *   1. Creates sharppy_service/venv/ using python -m venv
 *   2. Upgrades pip
 *   3. Installs sharppy_service/requirements.txt
 *   4. Verifies all required imports (fastapi, uvicorn, numpy, scipy,
 *      requests, pydantic)
 *   5. Runs the Python scientific test suite
 *   6. Reports the venv python.exe path for packaging
 *
 * The resulting venv is committed to the repository (or included in the
 * build via electron-builder files/extraFiles) so the packaged Windows
 * application can launch the SHARPpy service without requiring the user
 * to install Python.
 */

import { execSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { platform } from 'node:process';

const VENV_PYTHON = platform === 'win32'
  ? 'sharppy_service/venv/Scripts/python.exe'
  : 'sharppy_service/venv/bin/python';

const REQUIRED_PACKAGES = ['fastapi', 'uvicorn', 'numpy', 'scipy', 'requests', 'pydantic'];

function run(cmd) {
  console.log(`> ${cmd}`);
  execSync(cmd, { stdio: 'inherit' });
}

function main() {
  if (platform === 'linux' || platform === 'darwin') {
    console.error('ERROR: This script must be run on Windows.');
    console.error('A Linux-created venv contains bin/python, not Scripts/python.exe.');
    console.error('The Windows Electron application expects Scripts/python.exe.');
    process.exit(1);
  }

  console.log('=== MesoVortexWX Windows Python Build ===\n');

  // 1. Create venv
  console.log('1. Creating Python virtual environment...');
  run('python -m venv sharppy_service/venv');

  // 2. Upgrade pip
  console.log('\n2. Upgrading pip...');
  run(`"${VENV_PYTHON}" -m pip install --upgrade pip`);

  // 3. Install requirements
  console.log('\n3. Installing Python dependencies...');
  run(`"${VENV_PYTHON}" -m pip install -r sharppy_service/requirements.txt`);

  // 4. Verify imports
  console.log('\n4. Verifying Python imports...');
  const importTest = REQUIRED_PACKAGES.map((p) => `import ${p}`).join('; ');
  run(`"${VENV_PYTHON}" -c "${importTest}; print('All imports OK')"`);

  // 5. Run scientific tests
  console.log('\n5. Running Python scientific tests...');
  run(`"${VENV_PYTHON}" sharppy_service/test_scientific.py`);
  run(`"${VENV_PYTHON}" sharppy_service/test_service.py`);

  // 6. Report
  console.log('\n=== Build complete ===');
  console.log(`Python executable: ${VENV_PYTHON}`);
  console.log(`Requirements: ${REQUIRED_PACKAGES.join(', ')}`);
  console.log('\nNext: run "npm run dist:windows" to package the Windows installer.');
  console.log('The venv will be included via electron-builder files/extraFiles.');
}

main();
