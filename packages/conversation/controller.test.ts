import { describe, expect, test } from "bun:test";
import { ConversationController, MAX_REQUEST_LENGTH } from "./controller";
import { fixture, goLive, ring } from "./fixtures";
import { settle, SyntheticInk, SyntheticPlanner } from "./mock";

const sentence = "Save is the ringed button on the right";

/** A turn that has drawn ink and is part way through its first sentence. */
async function midSentence() {
  const f = fixture();
  const outcome = f.controller.submit("Where is Save?");
  await f.planner.last.push({ say: sentence, marks: [ring] });
  await f.planner.last.push({ say: "Press it when you are ready" });
  f.speech.advance(3);
  return { ...f, outcome };
}

describe("interruption", () => {
  for (const interrupt of ["stop", "bargeIn"] as const) {
    test(`${interrupt} mid-sentence stops pending speech and stale ink at once`, async () => {
      const f = await midSentence();
      const run = f.planner.last;
      const { epoch, revision } = f.controller.session;
      expect(f.controller.state.phase).toBe("speaking");
      expect(f.ink.marks).toEqual([ring]);

      f.controller[interrupt]();

      // All of this holds before any promise runs.
      expect(f.controller.session.epoch).toBe(epoch + 1);
      expect(f.speech.playing).toBe(false);
      expect(f.ink.marks).toEqual([]);
      expect(run.signal.aborted).toBe(true);
      expect(f.controller.state.phase).toBe(
        interrupt === "stop" ? "idle" : "listening",
      );

      expect(await f.outcome).toBe("interrupted");
      await run.push({ say: "Late sentence", marks: [ring] });
      f.speech.finish();
      await settle();
      expect(f.speech.heard).toEqual(["Save", "is", "the"]);
      expect(f.speech.started).toEqual([sentence]);
      expect(f.ink.marks).toEqual([]);
      expect(f.ink.frames).toHaveLength(1);
      expect(
        f.controller.acknowledge({
          version: 1,
          type: "ack",
          epoch,
          revision,
          ids: [ring.id],
        }),
      ).toBe(false);
    });
  }

  test("settles even when the planner never replies", async () => {
    const f = fixture();
    const outcome = f.controller.submit("Where is Save?");
    expect(f.controller.state.phase).toBe("planning");
    f.controller.stop();
    expect(await outcome).toBe("interrupted");
    expect(f.controller.state.phase).toBe("idle");
  });

  test("ignores a playback adapter that completes late", async () => {
    const started: string[] = [];
    let finish = () => {};
    const planner = new SyntheticPlanner();
    const controller = new ConversationController({
      planner,
      ink: new SyntheticInk(),
      spokenReplies: true,
      speech: {
        speak: (chunk) => {
          started.push(chunk.text);
          return new Promise<void>((resolve) => (finish = resolve));
        },
        stop() {},
      },
    });
    void controller.submit("Where is Save?");
    await planner.last.push({ say: "First" });
    await planner.last.push({ say: "Second" });
    controller.stop();
    finish();
    await settle();
    expect(started).toEqual(["First"]);
  });

  test("a broken adapter does not block the rest of the teardown", async () => {
    const planner = new SyntheticPlanner();
    const ink = new SyntheticInk();
    let cleared = 0;
    let stopFails = false;
    const controller = new ConversationController({
      planner,
      ink: {
        draw: (message) => ink.draw(message),
        clear: () => {
          cleared += 1;
        },
      },
      spokenReplies: true,
      speech: {
        speak: () => new Promise<void>(() => {}),
        stop() {
          if (stopFails) throw new Error("stuck");
        },
      },
    });
    void controller.submit("Where is Save?");
    await planner.last.push({ say: "Here", marks: [ring] });
    stopFails = true;
    const before = cleared;
    controller.stop();
    expect(cleared).toBe(before + 1);
    expect(planner.last.signal.aborted).toBe(true);
    expect(controller.state.error).toContain("Could not stop the reply");
  });

  test("finishes the teardown when the shared session is cancelled", async () => {
    const f = await midSentence();
    f.controller.session.cancel();
    await f.planner.last.push({ marks: [ring] });
    expect(await f.outcome).toBe("interrupted");
    expect(f.speech.playing).toBe(false);
    expect(f.ink.marks).toEqual([]);
    expect(f.controller.state.phase).toBe("idle");
  });

  test("200 randomised interruption points leave no stale ink or speech", async () => {
    const f = fixture();
    let seed = 17;
    for (let i = 0; i < 200; i++) {
      seed = (1664525 * seed + 1013904223) >>> 0;
      const offset = (seed >>> 16) % 4;
      const outcome = f.controller.submit(`Request ${i}`);
      const run = f.planner.last;
      if (offset >= 1) await run.push({ marks: [ring] });
      if (offset >= 2) await run.push({ say: sentence });
      if (offset >= 3) f.speech.advance(1 + (seed % 5));
      const heard = f.speech.heard.length;
      const frames = f.ink.frames.length;
      if (seed & 1) f.controller.stop();
      else f.controller.bargeIn();
      await run.push({ say: "Late", marks: [ring] });
      f.speech.advance(99);
      expect(await outcome).toBe("interrupted");
      expect(f.ink.marks).toEqual([]);
      expect(f.ink.frames).toHaveLength(frames);
      expect(f.speech.heard).toHaveLength(heard);
      expect(f.speech.playing).toBe(false);
    }
  });
});

