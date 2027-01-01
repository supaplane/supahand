const { contextBridge, ipcRenderer } = require("electron");

// Observe the rendered bar in the isolated world. The page gets no Electron API.
window.addEventListener("DOMContentLoaded", () => {
  const root = document.querySelector("#root");
  const observer = new ResizeObserver(() => {
    ipcRenderer.send("guide:fit", root.offsetWidth, root.offsetHeight);
  });
  observer.observe(root);
});

ipcRenderer.on("guide:glass", (_event, active) => {
  document.documentElement.toggleAttribute("data-glass", active === true);
});

contextBridge.exposeInMainWorld("voice", {
  state: () => ipcRenderer.invoke("voice:state"),
  watch: (fn) => {
    const update = (_event, state) => fn(state);
    ipcRenderer.on("voice:state", update);
    return () => ipcRenderer.off("voice:state", update);
  },
  manage: (action) => ipcRenderer.invoke("voice:manage", action),
  arm: () => ipcRenderer.invoke("voice:arm"),
  decode: (pcm) => ipcRenderer.invoke("voice:decode", pcm),
  cancel: () => ipcRenderer.send("voice:cancel"),
});

contextBridge.exposeInMainWorld("guideAI", {
  state: () => ipcRenderer.invoke("ai:state"),
  watch: (fn) => {
    const update = (_event, state) => fn(state);
    ipcRenderer.on("ai:state", update);
    return () => ipcRenderer.off("ai:state", update);
  },
  onStream: (fn) => {
    const update = (_event, payload) => fn(payload);
    ipcRenderer.on("ai:stream", update);
    return () => ipcRenderer.off("ai:stream", update);
  },
  refresh: () => ipcRenderer.invoke("ai:refresh"),
  configure: (patch) => ipcRenderer.invoke("ai:configure", patch),
  saveSecret: (providerId, value) =>
    ipcRenderer.invoke("ai:save-secret", providerId, value),
  clearSecret: (providerId) => ipcRenderer.invoke("ai:clear-secret", providerId),
  ask: (request) => ipcRenderer.invoke("ai:ask", request),
  approve: (consentId, turnId) =>
    ipcRenderer.invoke("ai:approve", consentId, turnId),
  cancel: () => ipcRenderer.send("ai:cancel"),
});
