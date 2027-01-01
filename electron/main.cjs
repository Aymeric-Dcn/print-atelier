// Desktop shell: one window, a save dialog, "open in Bambu Studio", and updates.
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
  win.webContents.on('will-navigate', e => { if (e.url !== win.webContents.getURL()) e.preventDefault(); }); // reloading itself is allowed: the app does it after running out of memory
  win.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
}

ipcMain.handle('save', async (_e, name, data) => {
  const safe = path.basename(String(name)), ext = safe.toLowerCase().endsWith('.txt') ? 'txt' : '3mf';
  const r = await dialog.showSaveDialog(win, { defaultPath: path.join(app.getPath('documents'), safe), filters: [{ name: ext === '3mf' ? 'Bambu Studio' : 'Text', extensions: [ext] }] });
  if (r.canceled || !r.filePath) return false;
  const file = r.filePath.toLowerCase().endsWith('.' + ext) ? r.filePath : `${r.filePath}.${ext}`;
  await writeFile(file, Buffer.from(data));
  if (ext === '3mf') saved = file;
  return file;
});
// Opens only the file the user has just saved, with the app associated with .3mf.
ipcMain.handle('open-saved', async () => !!saved && (await shell.openPath(saved)) === '');

// Installed copies look for a newer GitHub release at start-up, every half hour, and when the
// window comes back to the front. It downloads in the background and installs on exit or on
// request. The portable .exe and development runs only show their version.
function watchUpdates() {
  const on = app.isPackaged && !process.env.PORTABLE_EXECUTABLE_DIR;
  ipcMain.handle('app-info', () => ({ version: app.getVersion(), updates: on }));
  if (!on) return;
  const { autoUpdater } = require('electron-updater');
  let last = 0, busy = false, ready = null;
  const tell = s => { if (win && !win.isDestroyed()) win.webContents.send('update', s); };
  autoUpdater.on('download-progress', p => tell({ state: 'loading', percent: Math.floor(p.percent) }));
  autoUpdater.on('update-downloaded', i => { ready = i.version; tell({ state: 'ready', version: ready }); });
  autoUpdater.on('error', e => console.error('Update check failed:', e.message)); // offline is fine
  // Returns 'none', 'ready' or 'error'. Resolves once any download is finished.
  async function check() {
    if (busy) return 'busy'; busy = true; last = Date.now();
    try { const r = await autoUpdater.checkForUpdates(); if (r && r.downloadPromise) await r.downloadPromise; return ready ? 'ready' : 'none'; } catch (e) { return 'error'; } finally { busy = false; }
  }
  ipcMain.handle('check-update', check);
  ipcMain.handle('install-update', () => { if (ready) autoUpdater.quitAndInstall(true, true); });
  win.webContents.once('did-finish-load', check);
  setInterval(check, 30 * 60e3);
  win.on('focus', () => { if (Date.now() - last > 5 * 60e3) check(); });
}

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
  app.whenReady().then(() => { createWindow(); watchUpdates(); });
  app.on('window-all-closed', () => app.quit());
}
