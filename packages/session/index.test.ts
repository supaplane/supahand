import { describe, expect, test } from "bun:test";
import { GuideSession } from "./index";
import type { Mark } from "../protocol/index";

const ring: Mark = { id: "a", kind: "ring", x: 0, y: 0, width: 10, height: 10 };
const draw = (
  s: GuideSession,
  marks: unknown,
  revision = 1,
  epoch = s.epoch,
) => ({
  version: 1,
  type: "draw",
  epoch,
  revision,
  marks,
});

describe("GuideSession", () => {
  test("accepts every mark kind at bounds", () => {
    const s = new GuideSession();
    const marks: Mark[] = [
      ring,
      { id: "b", kind: "box", x: 8182, y: 8182, width: 10, height: 10 },
      { id: "c", kind: "label", x: 8192, y: 0, text: "Save" },
      { id: "d", kind: "step", x: 1, y: 1, number: 1 },
      {
        id: "e",
        kind: "arrow",
        points: [
          { x: 0, y: 0 },
          { x: 8192, y: 8192 },
        ],
      },
      {
        id: "f",
        kind: "path",
        points: [
          { x: 0, y: 0 },
          { x: 5, y: 5 },
        ],
      },
      {
        id: "g",
        kind: "highlighter",
        points: [
          { x: 0, y: 0 },
          { x: 5, y: 5 },
        ],
      },
    ];
    expect(s.deliver(draw(s, marks))).toBe(true);
    expect(s.revision).toBe(1);
  });

  test("rejects duplicate, stale and non-Guide messages without mutating state", () => {
    const s = new GuideSession();
    expect(s.deliver(draw(s, [ring]))).toBe(true);
    expect(s.deliver(draw(s, [ring]))).toBe(false); // duplicate revision
    expect(s.deliver(draw(s, [{ ...ring, id: "z" }], 0))).toBe(false); // stale revision
    expect(s.deliver(draw(s, [ring, ring]))).toBe(false); // duplicate ids (also stale rev)
    expect(
      s.deliver({
        version: 1,
        type: "click",
        epoch: s.epoch,
        revision: 2,
        marks: [ring],
      }),
    ).toBe(false);
    expect(
      s.deliver({
        version: 1,
        type: "draw",
        epoch: s.epoch,
        revision: 2,
        marks: [{ id: "x", kind: "click", x: 0, y: 0 }],
      }),
    ).toBe(false);
    expect(s.deliver(null)).toBe(false);
    expect(s.deliver("draw")).toBe(false);
    expect(s.revision).toBe(1);
  });

  test("rejects out-of-bounds, malformed and extra-field marks", () => {
    const s = new GuideSession();
    const bad: unknown[] = [
      { ...ring, x: -1 },
      { ...ring, x: 8193 },
      { ...ring, width: 0 },
      { ...ring, x: 8190, width: 3 },
      { ...ring, x: Number.NaN },
      { ...ring, extra: 1 },
      { id: "a", kind: "ring", x: 0, y: 0, width: 1 },
      { id: "", kind: "label", x: 0, y: 0, text: "x" },
      { id: "a", kind: "label", x: 0, y: 0, text: "  " },
      { id: "a", kind: "step", x: 0, y: 0, number: 0 },
      { id: "a", kind: "step", x: 0, y: 0, number: 1.5 },
      { id: "a", kind: "path", points: [{ x: 0, y: 0 }] },
      {
        id: "a",
        kind: "path",
        points: [
          { x: 0, y: 0 },
          { x: 0, y: 8193 },
        ],
      },
      { id: "a", kind: "path", points: "nope" },
    ];
    for (const m of bad) expect(s.deliver(draw(s, [m]))).toBe(false);
    expect(
      s.deliver({
        version: 2,
        type: "draw",
        epoch: 0,
        revision: 1,
        marks: [ring],
      }),
    ).toBe(false);
    expect(
      s.deliver({
        version: 1,
        type: "draw",
        epoch: 0,
        revision: 1,
        marks: [ring],
        extra: 1,
      }),
    ).toBe(false);
    expect(
      s.deliver({ version: 1, type: "draw", epoch: 0, revision: 1, marks: [] }),
    ).toBe(false);
    expect(s.revision).toBe(0);
  });

  test("cancel increments epoch, resets revision and rejects prior epoch", () => {
    const s = new GuideSession();
    expect(s.deliver(draw(s, [ring]))).toBe(true);
    const old = s.epoch;
    s.cancel();
    expect(s.epoch).toBe(old + 1);
    expect(s.revision).toBe(0);
    expect(s.deliver(draw(s, [ring], 1, old))).toBe(false); // stale epoch
    expect(s.deliver(draw(s, [ring], 1))).toBe(true); // new epoch, revision restarts
  });

  test("ack requires current revision and pending ids, once", () => {
    const s = new GuideSession();
    expect(
      s.deliver(
        draw(s, [ring, { id: "b", kind: "label", x: 0, y: 0, text: "hi" }]),
      ),
    ).toBe(true);
    const ack = (ids: unknown, revision = s.revision, epoch = s.epoch) => ({
      version: 1,
      type: "ack",
      epoch,
      revision,
      ids,
    });
    expect(s.deliver(ack(["nope"]))).toBe(false);
    expect(s.deliver(ack(["a"], 99))).toBe(false);
    expect(s.deliver(ack(["a", "a"]))).toBe(false);
    expect(s.deliver(ack(["a"]))).toBe(true);
    expect(s.deliver(ack(["a"]))).toBe(false); // duplicate ack
    expect(s.deliver(ack(["b"]))).toBe(true);
    s.cancel();
    expect(s.deliver(ack(["b"], 1))).toBe(false); // stale epoch
  });
});

import { capabilities, isCapabilities } from "../protocol";
test("Guide handshake and batch limits", () => {
  expect(isCapabilities(capabilities)).toBe(true);
  expect(isCapabilities({ ...capabilities, input: true })).toBe(false);
  const s = new GuideSession();
  expect(
    s.deliver(
      draw(
        s,
        Array.from({ length: 33 }, (_, i) => ({ ...ring, id: String(i) })),
      ),
    ),
  ).toBe(false);
  expect(
    s.deliver(
      draw(s, [
        { kind: "path", id: "p", points: Array(257).fill({ x: 1, y: 2 }) },
      ]),
    ),
  ).toBe(false);
});

test("200 interrupted turns reject late batches and frame acknowledgements", () => {
  const session = new GuideSession();
  let seed = 42;
  for (let i = 0; i < 200; i++) {
    seed = (1664525 * seed + 1013904223) >>> 0;
    const offset = seed % 300;
    const batch = draw(session, [ring]);
    const ack = {
      version: 1,
      type: "ack",
      revision: 1,
      epoch: session.epoch,
      ids: ["a"],
    };
    if (offset >= 180) expect(session.deliver(batch)).toBe(true);
    if (offset >= 214) expect(session.deliver(ack)).toBe(true);
    session.cancel();
    expect(session.deliver(batch)).toBe(false);
    expect(session.deliver(ack)).toBe(false);
  }
});
