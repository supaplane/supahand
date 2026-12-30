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
