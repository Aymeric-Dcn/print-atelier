// Desktop shell: one window, a save dialog, and "open in Bambu Studio".
const { app, BrowserWindow, dialog, ipcMain, shell } = require('electron');
const { writeFile } = require('node:fs/promises');
const path = require('node:path');

let win = null, saved = null;

function createWindow() {
  win = new BrowserWindow({
    width: 1360, height: 860, minWidth: 420, minHeight: 560, autoHideMenuBar: true, backgroundColor: '#ffd21f',
    webPreferences: { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, sandbox: true, nodeIntegration: false }
  });
  win.removeMenu();
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', e => e.preventDefault());
  win.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
}

ipcMain.handle('save', async (_e, name, data) => {
  const safe = path.basename(String(name));
  const r = await dialog.showSaveDialog(win, { defaultPath: path.join(app.getPath('documents'), safe), filters: [{ name: 'Bambu Studio', extensions: ['3mf'] }] });
  if (r.canceled || !r.filePath) return false;
  const file = r.filePath.toLowerCase().endsWith('.3mf') ? r.filePath : r.filePath + '.3mf';
  await writeFile(file, Buffer.from(data));
  saved = file;
  return true;
});
// Opens only the file the user has just saved, with the app associated with .3mf.
ipcMain.handle('open-saved', async () => !!saved && (await shell.openPath(saved)) === '');

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
  app.whenReady().then(createWindow);
  app.on('window-all-closed', () => app.quit());
}
