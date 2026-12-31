const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('desktop', {
  save: (name, data) => ipcRenderer.invoke('save', name, data),
  openSaved: () => ipcRenderer.invoke('open-saved'),
  info: () => ipcRenderer.invoke('app-info'),
  onUpdate: cb => ipcRenderer.on('update', (_e, status) => cb(status)),
  checkUpdate: () => ipcRenderer.invoke('check-update'),
  installUpdate: () => ipcRenderer.invoke('install-update')
});
