const {
  app,
  BrowserWindow,
  nativeTheme,
  screen,
  session,
} = require("electron");
const path = require("node:path");
const { pathToFileURL } = require("node:url");

const entry = path.join(__dirname, "index.html");
const guideURL = pathToFileURL(entry).href;

// Keep the native window handle in the main process. Other platforms and
// installations without the optional binding retain the opaque Fold surface.
function installGlass(win) {
  if (
    process.platform !== "darwin" ||
    parseInt(process.getSystemVersion()) < 26
  )
    return;
  let installed = false;
  const update = () => {
    if (win.webContents.getURL() !== guideURL) return;
    const solid =
      nativeTheme.prefersReducedTransparency ||
      nativeTheme.shouldUseHighContrastColors;
    if (!solid && !installed) {
      try {
        const glass = require("electron-liquid-glass");
        installed =
          glass.addView(win.getNativeWindowHandle(), { cornerRadius: 22 }) >= 0;
      } catch {
        // The native binding is optional, including on Macs without a matching binary.
      }
    }
    win.webContents.send("guide:glass", installed && !solid);
  };
  win.webContents.on("did-finish-load", update);
  nativeTheme.on("updated", update);
  win.once("closed", () => nativeTheme.off("updated", update));
}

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
    width: 320,
    height: 48,
    x: Math.round(area.x + (area.width - 320) / 2),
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

  // Resize the native hit area too. Keep the logo under the pointer while folding.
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
    const x = Math.max(work.x, Math.min(old.x, work.x + work.width - width));
    const y = Math.max(work.y, Math.min(old.y, work.y + work.height - height));
    win.setBounds({ x, y, width, height });
  });
  installGlass(win);
  win.once("ready-to-show", () => win.show());
  win.loadFile(entry);
});
app.on("window-all-closed", () => app.quit());
