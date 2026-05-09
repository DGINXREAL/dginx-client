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

  projects: {
    create: (workspacePath, name) => ipcRenderer.invoke('projects.create', workspacePath, name),
    rename: (path, newName) => ipcRenderer.invoke('projects.rename', path, newName),
    delete: (path) => ipcRenderer.invoke('projects.delete', path),
  },

  folders: {
    create: (parentPath, name) => ipcRenderer.invoke('folders.create', parentPath, name),
    rename: (path, newName) => ipcRenderer.invoke('folders.rename', path, newName),
    delete: (path) => ipcRenderer.invoke('folders.delete', path),
  },

  requests: {
    create: (parentPath, input) => ipcRenderer.invoke('requests.create', parentPath, input),
    rename: (path, newName) => ipcRenderer.invoke('requests.rename', path, newName),
    delete: (path) => ipcRenderer.invoke('requests.delete', path),
    read: (path) => ipcRenderer.invoke('requests.read', path),
    update: (path, request) => ipcRenderer.invoke('requests.update', path, request),
    send: (path, request) => ipcRenderer.invoke('requests.send', path, request),
  },
};

contextBridge.exposeInMainWorld('api', api);
