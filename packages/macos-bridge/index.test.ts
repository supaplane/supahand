import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import type { BrowserWindowConstructorOptions } from "electron";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { GuideSession } from "../session";
import {
  HARD_KILL_MS,
  MacObserver,
  normalisedToDesktop,
  OverlayPanels,
  overlayOptions,
  pixelToDesktop,
  placeOnOverlay,
  spawnHelper,
  windowNumber,
  type PermissionHelp,
  type Rect,
  type Reply,
  type Request,
} from "./index";

// A Retina laptop with a 1x display to its left and a 1.5x display above.
const displays = [
  { id: 1, scale: 2, bounds: { x: 0, y: 0, width: 1512, height: 982 } },
  { id: 2, scale: 1, bounds: { x: -1920, y: -98, width: 1920, height: 1080 } },
  {
    id: 3,
    scale: 1.5,
    bounds: { x: 200, y: -1440, width: 2560, height: 1440 },
  },
];
const surfaces = displays.map(({ id, bounds }) => ({ displayId: id, bounds }));

describe("coordinates", () => {
  for (const { id, scale, bounds } of displays)
    test(`round trips capture pixels on display ${id} at ${scale}x`, () => {
      const crop = {
        x: bounds.x + 100,
        y: bounds.y + 60,
        width: 800,
        height: 600,
      };
      const frame = {
        crop,
        pixelWidth: crop.width * scale,
        pixelHeight: crop.height * scale,
      };
      // A control 40, 30 points into the crop, as a detector reports it.
      const pixel = { x: 40 * scale, y: 30 * scale };
      const point = pixelToDesktop(frame, pixel)!;
      expect(point.x).toBeCloseTo(crop.x + 40, 6);
      expect(point.y).toBeCloseTo(crop.y + 30, 6);
      expect(
        placeOnOverlay({ ...point, width: 80, height: 20 }, surfaces),
      ).toEqual({
        displayId: id,
        rect: { x: 140, y: 90, width: 80, height: 20 },
      });
    });

  test("maps normalised corners and refuses points outside the image", () => {
    const frame = { crop: { x: -500, y: -300, width: 200, height: 100 } };
    expect(normalisedToDesktop(frame, { x: 0, y: 0 })).toEqual({
      x: -500,
      y: -300,
    });
    expect(normalisedToDesktop(frame, { x: 1, y: 1 })).toEqual({
      x: -300,
      y: -200,
    });
    for (const x of [-0.01, 1.01, Number.NaN])
      expect(normalisedToDesktop(frame, { x, y: 0.5 })).toBeNull();
  });

  test("uses the display holding most of a rectangle and never guesses", () => {
    expect(
      placeOnOverlay({ x: -100, y: 10, width: 120, height: 40 }, surfaces),
    ).toEqual({
      displayId: 2,
      rect: { x: 1820, y: 108, width: 100, height: 40 },
    });
    expect(
      placeOnOverlay({ x: 9000, y: 9000, width: 10, height: 10 }, surfaces),
    ).toBeNull();
  });

  test("follows the bounds the system gave an overlay", () => {
    // For example, a panel pushed 33 points down by the menu bar.
    const moved = [
      { displayId: 1, bounds: { x: 0, y: 33, width: 1512, height: 949 } },
    ];
    expect(
      placeOnOverlay({ x: 10, y: 100, width: 20, height: 20 }, moved)?.rect.y,
    ).toBe(67);
  });
});

class FakeWindow {
  calls: string[] = [];
  visible = false;
  destroyed = false;
  opacity: number;
  bounds: Rect;
  constructor(
    readonly id: number,
    readonly options: BrowserWindowConstructorOptions,
  ) {
    const { x, y, width, height } = options;
    this.opacity = options.opacity ?? 1;
    this.bounds = { x: x!, y: y!, width: width!, height: height! };
  }
  destroy() {
    this.destroyed = true;
  }
  getBounds() {
    return this.bounds;
  }
  getMediaSourceId() {
    return `window:${this.id}:0`;
  }
  hide() {
    this.visible = false;
  }
  isDestroyed() {
    return this.destroyed;
  }
  setAlwaysOnTop(...args: unknown[]) {
    this.calls.push(`top:${args}`);
  }
  setBounds(bounds: Partial<Rect>) {
    this.bounds = { ...this.bounds, ...bounds };
  }
  setIgnoreMouseEvents(...args: unknown[]) {
    this.calls.push(`ignore:${args}`);
  }
  setOpacity(opacity: number) {
    this.opacity = opacity;
  }
  setVisibleOnAllWorkspaces() {}
  showInactive() {
    // Opening while opaque plays the system animation and misplaces ink.
    expect(this.opacity).toBe(0);
    this.visible = true;
  }
}

