import { app, BrowserWindow } from 'electron';
import path from 'node:path';
import started from 'electron-squirrel-startup';
import { registerAll } from './main/ipc';

if (started) {
  app.quit();
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
}

app.on('second-instance', () => {
  const [win] = BrowserWindow.getAllWindows();
  if (win) {
    if (win.isMinimized()) win.restore();
    win.focus();
  }
});

const createWindow = () => {
  const mainWindow = new BrowserWindow({
    width: 1200,
    height: 800,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  if (MAIN_WINDOW_VITE_DEV_SERVER_URL) {
    mainWindow.loadURL(MAIN_WINDOW_VITE_DEV_SERVER_URL);
  } else {
    mainWindow.loadFile(
      path.join(__dirname, `../renderer/${MAIN_WINDOW_VITE_NAME}/index.html`),
    );
  }

  if (!app.isPackaged) {
    mainWindow.webContents.openDevTools();
  }

  mainWindow.on('close', () => {
    console.log('[main] mainWindow close — forcing exit');
    for (const win of BrowserWindow.getAllWindows()) {
      try { win.destroy(); } catch { /* already gone */ }
    }
    // Hard-exit Node. app.exit(0) was getting stuck; this bypasses Electron's
    // graceful shutdown entirely and kills the process tree.
    process.exit(0);
  });
};

registerAll();

app.on('ready', createWindow);

app.on('window-all-closed', () => {
  app.exit(0);
});

// macOS keeps the app running when all windows close. In dev, Ctrl+C on the
// forge runner often fails to tear that down, leaving orphaned helper
// processes that hold the user-data dir lock and corrupt localStorage on the
// next run. Force a full exit on SIGINT/SIGTERM in dev.
if (!app.isPackaged) {
  const shutdown = () => {
    app.removeAllListeners('window-all-closed');
    for (const win of BrowserWindow.getAllWindows()) win.destroy();
    app.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
  process.on('SIGHUP', shutdown);
}
