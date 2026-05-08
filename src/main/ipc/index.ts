import { ipcMain } from 'electron';
import { registerWorkspaceHandlers } from './workspace';
import { registerProjectStoreHandlers } from './projectStore';

export const registerAll = () => {
  ipcMain.handle('ping', () => 'pong');
  registerWorkspaceHandlers();
  registerProjectStoreHandlers();
};
