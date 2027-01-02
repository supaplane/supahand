import { describe, expect, test } from "bun:test";
import { EchoGate } from "./echo";
import { fixture, goLive, ring } from "./fixtures";
import { settle } from "./mock";

/** Live session with a spoken reply in flight. */
async function replying(echoCancellation = false) {
  const f = fixture();
  f.source.echoCancellation = echoCancellation;
  await goLive(f);
  void f.controller.submit("Where is Save?");
  await f.planner.last.push({ say: "Here is Save", marks: [ring] });
  return f;
}

describe("echo control", () => {
  test("suppresses while a reply plays and for the room tail", () => {
    let time = 0;
    const gate = new EchoGate({ now: () => time, tailMs: 300 });
    expect(gate.suppressing).toBe(false);
    gate.playbackStarted();
    expect(gate.suppressing).toBe(true);
    gate.playbackEnded();
    time = 299;
    expect(gate.suppressing).toBe(true);
    time = 300;
    expect(gate.suppressing).toBe(false);
    gate.playbackEnded(); // an idle report does not restart the tail
    expect(gate.suppressing).toBe(false);
  });

  test("keeps self-playback out of the live stream", async () => {
    const f = await replying();
    f.source.frame(0.5);
    expect(f.transport.sent).toHaveLength(0);
    expect(f.live.state.indicator).toBe("paused");
    expect(f.controller.state.echo).toEqual({
      suppressing: true,
      cancellation: "unavailable",
    });
    // Hearing itself is not a barge-in.
    expect(f.speech.playing).toBe(true);
    expect(f.ink.marks).toEqual([ring]);

    f.speech.finish();
    await settle();
    f.source.frame();
    expect(f.transport.sent).toHaveLength(0);
    f.clock.time += 300;
    f.source.frame();
    expect(f.transport.sent).toHaveLength(1);
  });

  test("honours local stop while gated, then applies the tail", async () => {
    const f = await replying();
    f.controller.stop();
    expect(f.speech.playing).toBe(false);
    expect(f.ink.marks).toEqual([]);
    f.source.frame();
    expect(f.transport.sent).toHaveLength(0);
    f.clock.time += 300;
    f.source.frame();
    expect(f.transport.sent).toHaveLength(1);
  });

  test("honours explicit barge-in and passes audio immediately", async () => {
    const f = await replying();
    f.controller.bargeIn();
    expect(f.speech.playing).toBe(false);
    expect(f.ink.marks).toEqual([]);
    f.source.frame();
    expect(f.transport.sent).toHaveLength(1);
  });

  test("passes audio during playback only with verified cancellation", async () => {
    const f = await replying(true);
    expect(f.controller.state.echo).toEqual({
      suppressing: false,
      cancellation: "active",
    });
    f.source.frame();
    expect(f.transport.sent).toHaveLength(1);
    f.live.disconnect();
    expect(f.echo.cancellation).toBe("unknown");
  });
});
