import { describe, expect, test } from "bun:test";
import { isMark, type Mark } from "../protocol";
import type { ManualStrokeMark } from "./manual";
import {
  WalkthroughController,
  attachManualMarkToControl,
  attachMarkToControl,
  projectAnchoredMark,
  reanchorAttachedMark,
  reanchorManualMark,
  resolveControlAnchor,
  type ControlAnchor,
  type ObservationFrame,
  type ObservedControl,
} from "./walkthrough";

const VIEWPORT = { x: 0, y: 0, width: 800, height: 600 };

function makeControl(
  overrides: Partial<ObservedControl> = {},
): ObservedControl {
  return {
    windowId: "editor-1",
    controlId: "btn-save",
    role: "button",
    label: "Save",
    bounds: { x: 200, y: 120, width: 100, height: 44 },
    ...overrides,
  };
}

describe("Tracked control anchoring and re-anchoring", () => {
  test("re-anchors protocol marks cleanly when a control scrolls or moves within the viewport", () => {
    const initialControl = makeControl();
    const initialFrame: ObservationFrame = {
      revision: 1,
      viewport: VIEWPORT,
      controls: [initialControl],
    };

    const arrow: Mark = {
      id: "arrow-save",
      kind: "arrow",
      points: [
        { x: 180, y: 200 },
        { x: 230, y: 190 },
        { x: 250, y: 168 },
      ],
    };
    const attached = attachMarkToControl(arrow, initialControl);

    // Target scrolls down by 90 px and right by 35 px
    const scrolledControl = makeControl({
      bounds: { x: 235, y: 210, width: 100, height: 44 },
    });
    const scrolledFrame: ObservationFrame = {
      revision: 2,
      viewport: VIEWPORT,
      controls: [scrolledControl],
    };

    const resolved = reanchorAttachedMark(attached, scrolledFrame);
    expect(resolved.visibility).toBe("visible");
    expect(resolved.mark).not.toBeNull();
    expect(isMark(resolved.mark)).toBe(true);
    expect(resolved.mark).toEqual({
      id: "arrow-save",
      kind: "arrow",
      points: [
        { x: 215, y: 290 },
        { x: 265, y: 280 },
        { x: 285, y: 258 },
      ],
    });

    // Also verify initial frame matches original coordinates
    const atOrigin = reanchorAttachedMark(attached, initialFrame);
    expect(atOrigin.mark).toEqual(arrow);
  });

  test("re-anchors manual freehand strokes with relative offsets across scroll and hides when scrolled out", () => {
    const control = makeControl({
      controlId: undefined,
      role: "button",
      label: "Export",
      bounds: { x: 100, y: 100, width: 120, height: 44 },
    });
    const stroke: ManualStrokeMark = {
      id: "user-stroke-1",
      layer: "user",
      kind: "stroke",
      colour: "signal",
      points: [
        { x: 96, y: 150, pressure: 0.5 },
        { x: 160, y: 154, pressure: 0.6 },
        { x: 224, y: 150, pressure: 0.5 },
      ],
      strokeWidth: 3.5,
      state: "dry",
      createdAt: 100,
    };

    const attached = attachManualMarkToControl(stroke, control);

    // Control moves by (+40, +120)
    const movedFrame: ObservationFrame = {
      revision: 2,
      viewport: VIEWPORT,
      controls: [
        {
          ...control,
          bounds: { x: 140, y: 220, width: 120, height: 44 },
        },
      ],
    };
    const moved = reanchorManualMark(attached, movedFrame);
    expect(moved.visibility).toBe("visible");
    expect(moved.mark).not.toBeNull();
    if (moved.mark?.kind === "stroke") {
      expect(moved.mark.points.map((p) => ({ x: p.x, y: p.y }))).toEqual([
        { x: 136, y: 270 },
        { x: 200, y: 274 },
        { x: 264, y: 270 },
      ]);
    }

    // Control scrolls outside its scrollable pane clip rect
    const scrolledOutFrame: ObservationFrame = {
      revision: 3,
      viewport: VIEWPORT,
      windowViewports: {
        "editor-1": { x: 0, y: 80, width: 800, height: 300 },
      },
      controls: [
        {
          ...control,
          bounds: { x: 140, y: 420, width: 120, height: 44 },
        },
      ],
    };
    const hidden = reanchorManualMark(attached, scrolledOutFrame);
    expect(hidden.visibility).toBe("hidden-out-of-bounds");
    expect(hidden.mark).toBeNull();
  });

  test("hides anchored marks immediately when target becomes ambiguous and restores when unambiguous again", () => {
    const anchor: ControlAnchor = {
      windowId: "editor-1",
      signature: { role: "button", label: "Delete" },
      offset: { anchorX: 0.5, anchorY: 0.5, dx: 0, dy: 0 },
    };

    const singleFrame: ObservationFrame = {
      revision: 1,
      viewport: VIEWPORT,
      controls: [
        makeControl({
          controlId: "del-1",
          role: "button",
          label: "Delete",
          bounds: { x: 100, y: 100, width: 90, height: 44 },
        }),
      ],
    };
    const visible = projectAnchoredMark(
      { id: "ring-del", kind: "ring" },
      anchor,
      singleFrame,
    );
    expect(visible.visibility).toBe("visible");
    expect(visible.mark).not.toBeNull();
    expect(visible.matchCount).toBe(1);

    // Second matching "Delete" button appears -> ambiguous -> immediately hidden
    const ambiguousFrame: ObservationFrame = {
      revision: 2,
      viewport: VIEWPORT,
      controls: [
        makeControl({
          controlId: "del-1",
          role: "button",
          label: "Delete",
          bounds: { x: 100, y: 100, width: 90, height: 44 },
        }),
        makeControl({
          controlId: "del-2",
          role: "button",
          label: "Delete",
          bounds: { x: 300, y: 100, width: 90, height: 44 },
        }),
      ],
    };
    const ambiguous = projectAnchoredMark(
      { id: "ring-del", kind: "ring" },
      anchor,
      ambiguousFrame,
    );
    expect(ambiguous.visibility).toBe("hidden-ambiguous");
    expect(ambiguous.mark).toBeNull();
    expect(ambiguous.matchCount).toBe(2);

    // Duplicate disappears -> restores cleanly
    const restoredFrame: ObservationFrame = {
      revision: 3,
      viewport: VIEWPORT,
      controls: [
        makeControl({
          controlId: "del-1",
          role: "button",
          label: "Delete",
          bounds: { x: 120, y: 140, width: 90, height: 44 },
        }),
      ],
    };
    const restored = projectAnchoredMark(
      { id: "ring-del", kind: "ring" },
      anchor,
      restoredFrame,
    );
    expect(restored.visibility).toBe("visible");
    expect(restored.mark).toEqual({
      id: "ring-del",
      kind: "ring",
      x: 112,
      y: 132,
      width: 106,
      height: 60,
    });
  });

  test("hides anchored marks immediately on compositor occlusion or overlapping dialog and restores when cleared", () => {
    const anchor: ControlAnchor = {
      windowId: "editor-1",
      controlId: "btn-save",
      signature: { role: "button", label: "Save" },
    };

    const control = makeControl({
      bounds: { x: 200, y: 120, width: 100, height: 44 },
      zIndex: 1,
    });

    // Occluder behind the control (lower zIndex) does NOT hide the mark
    const behindOccluderFrame: ObservationFrame = {
      revision: 1,
      viewport: VIEWPORT,
      controls: [control],
      occluders: [
        {
          id: "bg-panel",
          windowId: "editor-1",
          bounds: { x: 180, y: 100, width: 200, height: 200 },
          zIndex: 0,
        },
      ],
    };
    expect(resolveControlAnchor(anchor, behindOccluderFrame).visibility).toBe(
      "visible",
    );

    // Modal dialog in front covers the control -> hidden-occluded
    const modalFrame: ObservationFrame = {
      revision: 2,
      viewport: VIEWPORT,
      controls: [control],
      occluders: [
        {
          id: "confirm-modal",
          windowId: "*",
          bounds: { x: 190, y: 110, width: 140, height: 120 },
          zIndex: 10,
        },
      ],
    };
    const occluded = projectAnchoredMark(
      { id: "ring-save", kind: "ring" },
      anchor,
      modalFrame,
    );
    expect(occluded.visibility).toBe("hidden-occluded");
    expect(occluded.mark).toBeNull();

    // Explicit occluded flag from platform compositor also hides immediately
    const flaggedFrame: ObservationFrame = {
      revision: 3,
      viewport: VIEWPORT,
      controls: [{ ...control, occluded: true }],
    };
    expect(resolveControlAnchor(anchor, flaggedFrame).visibility).toBe(
      "hidden-occluded",
    );

    // Modal dismissed -> restores cleanly
    const clearFrame: ObservationFrame = {
      revision: 4,
      viewport: VIEWPORT,
      controls: [control],
      occluders: [],
    };
    const restored = projectAnchoredMark(
      { id: "ring-save", kind: "ring" },
      anchor,
      clearFrame,
    );
    expect(restored.visibility).toBe("visible");
    expect(restored.mark).not.toBeNull();
  });
});

