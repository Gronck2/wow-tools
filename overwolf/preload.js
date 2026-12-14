const { contextBridge, ipcRenderer } = require('electron');

// A fixed list of commands; the renderer passes no arguments.
contextBridge.exposeInMainWorld('wt', {
  status: () => ipcRenderer.invoke('status'),
  list: () => ipcRenderer.invoke('list'),
  backup: () => ipcRenderer.invoke('backup'),
  updateAddons: () => ipcRenderer.invoke('update-addons'),
  locale: () => ipcRenderer.invoke('locale'),
  watchState: () => ipcRenderer.invoke('watch-state'),
  restartWatch: () => ipcRenderer.invoke('restart-watch'),
  onWatch: (cb) => ipcRenderer.on('watch', (_e, state) => cb(state)),
});
