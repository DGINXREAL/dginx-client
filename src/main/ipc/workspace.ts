import { app, dialog, ipcMain, BrowserWindow } from 'electron';
import { basename } from 'node:path';
import { SettingsStore } from '@/main/settings';
import {
  scanWorkspace,
  isEmptyWorkspaceCandidate,
  initializeWorkspace,
} from '@/main/workspace';
import { startWatcher, stopWatcher } from '@/main/workspaceWatcher';
import type { OpenWorkspaceResult } from '@/shared/types';

const settings = () => new SettingsStore(app.getPath('userData'));

const broadcastChange = () => {
  for (const win of BrowserWindow.getAllWindows()) {
    win.webContents.send('workspace.changed');
  }
};

const openByPath = async (path: string): Promise<OpenWorkspaceResult> => {
  try {
    const ws = await scanWorkspace(path);
    await settings().update({ workspacePath: path });
    await startWatcher(path, () => broadcastChange());
    return { ok: true, workspace: ws };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if (/workspace\.json/.test(message)) return { ok: false, kind: 'invalid', message };
    if (/ENOENT/.test(message)) return { ok: false, kind: 'not-found', message };
    if (/EACCES|EPERM/.test(message)) return { ok: false, kind: 'permission', message };
    return { ok: false, kind: 'invalid', message };
  }
};

const pickAndOpen = async (): Promise<OpenWorkspaceResult> => {
  const result = await dialog.showOpenDialog({
    title: 'Open or create workspace',
    properties: ['openDirectory', 'createDirectory'],
  });
  if (result.canceled || result.filePaths.length === 0) {
    return { ok: false, kind: 'cancelled', message: 'User cancelled' };
  }
  const path = result.filePaths[0];

  if (await isEmptyWorkspaceCandidate(path)) {
    await initializeWorkspace(path, basename(path));
  }
  return openByPath(path);
};

export const registerWorkspaceHandlers = () => {
  ipcMain.handle('workspace.getSavedPath', async (): Promise<string | null> => {
    const s = await settings().read();
    return s.workspacePath ?? null;
  });

  ipcMain.handle('workspace.pickAndOpen', async (): Promise<OpenWorkspaceResult> => {
    return pickAndOpen();
  });

  ipcMain.handle('workspace.openByPath', async (_evt, path: string): Promise<OpenWorkspaceResult> => {
    return openByPath(path);
  });

  ipcMain.handle('workspace.forget', async (): Promise<void> => {
    await stopWatcher();
    const s = settings();
    const cur = await s.read();
    delete cur.workspacePath;
    await s.write(cur);
  });
};