describe("Multi-step WalkthroughController (Guide-only, zero input injection)", () => {
  const controllerDefinition = {
    id: "export-guide",
    title: "Export document",
    steps: [
      {
        id: "open-menu",
        title: "Open File menu",
        caption: "Open File",
        anchor: {
          windowId: "doc-1",
          controlId: "menu-file",
          signature: { role: "menuitem", label: "File" },
        },
      },
      {
        id: "choose-export",
        title: "Choose Export",
        caption: "Select Export",
        anchor: {
          windowId: "doc-1",
          controlId: "item-export",
          signature: { role: "menuitem", label: "Export" },
        },
      },
      {
        id: "confirm-save",
        title: "Confirm Save",
        caption: "Save file",
        anchor: {
          windowId: "doc-1",
          controlId: "btn-confirm",
          signature: { role: "button", label: "Save" },
        },
      },
    ],
  };

  const baseControls: ObservedControl[] = [
    {
      windowId: "doc-1",
      controlId: "menu-file",
      role: "menuitem",
      label: "File",
      bounds: { x: 24, y: 18, width: 64, height: 32 },
    },
    {
      windowId: "doc-1",
      controlId: "item-export",
      role: "menuitem",
      label: "Export",
      bounds: { x: 40, y: 140, width: 140, height: 36 },
    },
    {
      windowId: "doc-1",
      controlId: "btn-confirm",
      role: "button",
      label: "Save",
      bounds: { x: 320, y: 240, width: 100, height: 44 },
    },
  ];

  test("steps forward, backward, jumps, and resets while projecting protocol-valid marks without injecting input", () => {
    const controller = new WalkthroughController(controllerDefinition);

    // Ensure no input injection methods exist on the Guide-only controller
    const protoKeys = Object.getOwnPropertyNames(
      Object.getPrototypeOf(controller),
    );
    expect(
      protoKeys.some((k) => /click|type|inject|key|mouse|act/i.test(k)),
    ).toBe(false);

    const initial = controller.getSnapshot();
    expect(initial.status).toBe("ready");
    expect(initial.stepIndex).toBe(0);
    expect(initial.canPrevious).toBe(false);
    expect(initial.canNext).toBe(true);
    expect(initial.visibleMarks).toHaveLength(0);

    // Feed observation frame -> step 1 becomes visible with valid protocol marks
    const s1 = controller.updateObservation({
      revision: 1,
      viewport: VIEWPORT,
      controls: baseControls,
    });
    expect(s1.status).toBe("visible");
    expect(s1.visibleMarks).toHaveLength(3);
    expect(s1.visibleMarks.every(isMark)).toBe(true);

    // Step forward -> step 2
    const s2 = controller.next();
    expect(s2.stepIndex).toBe(1);
    expect(s2.canPrevious).toBe(true);
    expect(s2.canNext).toBe(true);
    expect(s2.status).toBe("visible");
    expect(
      s2.visibleMarks.some((m) => m.kind === "step" && m.number === 2),
    ).toBe(true);

    // Step forward -> step 3 (last step, clamped)
    const s3 = controller.next();
    expect(s3.stepIndex).toBe(2);
    expect(s3.canNext).toBe(false);
    expect(controller.next().stepIndex).toBe(2);

    // Step backward -> step 2
    const back = controller.previous();
    expect(back.stepIndex).toBe(1);

    // Jump & reset
    expect(controller.goTo(2).stepIndex).toBe(2);
    expect(controller.reset().stepIndex).toBe(0);
    expect(controller.previous().stepIndex).toBe(0);
  });

  test("suspends active step marks when target becomes occluded or scrolled out and restores on next frame", () => {
    const controller = new WalkthroughController(controllerDefinition);
    controller.updateObservation({
      revision: 1,
      viewport: VIEWPORT,
      controls: baseControls,
    });
    controller.goTo(2); // "Confirm Save" at (320, 240)
    expect(controller.getSnapshot().status).toBe("visible");
    expect(controller.getSnapshot().visibleMarks).toHaveLength(3);

    // Target scrolls off-screen
    const out = controller.updateObservation({
      revision: 2,
      viewport: VIEWPORT,
      controls: [
        ...baseControls.slice(0, 2),
        {
          ...baseControls[2]!,
          bounds: { x: 320, y: 720, width: 100, height: 44 },
        },
      ],
    });
    expect(out.status).toBe("hidden-out-of-bounds");
    expect(out.visibleMarks).toHaveLength(0);

    // Target scrolls back into view at a new position -> marks re-anchor cleanly
    const back = controller.updateObservation({
      revision: 3,
      viewport: VIEWPORT,
      controls: [
        ...baseControls.slice(0, 2),
        {
          ...baseControls[2]!,
          bounds: { x: 320, y: 310, width: 100, height: 44 },
        },
      ],
    });
    expect(back.status).toBe("visible");
    expect(back.visibleMarks).toHaveLength(3);
    const ring = back.visibleMarks.find((m) => m.kind === "ring");
    expect(ring).toEqual({
      id: "confirm-save-ring",
      kind: "ring",
      x: 312,
      y: 302,
      width: 116,
      height: 60,
    });
  });
});
