const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('desktop', {
  save: (name, data) => ipcRenderer.invoke('save', name, data),
  openSaved: () => ipcRenderer.invoke('open-saved'),
  onUpdate: cb => ipcRenderer.on('update-ready', (_e, version) => cb(version)),
  installUpdate: () => ipcRenderer.invoke('install-update')
});
