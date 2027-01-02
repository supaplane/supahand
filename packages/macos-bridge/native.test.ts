import { beforeAll, describe, expect, test } from "bun:test";
import { spawn, spawnSync } from "node:child_process";
import { resolve } from "node:path";
import { GuideSession } from "../session";
import { MacObserver, pixelToDesktop, spawnHelper, type Rect } from "./index";

/**
 * Compiles the Swift helper and exercises it on macOS. The default run opens no
 * window and never prompts. `bun run verify:macos` adds checks that briefly show
 * synthetic windows. Cross-process checks also need existing grants.
 */
const root = resolve(import.meta.dir, "../..");
const out = resolve(root, ".tmp/macos-helper");
const mac =
  process.platform === "darwin" &&
  spawnSync("xcrun", ["--find", "swiftc"]).status === 0;
const windows = mac && process.env.SUPAHAND_NATIVE === "1";
const build = () =>
  spawnSync("sh", [resolve(root, "workers/macos-helper/build.sh")], {
    encoding: "utf8",
  });
const built = windows ? build() : null; // Grants decide which tests to skip.
const check = (...args: string[]) =>
  spawnSync(resolve(out, "check"), args, { encoding: "utf8", timeout: 20_000 });

const observer = (own: number[] = []) =>
  new MacObserver({
    run: spawnHelper(resolve(out, "helper")),
    session: new GuideSession(),
    ownWindowIds: () => own,
    clearInk: () => {},
  });

describe.skipIf(!mac)("native helper", () => {
  beforeAll(() => {
    const result = built ?? build();
    if (result.status !== 0) throw new Error(result.stderr);
  }, 180_000);

  test("passes its geometry, capture plan, control tree and timeout checks", () => {
    const result = check("logic");
    expect(result.stdout).not.toContain("FAIL");
    expect(result.status).toBe(0);
  });

  test("probes both grants without prompting", async () => {
    const result = await observer().probe();
    expect(result.ok).toBe(true);
    if (result.ok) expect(Object.values(result.value)).not.toContain("unknown");
  });

  test("reports a missing grant or a missing window without hanging", async () => {
    const target = observer();
    const access = await target.probe();
    if (!access.ok) throw new Error(access.error);
    const controls = await target.controls(4_294_967_295);
    expect(controls).toMatchObject({
      error:
        access.value.accessibility === "granted"
          ? "target-gone"
          : "accessibility-denied",
    });
    if (access.value["screen-recording"] === "denied")
      expect(await target.capture(4_294_967_295)).toMatchObject({
        error: "screen-recording-denied",
        help: { grant: "screen-recording" },
      });
  });
});

const granted =
  windows && built?.status === 0 ? await observer().probe() : null;
const canRead = granted?.ok && granted.value.accessibility === "granted";
const canCapture =
  granted?.ok && granted.value["screen-recording"] === "granted";

type Fixture = {
  pid: number;
  window: number;
  overlay: number;
  block: [number, number, number, number];
};
async function withFixture(body: (fixture: Fixture) => Promise<void>) {
  const child = spawn(resolve(out, "check"), ["fixture"], {
    stdio: ["pipe", "pipe", "inherit"],
  });
  try {
    const line = await new Promise<string>((done) =>
      child.stdout.once("data", (data) => done(String(data))),
    );
    await body(JSON.parse(line));
  } finally {
    child.kill("SIGKILL");
  }
}

describe.skipIf(!windows)("synthetic windows", () => {
  test("AppKit panel floats, passes clicks through and keeps focus elsewhere", () => {
    const result = check("windows");
    console.log(result.stdout);
    expect(result.status).toBe(0);
  }, 30_000);

  test.skipIf(!canRead)("reads another process and survives it hanging", () =>
    withFixture(async ({ pid, window, overlay }) => {
      const target = observer([overlay]);
      const live = await target.controls(window);
      if (!live.ok) throw new Error(live.error);
      expect(live.value.controls.map(({ label }) => label)).toContain(
        "Synthetic save",
      );
      process.kill(pid, "SIGSTOP");
      const started = performance.now();
      expect(await target.controls(window)).toMatchObject({
        error: "target-unresponsive",
      });
      expect(performance.now() - started).toBeLessThan(1_200);
      process.kill(pid, "SIGCONT");
      expect((await target.controls(window)).ok).toBe(true);
    }),
  );

  test.skipIf(!canCapture)(
    "captures the window without ink at the right place",
    () =>
      withFixture(async ({ window, overlay, block }) => {
        const result = await observer([overlay]).capture(window);
        if (!result.ok) throw new Error(result.error);
        const { frame, png } = result.value;
        const found = JSON.parse(
          String(
            spawnSync(resolve(out, "check"), ["pixels"], { input: png }).stdout,
          ),
        ) as { block: [number, number, number, number]; ink: number };
        expect(found.ink).toBe(0);
        const [left, top, right, bottom] = found.block;
        const start = pixelToDesktop(frame, { x: left, y: top })!;
        const end = pixelToDesktop(frame, { x: right, y: bottom })!;
        const placed: Rect = {
          ...start,
          width: end.x - start.x,
          height: end.y - start.y,
        };
        for (const [index, value] of Object.values(placed).entries())
          expect(Math.abs(value - block[index]!)).toBeLessThanOrEqual(4);
      }),
  );
});
