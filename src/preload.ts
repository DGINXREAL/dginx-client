import { contextBridge, ipcRenderer } from 'electron';
import type { DginxApi } from './shared/api';

const api: DginxApi = {
  ping: () => ipcRenderer.invoke('ping'),

  workspace: {
    getSavedPath: () => ipcRenderer.invoke('workspace.getSavedPath'),
    pickAndOpen: () => ipcRenderer.invoke('workspace.pickAndOpen'),
    openByPath: (path) => ipcRenderer.invoke('workspace.openByPath', path),
    forget: () => ipcRenderer.invoke('workspace.forget'),
    onChange: (handler) => {
      const wrapped = () => handler();
      ipcRenderer.on('workspace.changed', wrapped);
      return () => ipcRenderer.removeListener('workspace.changed', wrapped);
    },
  },

  projects: {
    create: (workspacePath, name) => ipcRenderer.invoke('projects.create', workspacePath, name),
    rename: (path, newName) => ipcRenderer.invoke('projects.rename', path, newName),
    delete: (path) => ipcRenderer.invoke('projects.delete', path),
    setActiveEnvironment: (path, envName) => ipcRenderer.invoke('projects.setActiveEnvironment', path, envName),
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
    send: (path, request, projectPath, envName) => ipcRenderer.invoke('requests.send', path, request, projectPath, envName),
  },

  environments: {
    read: (path) => ipcRenderer.invoke('environments.read', path),
    update: (path, env) => ipcRenderer.invoke('environments.update', path, env),
    create: (projectPath, name) => ipcRenderer.invoke('environments.create', projectPath, name),
    rename: (path, newName) => ipcRenderer.invoke('environments.rename', path, newName),
    delete: (path) => ipcRenderer.invoke('environments.delete', path),
  },

  schema: {
    introspect: (input) => ipcRenderer.invoke('schema.introspect', input),
  },
};

contextBridge.exposeInMainWorld('api', api);
