// Run with Electron on macOS after building the helper. Opens the real overlay
// over a synthetic window and inspects it from another process. No input is sent.
import { app, BrowserWindow, screen } from "electron";
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { once } from "node:events";
import { resolve } from "node:path";
import { OverlayPanels } from "../.tmp/macos-helper/overlay.js";

// Closing the control panels must not quit Electron.
app.on("window-all-closed", () => {});

const tool = resolve(".tmp/macos-helper/check");
const check = (...args) =>
  JSON.parse(execFileSync(tool, args.map(String), { encoding: "utf8" }));
const wait = (ms) => new Promise((done) => setTimeout(done, ms));

app.setActivationPolicy("accessory");
const fixture = spawn(tool, ["fixture"], {
  stdio: ["pipe", "pipe", "inherit"],
});
const line = once(fixture.stdout, "data");
const limit = setTimeout(() => {
  console.error("Overlay check timed out");
  fixture.kill("SIGKILL");
  app.exit(1);
}, 20_000);

// Electron is not ready until this module finishes, so never await at top level.
app
  .whenReady()
  .then(inspect)
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => {
    clearTimeout(limit);
    fixture.kill("SIGKILL");
    app.exit(process.exitCode ?? 0);
  });

async function inspect() {
  const target = JSON.parse(String((await line)[0]));
  const panels = new OverlayPanels((options) => new BrowserWindow(options));
  // The control differs only in accepting the mouse, which proves the hit test
  // would notice an overlay that blocks clicks.
  const controls = new OverlayPanels((options) => {
    const win = new BrowserWindow(options);
    win.setIgnoreMouseEvents = () => {};
    return win;
  });
  const { id, bounds } = screen.getPrimaryDisplay();
  const point = [target.bounds[0] + 200, target.bounds[1] + 100];
  let seen;
  for (const set of [panels, controls]) {
    set.sync(screen.getAllDisplays());
    const win = set.get(id);
    // Opaque ink makes click-through depend on the window, not on transparency.
    await win.loadURL(
      "data:text/html,<body style='margin:0;background:magenta'>",
    );
    const before = check("describe", target.window).frontmost;
    // Later openings must land as exactly as the first.
    for (let opening = 1; opening <= 3; opening++) {
      assert.equal(set.show(id), true);
      await wait(300);
      const number = set.windowIds()[0];
      seen = check("describe", number);
      assert.deepEqual(
        seen.bounds,
        Object.values(bounds),
        `opening ${opening}`,
      );
      assert.equal(seen.layer, 3, "floating level");
      assert.equal(seen.frontmost, before, "frontmost app is unchanged");
      assert.equal(win.isFocused(), false);
      assert.equal(win.getOpacity(), 1);
      const { hits } = check("hits", ...point);
      assert(hits.includes(target.window), "the fixture receives the hit test");
      assert.equal(hits.includes(number), set === controls, "click-through");
      set.clear();
      assert.equal(win.isVisible(), false);
    }
    if (set === controls) set.close();
  }
  panels.show(id);

  const started = performance.now();
  panels.clear();
  const cleared = performance.now() - started;
  assert.equal(panels.get(id).isVisible(), false);
  panels.close();
  console.log(
    JSON.stringify({
      electron: process.versions.electron,
      displays: screen
        .getAllDisplays()
        .map(({ bounds, scaleFactor }) => ({ bounds, scaleFactor })),
      overlay: seen.bounds,
      layer: seen.layer,
      clickThrough: true,
      focusUnchanged: true,
      clearMs: Number(cleared.toFixed(2)),
    }),
  );
}
