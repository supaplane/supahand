const { app, BrowserWindow, screen, session } = require("electron");
const path = require("node:path");
const { pathToFileURL } = require("node:url");

const entry = path.join(__dirname, "index.html");
const guideURL = pathToFileURL(entry).href;

app.whenReady().then(() => {
  session.defaultSession.setPermissionRequestHandler(
    (_wc, _permission, reply) => reply(false),
  );
  session.defaultSession.setPermissionCheckHandler(() => false);
  session.defaultSession.webRequest.onBeforeRequest(({ url }, reply) =>
    reply({ cancel: !url.startsWith("file:") }),
  );

  const area = screen.getPrimaryDisplay().workArea;
  const win = new BrowserWindow({
    width: 360,
    height: 54,
    x: Math.round(area.x + (area.width - 360) / 2),
    y: area.y + 16,
    frame: false,
    transparent: true,
    resizable: false,
    fullscreenable: false,
    alwaysOnTop: true,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  win.webContents.on("will-navigate", (event) => event.preventDefault());

  // Resize the native hit area too. Keep the bar centred where the user put it.
  win.webContents.ipc.on("guide:fit", (event, width, height) => {
    if (
      event.senderFrame !== win.webContents.mainFrame ||
      event.senderFrame.url !== guideURL ||
      !Number.isInteger(width) ||
      !Number.isInteger(height) ||
      width < 54 ||
      width > 400 ||
      height < 44 ||
      height > 400
    )
      return;
    const old = win.getBounds();
    if (old.width === width && old.height === height) return;
    const work = screen.getDisplayMatching(old).workArea;
    const centre = Math.round(old.x + (old.width - width) / 2);
    const x = Math.max(work.x, Math.min(centre, work.x + work.width - width));
    const y = Math.max(work.y, Math.min(old.y, work.y + work.height - height));
    win.setBounds({ x, y, width, height });
  });
  win.once("ready-to-show", () => win.show());
  win.loadFile(entry);
});
app.on("window-all-closed", () => app.quit());
