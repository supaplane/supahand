import { describe, expect, test } from "bun:test";
import type { Mark } from "../protocol";
import {
  INK_COLOURS,
  LayeredInkStore,
  computeStrokeWidth,
  hitTestManualMark,
  hitTestManualMarkPath,
  isInkColour,
  resolveInkColour,
  toolFromShortcut,
} from "./manual";

describe("Fold semantic ink colours", () => {
  test("resolves all semantic ink colours via Fold CSS tokens with no raw hex", () => {
    expect(INK_COLOURS.map((c) => c.id)).toEqual([
      "paper",
      "signal",
      "settled",
      "strike",
    ]);

    for (const colour of INK_COLOURS) {
      expect(isInkColour(colour.id)).toBe(true);
      const resolved = resolveInkColour(colour.id);
      expect(resolved.stroke).toMatch(/^var\(--ink-[\w-]+\)$/);
      expect(resolved.text).toMatch(/^var\(--ink-[\w-]+\)$/);
      expect(resolved.stroke).not.toMatch(/#[\da-f]{3,8}|rgb|hsl/i);
      expect(resolved.text).not.toMatch(/#[\da-f]{3,8}|rgb|hsl/i);
    }

    expect(isInkColour("neon")).toBe(false);
    expect(isInkColour(null)).toBe(false);
  });

  test("maps Fold keyboard shortcuts to manual tools", () => {
    expect(toolFromShortcut("v")).toBe("rest");
    expect(toolFromShortcut("I")).toBe("pen");
    expect(toolFromShortcut("e")).toBe("eraser");
    expect(toolFromShortcut("s")).toBe("step");
    expect(toolFromShortcut("c")).toBe("caption");
    expect(toolFromShortcut("Escape")).toBe("rest");
    expect(toolFromShortcut("z")).toBeNull();
  });
});

describe("Manual ink creation and width calculation", () => {
  test("computes stroke width from stylus pressure or pointer velocity", () => {
    expect(computeStrokeWidth([{ x: 0, y: 0, pressure: 0.5 }])).toBe(3.5);
    expect(computeStrokeWidth([{ x: 0, y: 0, pressure: 1 }])).toBe(6);
    expect(
      computeStrokeWidth([{ x: 0, y: 0, pressure: 0.01 }]),
    ).toBeGreaterThanOrEqual(1);

    // Slow mouse drag -> settles near 3 px
    expect(
      computeStrokeWidth([
        { x: 0, y: 0, timestamp: 0 },
        { x: 10, y: 0, timestamp: 100 },
      ]),
    ).toBe(3);

    // Fast mouse drag -> thins to 1.5 px
    expect(
      computeStrokeWidth([
        { x: 0, y: 0, timestamp: 0 },
        { x: 200, y: 0, timestamp: 100 },
      ]),
    ).toBe(1.5);
  });

  test("creates freehand pen strokes, handles wet-to-dry transitions, and dries on tool switch", () => {
    const store = new LayeredInkStore();
    store.setTool("pen");
    store.setColour("signal");

    const started = store.beginStroke(
      { x: 20, y: 40, pressure: 0.4 },
      { now: 10 },
    );
    expect(started).not.toBeNull();
    expect(started!.state).toBe("wet");
    expect(store.getSnapshot().activeStroke?.id).toBe(started!.id);
    expect(store.getUserMarks()).toHaveLength(0);

    store.extendStroke({ x: 60, y: 50, pressure: 0.6 });
    store.extendStroke({ x: 110, y: 45, pressure: 0.5 });

    const wetFinished = store.finishStroke({ dryImmediately: false });
    expect(wetFinished).not.toBeNull();
    expect(wetFinished!.state).toBe("wet");
    expect(wetFinished!.colour).toBe("signal");
    expect(wetFinished!.points).toHaveLength(3);
    expect(store.getUserMarks()).toHaveLength(1);

    expect(store.dryStroke(wetFinished!.id)).toBe(true);
    const first = store.getUserMarks()[0]!;
    expect(first.kind).toBe("stroke");
    if (first.kind === "stroke") {
      expect(first.state).toBe("dry");
    }

    // Switching mode mid-stroke finishes and dries the active stroke immediately
    const mid = store.beginStroke({ x: 10, y: 10 }, { now: 20 });
    store.extendStroke({ x: 40, y: 10 });
    expect(store.getSnapshot().activeStroke?.id).toBe(mid!.id);
    store.setTool("eraser");
    expect(store.getSnapshot().activeStroke).toBeNull();
    expect(store.getUserMarks()).toHaveLength(2);
    const second = store.getUserMarks()[1]!;
    expect(second.kind).toBe("stroke");
    if (second.kind === "stroke") {
      expect(second.state).toBe("dry");
    }
  });

  test("stamps auto-incrementing and explicit numbered steps", () => {
    const store = new LayeredInkStore();
    store.setColour("settled");

    const s1 = store.stampStep({ x: 40, y: 40 }, { now: 1 });
    const s2 = store.stampStep({ x: 80, y: 40 }, { now: 2 });
    const s5 = store.stampStep(
      { x: 120, y: 40 },
      { number: 5, colour: "signal", now: 3 },
    );
    const s6 = store.stampStep({ x: 160, y: 40 }, { now: 4 });

    expect(s1?.number).toBe(1);
    expect(s1?.colour).toBe("settled");
    expect(s2?.number).toBe(2);
    expect(s5?.number).toBe(5);
    expect(s5?.colour).toBe("signal");
    expect(s6?.number).toBe(6);

    // Rejects invalid step numbers or out-of-bounds points
    expect(store.stampStep({ x: 10, y: 10 }, { number: 0 })).toBeNull();
    expect(store.stampStep({ x: -5, y: 10 })).toBeNull();
    expect(store.getUserMarks()).toHaveLength(4);
  });

  test("creates, validates, and updates captions", () => {
    const store = new LayeredInkStore();
    store.setColour("paper");

    expect(store.addCaption({ x: 50, y: 50 }, "   ")).toBeNull();
    expect(store.addCaption({ x: 50, y: 50 }, "x".repeat(129))).toBeNull();

    const caption = store.addCaption({ x: 150, y: 90 }, "  Check totals  ", {
      now: 10,
    });
    expect(caption).not.toBeNull();
    expect(caption!.text).toBe("Check totals");
    expect(caption!.colour).toBe("paper");

    const updated = store.updateCaption(caption!.id, "Updated note");
    expect(updated?.text).toBe("Updated note");
    expect(store.updateCaption(caption!.id, "   ")).toBeNull();
    expect(store.getUserMarks()[0]).toMatchObject({
      kind: "caption",
      text: "Updated note",
    });

    // Undo restores previous caption text
    expect(store.undoUser()).toBe(true);
    expect(store.getUserMarks()[0]).toMatchObject({
      kind: "caption",
      text: "Check totals",
    });
  });
});

describe("Eraser hit-testing", () => {
  test("hit-tests strokes, step badges, and captions accurately including fast drag paths", () => {
    const store = new LayeredInkStore();
    store.beginStroke({ x: 50, y: 50 }, { now: 1 });
    store.extendStroke({ x: 150, y: 50 });
    const stroke = store.finishStroke()!;
    const step = store.stampStep({ x: 250, y: 100 }, { now: 2 })!;
    const caption = store.addCaption({ x: 100, y: 180 }, "Click here", {
      now: 3,
    })!;

    expect(hitTestManualMark(stroke, { x: 100, y: 54 }, 8)).toBe(true);
    expect(hitTestManualMark(stroke, { x: 100, y: 90 }, 8)).toBe(false);

    expect(hitTestManualMark(step, { x: 260, y: 100 }, 8)).toBe(true);
    expect(hitTestManualMark(step, { x: 295, y: 100 }, 8)).toBe(false);

    expect(hitTestManualMark(caption, { x: 120, y: 180 }, 6)).toBe(true);
    expect(hitTestManualMark(caption, { x: 100, y: 230 }, 6)).toBe(false);

    // Fast eraser drag jumping across the horizontal stroke without landing on it
    expect(
      hitTestManualMarkPath(
        stroke,
        [
          { x: 100, y: 10 },
          { x: 100, y: 90 },
        ],
        4,
      ),
    ).toBe(true);

    // Erase step and caption in one drag; restore in reverse order one mark per undo
    const erased = store.eraseAlong(
      [
        { x: 250, y: 60 },
        { x: 250, y: 140 },
        { x: 100, y: 180 },
      ],
      10,
    );
    expect(erased.map((m) => m.id)).toEqual([step.id, caption.id]);
    expect(store.getUserMarks().map((m) => m.id)).toEqual([stroke.id]);

    // First undo restores caption (last erased)
    expect(store.undoUser()).toBe(true);
    expect(store.getUserMarks().map((m) => m.id)).toEqual([
      stroke.id,
      caption.id,
    ]);

    // Second undo restores step (first erased)
    expect(store.undoUser()).toBe(true);
    expect(store.getUserMarks().map((m) => m.id)).toEqual([
      stroke.id,
      step.id,
      caption.id,
    ]);
  });
});

describe("Independent user and assistant ink layers", () => {
  const guideMarks: Mark[] = [
    { id: "g-ring", kind: "ring", x: 20, y: 20, width: 100, height: 48 },
    { id: "g-label", kind: "label", x: 70, y: 92, text: "Save" },
  ];

  test("clearing or undoing user ink never removes assistant ink", () => {
    const store = new LayeredInkStore();
    store.setAssistantMarks(guideMarks);

    store.setColour("strike");
    store.beginStroke({ x: 30, y: 200 });
    store.extendStroke({ x: 90, y: 200 });
    store.finishStroke();
    store.stampStep({ x: 70, y: 40 });

    // Eraser at assistant ring coordinates only erases the overlapping user step, never assistant Guide ink
    const erased = store.eraseAt({ x: 70, y: 40 }, 16);
    expect(erased).toHaveLength(1);
    expect(store.getAssistantMarks()).toHaveLength(2);
    expect(store.getUserMarks()).toHaveLength(1);

    // Clear user ink -> assistant ink stays completely intact
    expect(store.clearUser()).toBe(true);
    expect(store.getUserMarks()).toHaveLength(0);
    expect(store.getAssistantMarks()).toEqual(guideMarks);

    // Undo user clear restores user ink without altering assistant ink
    expect(store.undoUser()).toBe(true);
    expect(store.getUserMarks()).toHaveLength(1);
    expect(store.getAssistantMarks()).toEqual(guideMarks);
  });

  test("clearing or undoing assistant ink never removes user ink", () => {
    const store = new LayeredInkStore();
    store.setAssistantMarks(guideMarks);
    const note = store.addCaption({ x: 200, y: 200 }, "My note")!;
    const step = store.stampStep({ x: 240, y: 200 })!;

    const secondGuideBatch: Mark[] = [
      { id: "g-box", kind: "box", x: 10, y: 10, width: 80, height: 40 },
    ];
    store.setAssistantMarks(secondGuideBatch);

    // Clear assistant layer -> user layer stays completely untouched
    expect(store.clearLayer("assistant")).toBe(true);
    expect(store.getAssistantMarks()).toHaveLength(0);
    expect(store.getUserMarks().map((m) => m.id)).toEqual([note.id, step.id]);

    // Undo assistant clear -> restores secondGuideBatch; undo again -> restores guideMarks
    expect(store.undoLayer("assistant")).toBe(true);
    expect(store.getAssistantMarks()).toEqual(secondGuideBatch);
    expect(store.undoAssistant()).toBe(true);
    expect(store.getAssistantMarks()).toEqual(guideMarks);

    // User layer never mutated throughout assistant history operations
    expect(store.getUserMarks().map((m) => m.id)).toEqual([note.id, step.id]);
  });
});
