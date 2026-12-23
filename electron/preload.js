/**
 * MesoVortexWX Electron Preload Script (Phase 40B P1)
 *
 * Exposes a limited, typed API to the renderer via contextBridge.
 * No Node.js integration in the renderer — all communication goes through IPC.
 */

import { contextBridge, ipcRenderer } from 'electron';

contextBridge.exposeInMappedWorld('mesovortex', {
  getServiceStatus: () => ipcRenderer.invoke('get-service-status'),
  platform: process.platform,
  isPackaged: process.env.NODE_ENV !== 'development',
});

export type { };
