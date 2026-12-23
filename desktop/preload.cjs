/**
 * MesoVortexWX Electron Preload Script (Phase 40C P1 — Windows Packaging)
 *
 * Exposes a limited, typed API to the renderer via contextBridge.
 * No Node.js integration in the renderer — all communication goes through IPC.
 */

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMappedWorld('mesovortex', {
  getServiceStatus: () => ipcRenderer.invoke('get-service-status'),
  platform: process.platform,
  isPackaged: process.env.NODE_ENV === 'production',
});
