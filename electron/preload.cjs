const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('desktop', {
  save: (name, data) => ipcRenderer.invoke('save', name, data),
  openSaved: () => ipcRenderer.invoke('open-saved')
});
