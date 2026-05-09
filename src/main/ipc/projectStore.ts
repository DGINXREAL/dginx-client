import { ipcMain } from 'electron';
import {
  createProject, renameProject, deleteProject, setProjectActiveEnvironment,
  createFolder, renameFolder, deleteFolder,
  createRequest, renameRequest, deleteRequest,
} from '@/main/projectStore';
import { readRequest, updateRequest } from '@/main/requestStore';
import { run as runRequest } from '@/main/requestRunner';
import {
  readEnvironment, updateEnvironment,
  createEnvironment, renameEnvironment, deleteEnvironment,
} from '@/main/environmentStore';
import { introspectSchema, type IntrospectInput } from '@/main/schemaIntrospect';
import type { NewRequestInput, Request } from '@/shared/types';
import type { Environment } from '@/shared/types';

export const registerProjectStoreHandlers = () => {
  ipcMain.handle('projects.create', (_e, workspacePath: string, name: string) =>
    createProject(workspacePath, name));
  ipcMain.handle('projects.rename', (_e, path: string, newName: string) =>
    renameProject(path, newName));
  ipcMain.handle('projects.delete', (_e, path: string) =>
    deleteProject(path));
  ipcMain.handle('projects.setActiveEnvironment', (_e, path: string, envName: string | null) =>
    setProjectActiveEnvironment(path, envName));

  ipcMain.handle('folders.create', (_e, parentPath: string, name: string) =>
    createFolder(parentPath, name));
  ipcMain.handle('folders.rename', (_e, path: string, newName: string) =>
    renameFolder(path, newName));
  ipcMain.handle('folders.delete', (_e, path: string) =>
    deleteFolder(path));

  ipcMain.handle('requests.create', (_e, parentPath: string, input: NewRequestInput) =>
    createRequest(parentPath, input));
  ipcMain.handle('requests.rename', (_e, path: string, newName: string) =>
    renameRequest(path, newName));
  ipcMain.handle('requests.delete', (_e, path: string) =>
    deleteRequest(path));

  ipcMain.handle('requests.read', (_e, path: string) => readRequest(path));
  ipcMain.handle('requests.update', (_e, path: string, request: Request) =>
    updateRequest(path, request));

  ipcMain.handle('requests.send', (_e, path: string, request: Request, projectPath: string | null, envName: string | null) =>
    runRequest(path, request, projectPath, envName));

  ipcMain.handle('environments.read', (_e, path: string) => readEnvironment(path));
  ipcMain.handle('environments.update', (_e, path: string, env: Environment) => updateEnvironment(path, env));
  ipcMain.handle('environments.create', (_e, projectPath: string, name: string) => createEnvironment(projectPath, name));
  ipcMain.handle('environments.rename', (_e, path: string, newName: string) => renameEnvironment(path, newName));
  ipcMain.handle('environments.delete', (_e, path: string) => deleteEnvironment(path));

  ipcMain.handle('schema.introspect', (_e, input: IntrospectInput) => introspectSchema(input));
};
