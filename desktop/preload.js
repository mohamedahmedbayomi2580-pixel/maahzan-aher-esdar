const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('desktopSQL', {
  createConnection: (o) => ipcRenderer.invoke('sql:cc', o),
  open: (o) => ipcRenderer.invoke('sql:open', o),
  execute: (o) => ipcRenderer.invoke('sql:exec', o),
  query: (o) => ipcRenderer.invoke('sql:query', o),
  executeSet: (o) => ipcRenderer.invoke('sql:set', o)
});
