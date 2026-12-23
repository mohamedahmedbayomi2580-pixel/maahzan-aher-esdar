const { contextBridge, ipcRenderer } = require('electron');

const bridge = {
  createConnection: (o) => ipcRenderer.invoke('sql:cc', o),
  open: (o) => ipcRenderer.invoke('sql:open', o),
  execute: (o) => ipcRenderer.invoke('sql:exec', o),
  query: (o) => ipcRenderer.invoke('sql:query', o),
  executeSet: (o) => ipcRenderer.invoke('sql:set', o),
  confirm: (m) => ipcRenderer.sendSync('dlg:confirm', m),
  folder: () => ipcRenderer.sendSync('bk:folder'),
  pick: () => ipcRenderer.invoke('bk:pick'),
  write: (n, d) => ipcRenderer.invoke('bk:write', n, d),
  appCurrent: () => ipcRenderer.invoke('app:current'),
  appPick: () => ipcRenderer.invoke('app:pick'),
  appRevert: () => ipcRenderer.invoke('app:revert'),
  appReload: () => ipcRenderer.invoke('app:reload'),
  desktop: true
};

try { contextBridge.exposeInMainWorld('desktopSQL', bridge); } catch (e) {}
try { contextBridge.exposeInMainWorld('desktop', bridge); } catch (e) {}
