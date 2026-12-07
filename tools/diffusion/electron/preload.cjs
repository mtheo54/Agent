/* Pont entre l'interface et le processus principal : seules ces fonctions sont exposées à la page. */
const { contextBridge, ipcRenderer, webUtils } = require('electron');

contextBridge.exposeInMainWorld('odNative', {
  claude: req => ipcRenderer.invoke('claude', req),
  readFile: p => ipcRenderer.invoke('readFile', p),
  saveFile: o => ipcRenderer.invoke('saveFile', o),
  saveExport: o => ipcRenderer.invoke('saveExport', o),
  saveProject: o => ipcRenderer.invoke('saveProject', o),
  openProject: () => ipcRenderer.invoke('openProject'),
  pickFolder: () => ipcRenderer.invoke('pickFolder'),
  getSettings: () => ipcRenderer.invoke('getSettings'),
  setSettings: s => ipcRenderer.invoke('setSettings', s),
  ytConnect: acc => ipcRenderer.invoke('ytConnect', acc),
  ytDisconnect: acc => ipcRenderer.invoke('ytDisconnect', acc),
  ytUpload: o => ipcRenderer.invoke('ytUpload', o),
  ytComments: acc => ipcRenderer.invoke('ytComments', acc),
  ytStats: acc => ipcRenderer.invoke('ytStats', acc),
  ytUpdate: o => ipcRenderer.invoke('ytUpdate', o),
  listCaptures: () => ipcRenderer.invoke('listCaptures'),
  ytReply: o => ipcRenderer.invoke('ytReply', o),
  notify: n => ipcRenderer.invoke('notify', n),
  pathOf: f => { try { return webUtils.getPathForFile(f) || null; } catch { return null; } },
  onMenu: cb => ipcRenderer.on('menu', (_e, a) => cb(a)),
  onCapture: cb => ipcRenderer.on('capture', (_e, c) => cb(c))
});
