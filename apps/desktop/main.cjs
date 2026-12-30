const { app, BrowserWindow, session } = require("electron");
const path = require("node:path");
app.whenReady().then(() => {
  session.defaultSession.setPermissionRequestHandler(
    (_wc, _permission, reply) => reply(false),
  );
  session.defaultSession.setPermissionCheckHandler(() => false);
  session.defaultSession.webRequest.onBeforeRequest(({ url }, reply) =>
    reply({ cancel: !url.startsWith("file:") }),
  );
  const win = new BrowserWindow({
    width: 940,
    height: 720,
    minWidth: 660,
    minHeight: 610,
    backgroundColor: "#121212",
    autoHideMenuBar: true,
    webPreferences: {
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  win.webContents.on("will-navigate", (event) => event.preventDefault());
  win.loadFile(path.join(__dirname, "index.html"));
});
app.on("window-all-closed", () => app.quit());
