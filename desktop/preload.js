// 画面(Web アプリ)とアプリ本体(main.js)をつなぐ窓口。画面には、ここで公開したものだけが見える。
const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("vawkDesktop", {
  openFileDialog: () => ipcRenderer.invoke("vawk:open-dialog"),
  saveFileDialog: (suggestedName) => ipcRenderer.invoke("vawk:save-dialog", String(suggestedName || "")),
  pickFolder: () => ipcRenderer.invoke("vawk:pick-folder"),
  savedFolder: () => ipcRenderer.invoke("vawk:saved-folder"),
  pathInFolder: (dir, name) => ipcRenderer.invoke("vawk:path-in-folder", String(dir), String(name)),
  readFile: async (p) => new Uint8Array(await ipcRenderer.invoke("vawk:read", String(p))),
  writeFile: (p, bytes) => ipcRenderer.invoke("vawk:write", String(p), bytes),
  onOpenFile: (cb) => ipcRenderer.on("vawk:open-file", (_e, p) => cb(p)),
  ready: () => ipcRenderer.send("vawk:ready"),
  appVersion: () => ipcRenderer.invoke("vawk:app-version"),
  checkUpdate: () => ipcRenderer.invoke("vawk:check-update"),
  downloadUpdate: () => ipcRenderer.invoke("vawk:download-update"),
  quitAndInstall: () => ipcRenderer.invoke("vawk:quit-and-install"),
  onUpdateProgress: (cb) => { ipcRenderer.removeAllListeners("vawk:update-progress"); ipcRenderer.on("vawk:update-progress", (_e, pct) => cb(pct)); },
});
