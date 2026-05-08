import { contextBridge, ipcRenderer } from 'electron';
import type { DginxApi } from './shared/api';

const api: DginxApi = {
  ping: () => ipcRenderer.invoke('ping'),
  workspace: {
    getSavedPath: () => ipcRenderer.invoke('workspace.getSavedPath'),
    pickAndOpen: () => ipcRenderer.invoke('workspace.pickAndOpen'),
    openByPath: (path) => ipcRenderer.invoke('workspace.openByPath', path),
    forget: () => ipcRenderer.invoke('workspace.forget'),
  },
};

contextBridge.exposeInMainWorld('api', api);