describe("overlay panels", () => {
  const open = () => {
    const made: FakeWindow[] = [];
    const panels = new OverlayPanels((options) => {
      const win = new FakeWindow(100 + made.length, options);
      made.push(win);
      return win;
    });
    return { made, panels };
  };

  test("opens one hidden, click-through, floating panel per display", () => {
    const { made, panels } = open();
    panels.sync(displays);
    expect(panels.surfaces()).toEqual(surfaces);
    expect(panels.windowIds()).toEqual([100, 101, 102]);
    for (const win of made) {
      expect(win.options).toMatchObject({
        type: "panel",
        focusable: false,
        transparent: true,
        show: false,
        enableLargerThanScreen: true,
      });
      // Exactly `true`: the forward option would still deliver movement.
      expect(win.calls).toEqual(["ignore:true", "top:true,floating"]);
      expect(win.visible).toBe(false);
    }
  });

  test("clears synchronously and follows display changes", () => {
    const { made, panels } = open();
    panels.sync(displays);
    for (const { id } of displays) expect(panels.show(id)).toBe(true);
    panels.clear();
    expect(made.every((win) => !win.visible && win.opacity === 0)).toBe(true);

    panels.show(1);
    panels.show(2);
    const moved = { x: 1512, y: 0, width: 1920, height: 1080 };
    panels.sync([displays[0]!, { id: 2, bounds: moved }]);
    expect(made.map((win) => win.visible)).toEqual([true, false, false]);
    expect(made[2]!.destroyed).toBe(true);
    expect(panels.show(3)).toBe(false);
    expect(panels.surfaces()[1]).toEqual({ displayId: 2, bounds: moved });
    expect(panels.windowIds()).toEqual([100, 101]);
    panels.close();
    expect(panels.windowIds()).toEqual([]);
  });

  test("refuses a source identifier without a window number", () => {
    expect(windowNumber("window:42:0")).toBe(42);
    for (const source of ["", "screen:1:0", "window:0:0", "window:x:0"])
      expect(() => windowNumber(source)).toThrow();
  });

  test("keeps the renderer sandboxed", () => {
    expect(overlayOptions(displays[1]!.bounds)).toMatchObject({
      ...displays[1]!.bounds,
      webPreferences: {
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
      },
    });
  });
});

const bounds = { x: -1800, y: -50, width: 400, height: 300 };
const controls = {
  windowId: 7,
  pid: 70,
  bounds,
  controls: [
    { role: "AXButton", label: "Synthetic save", enabled: true, bounds },
  ],
  truncated: false,
};
const image = {
  windowId: 7,
  displayId: 2,
  crop: bounds,
  scale: 1,
  rotation: 0,
  pixelWidth: 400,
  pixelHeight: 300,
  timestamp: 1,
  png: Buffer.from("synthetic").toString("base64"),
};
const grants = (accessibility: boolean, screenRecording: boolean): Reply => ({
  ok: true,
  result: { accessibility, screenRecording },
});

function setup(
  answer: (request: Request, signal: AbortSignal) => Reply | Promise<Reply>,
) {
  const session = new GuideSession();
  const requests: Request[] = [];
  const lost: PermissionHelp[] = [];
  const state = { ink: true, now: 0, own: [100, 101] };
  const observer = new MacObserver({
    session,
    run: async (request, signal) => {
      requests.push(request);
      return answer(request, signal);
    },
    ownWindowIds: () => state.own,
    clearInk: () => (state.ink = false),
    onPermissionLost: (help) => lost.push(help),
    now: () => state.now,
  });
  return { lost, observer, requests, session, state };
}

