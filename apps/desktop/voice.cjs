const { app, session, utilityProcess } = require("electron");
const path = require("node:path");
const { voicePack } = require("../../workers/speech/pack.cjs");

function attachVoice(win, guideURL) {
  const wc = win.webContents;
  // Keep development builds out of Electron's shared profile. Honour isolated test profiles.
  const profile = app.commandLine.hasSwitch("user-data-dir")
    ? app.getPath("userData")
    : path.join(app.getPath("appData"), "Supahand");
  const pack = voicePack(path.join(profile, "voice", "parakeet-v3"));
  let state = { phase: "checking" };
  let download;
  let worker;
  let pending;
  let expiry;
  let grant = 0;
  const source = (event) =>
    event.senderFrame === wc.mainFrame && event.senderFrame.url === guideURL;
  const permitted = (contents, permission) =>
    permission === "media" &&
    contents === wc &&
    wc.getURL() === guideURL &&
    Date.now() < grant;
  session.defaultSession.setPermissionCheckHandler(
    (contents, permission, _origin, details) =>
      permitted(contents, permission) && details.mediaType === "audio",
  );
  session.defaultSession.setPermissionRequestHandler(
    (contents, permission, reply, details) =>
      reply(
        permitted(contents, permission) &&
          details.isMainFrame &&
          details.mediaTypes?.length === 1 &&
          details.mediaTypes[0] === "audio",
      ),
  );

  function update(next) {
    state = next;
    if (!wc.isDestroyed() && wc.getURL() === guideURL)
      wc.send("voice:state", next);
  }
  function release() {
    clearTimeout(expiry);
    const old = worker;
    worker = undefined;
    old?.kill();
    pending?.(null);
    pending = undefined;
  }
  function prepare() {
    if (!worker) {
      const child = utilityProcess.fork(
        path.join(__dirname, "../../workers/speech/recognise.cjs"),
        [pack.folder],
        { serviceName: "Supahand voice", stdio: "ignore" },
      );
      worker = child;
      expiry = setTimeout(release, 60000);
      child.on("exit", () => {
        if (worker !== child) return;
        clearTimeout(expiry);
        worker = undefined;
        pending?.(null);
        pending = undefined;
      });
      child.on("message", (text) => {
        if (worker !== child || !pending) return;
        clearTimeout(expiry);
        pending(typeof text === "string" ? text.slice(0, 256) : null);
        pending = undefined;
        expiry = setTimeout(release, 60000);
      });
    }
  }
  function decode(samples) {
    if (pending || !worker) return null;
    clearTimeout(expiry);
    return new Promise((resolve) => {
      pending = resolve;
      expiry = setTimeout(release, 15000);
      worker.postMessage(samples);
    });
  }

  wc.ipc.handle("voice:state", (event) => (source(event) ? state : null));
  wc.ipc.handle("voice:manage", async (event, action) => {
    if (!source(event)) return;
    if (action === "pause") return download?.abort();
    if (download || state.phase === "checking" || state.phase === "unavailable")
      return;
    if (action === "remove") {
      grant = 0;
      release();
      update({ phase: "checking" });
      try {
        await pack.remove();
        update({ phase: "missing" });
      } catch {
        update({ phase: "error", message: "Could not remove voice files." });
      }
    } else if (action === "install" && state.phase !== "ready") {
      download = new AbortController();
      update({ phase: "downloading", percent: 0 });
      try {
        await pack.install(
          AbortSignal.any([download.signal, AbortSignal.timeout(1800000)]),
          (percent) => {
            if (state.percent !== percent)
              update({ phase: "downloading", percent });
          },
        );
        update({ phase: "ready" });
      } catch (error) {
        if (download.signal.aborted) update({ phase: "paused" });
        else
          update({
            phase: "error",
            message:
              error.message === "disk"
                ? "Free up space and retry."
                : "Download or verification failed. Retry?",
          });
      } finally {
        download = undefined;
      }
    }
  });
  wc.ipc.handle("voice:arm", (event) => {
    if (!source(event) || state.phase !== "ready" || !win.isFocused())
      return false;
    // Overlap the first model load with capture, without loading it for typing.
    prepare();
    grant = Date.now() + 30000;
    return true;
  });
  wc.ipc.handle("voice:decode", (event, pcm) => {
    if (!source(event) || state.phase !== "ready" || Date.now() >= grant)
      return null;
    grant = 0;
    if (
      !(pcm instanceof Float32Array) ||
      pcm.length > 16000 * 16 ||
      !pcm.every(Number.isFinite)
    )
      return null;
    if (pcm.length < 3200 || !pcm.some((x) => Math.abs(x) > 0.012)) return "";
    return decode(pcm);
  });
  const cancel = () => {
    grant = 0;
    if (pending) release();
  };
  wc.ipc.on("voice:cancel", (event) => {
    if (source(event)) cancel();
  });
  wc.on("did-start-navigation", cancel);
  win.once("closed", () => {
    download?.abort();
    release();
  });
  try {
    const platform = process.platform === "win32" ? "win" : process.platform;
    require.resolve(
      `sherpa-onnx-${platform}-${process.arch}/sherpa-onnx.node`,
      {
        paths: [path.dirname(require.resolve("sherpa-onnx-node"))],
      },
    );
    pack.ready().then(
      (ready) => update({ phase: ready ? "ready" : "missing" }),
      () => update({ phase: "error", message: "Cannot read local model." }),
    );
  } catch {
    update({ phase: "unavailable" });
  }
}
module.exports = { attachVoice };
