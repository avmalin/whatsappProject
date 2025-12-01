const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
  openWhatsApp: () => ipcRenderer.invoke('open-whatsapp'),
  getGroups: () => ipcRenderer.invoke('get-groups'),
  downloadMedia: (opts) => ipcRenderer.invoke('download-media', opts),
  onProgress: (cb) => ipcRenderer.on('download-progress', (e, data) => cb(data))
});