describe("exclusion", () => {
  test("sends current overlay IDs and refuses them as targets", async () => {
    const { observer, requests, state } = setup(({ op }) => ({
      ok: true,
      result: op === "capture" ? image : controls,
    }));
    expect((await observer.capture(7)).ok).toBe(true);
    state.own = [100, 101, 102]; // A display was connected.
    expect((await observer.controls(7)).ok).toBe(true);
    expect(requests).toEqual([
      { op: "capture", windowId: 7, exclude: [100, 101] },
      { op: "controls", windowId: 7, exclude: [100, 101, 102] },
    ]);
    expect(await observer.capture(102)).toEqual({
      ok: false,
      error: "own-window",
    });
    expect(await observer.controls(102)).toEqual({
      ok: false,
      error: "own-window",
    });
    expect(requests).toHaveLength(2);
  });

  test("drops Supahand's windows from the target list", async () => {
    const entry = { pid: 70, app: "Synthetic", bounds, layer: 0 };
    const { observer } = setup(() => ({
      ok: true,
      result: [
        { ...entry, id: 100 },
        { ...entry, id: 7 },
      ],
    }));
    expect(await observer.windows()).toEqual({
      ok: true,
      value: [{ ...entry, id: 7 }],
    });
  });
});

describe("access", () => {
  test("does nothing on launch and prompts for one chosen grant", async () => {
    const { observer, requests, session, state } = setup(() =>
      grants(false, false),
    );
    expect(requests).toEqual([]);
    await observer.probe();
    expect(observer.access).toEqual({
      accessibility: "denied",
      "screen-recording": "denied",
    });
    // Access that was never held cannot be lost.
    expect([session.epoch, state.ink]).toEqual([0, true]);
    await observer.requestAccess("accessibility");
    expect(requests).toEqual([
      { op: "permissions" },
      { op: "request", grant: "accessibility" },
    ]);
  });

  for (const grant of ["accessibility", "screen-recording"] as const)
    test(`clears ink and explains a revoked ${grant} grant`, async () => {
      let reply = grants(true, true);
      const { lost, observer, session, state } = setup(() => reply);
      await observer.probe();
      reply = grants(grant !== "accessibility", grant !== "screen-recording");
      await observer.probe();
      expect(state.ink).toBe(false);
      expect(session.epoch).toBe(1);
      expect(lost.map((help) => help.grant)).toEqual([grant]);
      expect(lost[0]!.message).toContain("Privacy & Security");
      expect(lost[0]!.settingsURL).toStartWith("x-apple.systempreferences:");
      // The other grant is untouched and the loss is reported once.
      const other =
        grant === "accessibility" ? "screen-recording" : "accessibility";
      expect(observer.access[other]).toBe("granted");
      await observer.probe();
      expect(lost).toHaveLength(1);
    });

  test("finds revocation during an observation", async () => {
    let reply: Reply = { ok: true, result: controls };
    const { lost, observer, session, state } = setup(() => reply);
    await observer.controls(7);
    reply = { ok: false, error: "accessibility-denied" };
    const result = await observer.controls(7);
    expect(result).toMatchObject({
      ok: false,
      help: { grant: "accessibility" },
    });
    expect([state.ink, session.epoch, lost.length]).toEqual([false, 1, 1]);
  });

  test("watches for revocation until stopped", async () => {
    let calls = 0;
    const { observer, state } = setup(() => grants(++calls < 2, true));
    const stop = observer.watch(1);
    while (state.ink) await Bun.sleep(1);
    stop();
    await Bun.sleep(5);
    const settled = calls;
    await Bun.sleep(10);
    expect(calls).toBe(settled);
  });
});