describe("spoken replies", () => {
  test("are off by default and ink still draws", async () => {
    const f = fixture({ spokenReplies: false });
    const outcome = f.controller.submit("Where is Save?");
    await f.planner.last.push({ say: sentence, marks: [ring] });
    await f.planner.last.end();
    expect(await outcome).toBe("completed");
    expect(f.speech.started).toEqual([]);
    expect(f.ink.marks).toEqual([ring]);
    expect(f.controller.state.phase).toBe("idle");
  });

  test("play in order and leave completed ink in place", async () => {
    const f = await midSentence();
    await f.planner.last.end();
    expect(await f.outcome).toBe("completed");
    expect(f.controller.state.phase).toBe("speaking");
    f.speech.finish();
    await settle();
    f.speech.finish();
    await settle();
    expect(f.speech.started).toEqual([sentence, "Press it when you are ready"]);
    expect(f.controller.state.phase).toBe("idle");
    expect(f.ink.marks).toEqual([ring]);
  });

  test("turning them off mid-sentence silences speech but keeps ink", async () => {
    const f = await midSentence();
    f.controller.setSpokenReplies(false);
    expect(f.speech.playing).toBe(false);
    await f.planner.last.push({ say: "Not spoken" });
    expect(f.speech.started).toEqual([sentence]);
    expect(f.ink.marks).toEqual([ring]);
  });

  test("a playback failure keeps the ink and reports it", async () => {
    const f = await midSentence();
    f.speech.fail();
    await settle();
    expect(f.controller.state.error).toBe("Could not play the reply.");
    expect(f.speech.started).toEqual([sentence]);
    expect(f.ink.marks).toEqual([ring]);
  });
});

