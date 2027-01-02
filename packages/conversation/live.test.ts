import { describe, expect, test } from "bun:test";
import { fixture, goLive, ring } from "./fixtures";
import { inputLevel, LiveAudioSession, MAX_FRAME_SAMPLES } from "./live";
import { settle, SyntheticSource, SyntheticTransport } from "./mock";

describe("live audio consent", () => {
  test("is off by default and opens nothing without an explicit opt-in", async () => {
    const f = fixture();
    expect(f.live.state).toMatchObject({
      phase: "off",
      consent: "none",
      indicator: "hidden",
    });
    expect(await f.live.accept()).toBe(false);
    void f.controller.submit("Where is Save?");
    expect(f.live.request("  ")).toBe(false);
    expect(f.live.request("Synthetic service")).toBe(true);
    expect(f.live.state.consent).toBe("requested");
    f.source.frame();
    f.live.decline();
    expect(await f.live.accept()).toBe(false);
    expect(f.source.opened).toBe(0);
    expect(f.transport.destinations).toEqual([]);
    expect(f.transport.sent).toEqual([]);
  });

  test("accepting shows connecting, then sharing with the destination", async () => {
    const f = fixture();
    const seen: string[] = [];
    f.live.subscribe((state) => seen.push(state.indicator));
    expect(await goLive(f)).toBe(true);
    expect(seen).toEqual(["hidden", "connecting", "sharing"]);
    expect(f.live.state.consent).toBe("granted");
    expect(f.transport.destinations).toEqual(["Synthetic service"]);
    f.source.frame();
    expect(f.transport.sent).toHaveLength(1);
    expect(f.live.request("Elsewhere")).toBe(false);
  });
});

describe("live audio controls", () => {
  test("meters input and bounds frames", async () => {
    expect(inputLevel(new Float32Array(320))).toBe(0);
    expect(inputLevel(new Float32Array(320).fill(1))).toBe(1);
    expect(inputLevel(new Float32Array(320).fill(0.1))).toBeCloseTo(2 / 3);
    expect(inputLevel(new Float32Array(320).fill(Number.NaN))).toBe(0);
    const f = fixture();
    await goLive(f);
    f.source.frame(0.1);
    expect(f.live.state.level).toBeCloseTo(2 / 3);
    f.source.frame(0);
    expect(f.live.state.level).toBe(0);
    f.source.frame(0.1, MAX_FRAME_SAMPLES + 1);
    f.source.frame(0.1, 0);
    expect(f.transport.sent).toHaveLength(2);
  });

  test("local mute sends nothing and stays visible", async () => {
    const f = fixture();
    await goLive(f);
    f.source.frame();
    f.live.setMuted(true);
    f.source.frame();
    expect(f.transport.sent).toHaveLength(1);
    expect(f.live.state).toMatchObject({
      muted: true,
      level: 0,
      indicator: "muted",
    });
    f.live.setMuted(false);
    f.source.frame();
    expect(f.transport.sent).toHaveLength(2);
  });

  test("mute set while connecting applies before any audio is sent", async () => {
    const f = fixture();
    f.live.request("Synthetic service");
    const accepted = f.live.accept();
    f.live.setMuted(true);
    await accepted;
    f.source.frame();
    expect(f.transport.sent).toEqual([]);
  });

  test("disconnect revokes streaming and clears stale ink at once", async () => {
    const f = fixture();
    await goLive(f);
    const outcome = f.controller.submit("Where is Save?");
    await f.planner.last.push({ say: "Here is Save", marks: [ring] });
    const epoch = f.controller.session.epoch;

    f.live.disconnect();

    expect(f.source.active).toBe(false);
    expect(f.transport.active).toBe(false);
    expect(f.live.state).toMatchObject({
      phase: "off",
      consent: "revoked",
      indicator: "hidden",
      level: 0,
    });
    expect(f.controller.session.epoch).toBe(epoch + 1);
    expect(f.speech.playing).toBe(false);
    expect(f.ink.marks).toEqual([]);
    expect(await outcome).toBe("interrupted");
    f.source.frame();
    expect(f.transport.sent).toEqual([]);

    // Consent is not remembered, and the old capture callback stays dead.
    expect(await f.live.accept()).toBe(false);
    await goLive(f);
    expect(f.source.opened).toBe(2);
  });

  for (const [name, end, error] of [
    ["unplugging", (f) => f.source.unplug(), "Microphone disconnected."],
    [
      "a dropped connection",
      (f) => f.transport.drop(),
      "Live sharing disconnected.",
    ],
    [
      "a send failure",
      (f) => {
        f.transport.send = () => {
          throw new Error("closed");
        };
        f.source.frame();
      },
      "Live sharing failed.",
    ],
    ["grant revocation", (f) => f.controller.revoke(), undefined],
  ] as [string, (f: ReturnType<typeof fixture>) => void, string?][]) {
    test(`${name} ends sharing and clears ink`, async () => {
      const f = fixture();
      await goLive(f);
      void f.controller.submit("Where is Save?");
      await f.planner.last.push({ marks: [ring] });
      end(f);
      expect(f.live.state).toMatchObject({
        phase: "off",
        consent: "revoked",
        error,
      });
      expect(f.source.active).toBe(false);
      expect(f.transport.active).toBe(false);
      expect(f.ink.marks).toEqual([]);
    });
  }

  test("revocation also forgets context and any pending prompt", async () => {
    const f = fixture();
    void f.controller.submit("Where is Save?");
    f.live.request("Synthetic service");
    f.controller.revoke();
    expect(f.live.state.consent).toBe("none");
    expect(await f.live.accept()).toBe(false);
    void f.controller.correct("Search");
    expect(f.planner.last.request.earlier).toEqual([]);
  });

  test("disconnect works while a connection hangs, and closes it if it lands", async () => {
    let connect = () => {};
    const transport = new SyntheticTransport();
    transport.open = () =>
      new Promise<void>((resolve) => {
        connect = () => {
          transport.active = true;
          resolve();
        };
      });
    const source = new SyntheticSource();
    const live = new LiveAudioSession({ source, transport });
    live.request("Synthetic service");
    const accepted = live.accept();
    live.disconnect();
    expect(live.state.phase).toBe("off");
    expect(await accepted).toBe(false);
    connect();
    await settle();
    expect(transport.active).toBe(false);
    expect(source.opened).toBe(0);
  });

  test("a failed start releases everything", async () => {
    const source = new SyntheticSource();
    source.open = async () => {
      throw new Error("denied");
    };
    const transport = new SyntheticTransport();
    const live = new LiveAudioSession({ source, transport });
    live.request("Synthetic service");
    expect(await live.accept()).toBe(false);
    expect(transport.active).toBe(false);
    expect(live.state).toMatchObject({
      phase: "off",
      consent: "revoked",
      error: "Could not start live sharing. Try again.",
    });
  });

  test("a failing close still closes the other side", async () => {
    const f = fixture();
    await goLive(f);
    f.source.close = () => {
      throw new Error("stuck");
    };
    f.live.disconnect();
    expect(f.transport.active).toBe(false);
    expect(f.live.state.error).toContain("did not close cleanly");
    f.source.frame();
    expect(f.transport.sent).toEqual([]);
  });
});
