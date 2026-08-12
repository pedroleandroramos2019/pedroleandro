/* Ponte segura renderer ⇄ main (contextIsolation ligado, nodeIntegration desligado).
   O renderer só enxerga estas três funções — nada de fs/require do lado da interface. */
"use strict";
const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("carteiraNative", {
  loadState: () => ipcRenderer.invoke("state:load"),
  saveState: raw => ipcRenderer.invoke("state:save", raw),
  clearState: () => ipcRenderer.invoke("state:clear"),
  backupNow: () => ipcRenderer.invoke("state:backup-now"),
  // auto-update: o main avisa quando uma versão nova já foi baixada e está pronta pra instalar
  onUpdatePronto: cb => ipcRenderer.on("update:pronto", (e, versao) => cb(versao)),
  instalarAtualizacao: () => ipcRenderer.send("update:instalar"),
});