describe("cancellation and hangs", () => {
  test("rejects a reply that arrives after the epoch advances", async () => {
    let release = (_: Reply) => {};
    let aborted = false;
    const { observer, session, state } = setup((_, signal) => {
      signal.addEventListener("abort", () => (aborted = true));
      return new Promise((resolve) => (release = resolve));
    });
    const pending = observer.controls(7);
    observer.cancel();
    expect([session.epoch, state.ink, aborted]).toEqual([1, false, true]);
    release({ ok: true, result: controls });
    expect(await pending).toEqual({ ok: false, error: "superseded" });
  });

  test("keeps ink and stays available when only the target hangs", async () => {
    let reply: Reply = { ok: false, error: "target-unresponsive" };
    const { observer, session, state } = setup(() => reply);
    expect(await observer.controls(7)).toEqual(reply);
    expect([session.epoch, state.ink]).toEqual([0, true]);
    reply = { ok: true, result: { ...controls, windowId: 8 } };
    expect((await observer.controls(8)).ok).toBe(true);
  });

  test("clears state and backs off after killing a helper", async () => {
    let reply: Reply = grants(true, true);
    const { observer, requests, session, state } = setup(() => reply);
    await observer.probe();
    reply = { ok: false, error: "helper-timeout" };
    const expected = [1_000, 2_000, 4_000, 8_000, 16_000, 30_000, 30_000];
    for (const delay of expected) {
      expect(await observer.controls(7)).toEqual(reply);
      const sent = requests.length;
      state.now += delay - 1;
      expect(await observer.controls(7)).toEqual({
        ok: false,
        error: "helper-restarting",
      });
      expect(requests).toHaveLength(sent);
      state.now += 1;
    }
    expect([state.ink, session.epoch]).toEqual([false, expected.length]);
    expect(observer.access.accessibility).toBe("unknown");
    reply = { ok: true, result: controls };
    expect((await observer.controls(7)).ok).toBe(true);
  });

  test("rejects malformed helper replies", async () => {
    for (const result of [
      null,
      { ...controls, windowId: 8 },
      { ...controls, controls: [{ role: "AXButton" }] },
      { ...controls, bounds: { ...bounds, width: 0 } },
    ])
      expect(
        await setup(() => ({ ok: true, result })).observer.controls(7),
      ).toEqual({ ok: false, error: "invalid-reply" });
    for (const change of [
      { pixelWidth: 200 },
      { rotation: 90 },
      { scale: 0 },
      { windowId: 8 },
    ])
      expect(
        await setup(() => ({
          ok: true,
          result: { ...image, ...change },
        })).observer.capture(7),
      ).toEqual({ ok: false, error: "invalid-reply" });
  });

  test("records the epoch, revision and transform for a capture", async () => {
    const { observer, session } = setup(() => ({ ok: true, result: image }));
    session.cancel();
    await observer.capture(7);
    const result = await observer.capture(7, bounds);
    if (!result.ok) throw new Error(result.error);
    expect(result.value.frame).toMatchObject({
      epoch: 1,
      revision: 2,
      crop: bounds,
      scale: 1,
    });
    expect(Buffer.from(result.value.png).toString()).toBe("synthetic");
  });
});

// Real child processes stand in for the helper, so this needs a POSIX shell.
describe.skipIf(process.platform === "win32")("helper process", () => {
  const run = (
    path: string,
    deadline?: number,
    signal = new AbortController().signal,
  ) => spawnHelper(path, deadline)({ op: "permissions" }, signal);

  const directory = mkdtempSync(join(tmpdir(), "supahand-"));
  const wedged = join(directory, "wedged");
  beforeAll(() =>
    writeFileSync(wedged, "#!/bin/sh\nexec sleep 30\n", { mode: 0o755 }),
  );
  afterAll(() => rmSync(directory, { recursive: true }));

  test("kills a wedged helper at its deadline", async () => {
    const started = performance.now();
    expect(await run(wedged, 50)).toEqual({
      ok: false,
      error: "helper-timeout",
    });
    expect(performance.now() - started).toBeLessThan(HARD_KILL_MS);
  });

  test("stops at once when cancelled", async () => {
    const controller = new AbortController();
    const pending = run(wedged, 5_000, controller.signal);
    controller.abort();
    expect(await pending).toEqual({ ok: false, error: "cancelled" });
  });

  test("reports a missing helper and a foreign reply", async () => {
    expect(await run("/nonexistent/helper")).toEqual({
      ok: false,
      error: "helper-unavailable",
    });
    // cat echoes the request, which is JSON without a reply shape.
    expect(await run("/bin/cat")).toEqual({
      ok: false,
      error: "invalid-reply",
    });
  });
});
