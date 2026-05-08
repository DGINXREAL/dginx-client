import { ipcMain } from 'electron';
import { registerWorkspaceHandlers } from './workspace';

export const registerAll = () => {
  ipcMain.handle('ping', () => 'pong');
  registerWorkspaceHandlers();
};