describe("turns", () => {
  test("a correction keeps the request text and drops the cancelled ink", async () => {
    const f = await midSentence();
    const first = f.planner.last;
    const outcome = f.controller.correct("No, the Search button");

    expect(f.ink.marks).toEqual([]);
    expect(f.speech.playing).toBe(false);
    expect(first.signal.aborted).toBe(true);
    expect(await f.outcome).toBe("interrupted");
    expect(f.planner.last.request).toEqual({
      text: "No, the Search button",
      earlier: ["Where is Save?"],
    });

    await first.push({ marks: [ring] });
    expect(f.ink.marks).toEqual([]);
    const search = { ...ring, id: "search" };
    await f.planner.last.push({ marks: [search] });
    await f.planner.last.end();
    expect(await outcome).toBe("completed");
    expect(f.ink.marks).toEqual([search]);
  });

  test("context survives stop, is bounded and resets on a new request", () => {
    const f = fixture();
    void f.controller.correct("Nothing earlier");
    expect(f.planner.last.request.earlier).toEqual([]);

    void f.controller.submit("Original");
    f.controller.stop();
    for (let i = 1; i <= 12; i++) void f.controller.correct(`Fix ${i}`);
    const { earlier } = f.planner.last.request;
    expect(earlier).toHaveLength(8);
    expect(earlier[0]).toBe("Original");
    expect(earlier[7]).toBe("Fix 11");

    void f.controller.submit("New topic");
    expect(f.planner.last.request.earlier).toEqual([]);
    f.controller.reset();
    void f.controller.correct("After reset");
    expect(f.planner.last.request.earlier).toEqual([]);
  });

  test("blank text changes nothing and long text is bounded", async () => {
    const f = await midSentence();
    const epoch = f.controller.session.epoch;
    expect(await f.controller.submit("   ")).toBe("ignored");
    expect(await f.controller.correct("")).toBe("ignored");
    expect(f.controller.session.epoch).toBe(epoch);
    expect(f.speech.playing).toBe(true);
    void f.controller.submit("a".repeat(2000));
    expect(f.planner.last.request.text).toHaveLength(MAX_REQUEST_LENGTH);
  });

  test("planner failure or an invalid drawing clears the partial turn", async () => {
    for (const break_ of [
      (f: ReturnType<typeof fixture>) => f.planner.last.fail(),
      (f: ReturnType<typeof fixture>) =>
        f.planner.last.push({ marks: [{ ...ring, width: -1 }] }),
    ]) {
      const f = await midSentence();
      await break_(f);
      expect(await f.outcome).toBe("failed");
      expect(f.ink.marks).toEqual([]);
      expect(f.speech.playing).toBe(false);
      expect(f.controller.state.error).toBe("Could not reply. Try again.");
    }
  });
});

describe("push-to-talk", () => {
  test("never asks consent, opens the microphone stream or sends audio", async () => {
    const f = await midSentence();
    const ticket = f.controller.pushToTalkStart();
    expect(f.speech.playing).toBe(false);
    expect(f.ink.marks).toEqual([]);
    const outcome = f.controller.pushToTalkEnd(ticket, "Search instead", {
      correction: true,
    });
    await f.planner.last.end();
    expect(await outcome).toBe("completed");
    expect(f.planner.last.request.earlier).toEqual(["Where is Save?"]);
    expect(f.live.state.consent).toBe("none");
    expect(f.source.opened).toBe(0);
    expect(f.transport.destinations).toEqual([]);
    expect(f.transport.sent).toEqual([]);
  });

  test("withholds audio from an active live session until released", async () => {
    const f = fixture();
    await goLive(f);
    const ticket = f.controller.pushToTalkStart();
    f.source.frame();
    expect(f.transport.sent).toHaveLength(0);
    expect(f.live.state.indicator).toBe("paused");
    await f.controller.pushToTalkEnd(ticket);
    f.source.frame();
    expect(f.transport.sent).toHaveLength(1);
    expect(f.controller.state.phase).toBe("idle");
  });

  test("keeps the utterance when live sharing drops mid-press", async () => {
    const f = fixture();
    await goLive(f);
    const ticket = f.controller.pushToTalkStart();
    f.transport.drop();
    void f.controller.pushToTalkEnd(ticket, "Where is Save?");
    expect(f.planner.last.request.text).toBe("Where is Save?");
  });

  test("drops a transcript that arrives after stop or a newer press", async () => {
    const f = fixture();
    await goLive(f);
    const stopped = f.controller.pushToTalkStart();
    f.controller.stop();
    expect(await f.controller.pushToTalkEnd(stopped, "Too late")).toBe(
      "ignored",
    );
    const old = f.controller.pushToTalkStart();
    f.controller.pushToTalkStart();
    expect(await f.controller.pushToTalkEnd(old, "Older")).toBe("ignored");
    expect(f.live.state.indicator).toBe("paused"); // the newer press holds
    expect(f.planner.runs).toHaveLength(0);
  });
});
