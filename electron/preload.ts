import { contextBridge, ipcRenderer, webUtils } from 'electron';
import { IPC, type OrganizerApi } from '../src/shared/api';
import type { ProgressEvent } from '../src/engine/types';

function subscribe<T>(channel: string, cb: (v: T) => void): () => void {
  const listener = (_e: Electron.IpcRendererEvent, v: T) => cb(v);
  ipcRenderer.on(channel, listener);
  return () => ipcRenderer.removeListener(channel, listener);
}

const api: OrganizerApi = {
  pickFolder: () => ipcRenderer.invoke(IPC.pickFolder),
  pathForFile: (file) => webUtils.getPathForFile(file),
  analyze: (root) => ipcRenderer.invoke(IPC.analyze, root),
  execute: (planId, skipUnits) => ipcRenderer.invoke(IPC.execute, planId, skipUnits),
  cancel: () => ipcRenderer.invoke(IPC.cancel),
  history: () => ipcRenderer.invoke(IPC.history),
  undo: (id) => ipcRenderer.invoke(IPC.undo, id),
  getSettings: () => ipcRenderer.invoke(IPC.getSettings),
  saveSettings: (patch) => ipcRenderer.invoke(IPC.saveSettings, patch),
  setKey: (provider, key) => ipcRenderer.invoke(IPC.setKey, provider, key),
  removeKey: (provider) => ipcRenderer.invoke(IPC.removeKey, provider),
  testAi: (provider, model, baseUrl) => ipcRenderer.invoke(IPC.testAi, provider, model, baseUrl),
  openPath: (p) => ipcRenderer.invoke(IPC.openPath, p),
  openExternal: (url) => ipcRenderer.invoke(IPC.openExternal, url),
  onProgress: (cb) => subscribe<ProgressEvent>(IPC.progress, cb),
  onOpenFolder: (cb) => subscribe<string>(IPC.openFolder, cb),
};

contextBridge.exposeInMainWorld('api', api);
