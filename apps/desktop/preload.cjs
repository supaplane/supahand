const { ipcRenderer } = require("electron");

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
