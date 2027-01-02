import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import type { Mark } from "../protocol";
import { Ink, LayeredInkStore, WalkthroughController } from "./index";
import { ManualInkToolbar, WalkthroughControls } from "./toolbar";

function render(marks: Mark[]): string {
  return renderToStaticMarkup(<Ink marks={marks} />);
}

describe("Ink", () => {
  test("renders an absolute, full-size, logical-pixel, pointer- and focus-transparent SVG", () => {
    const html = render([]);
    expect(html).toContain("<svg");
    expect(html).toContain('width="100%"');
    expect(html).toContain('height="100%"');
    expect(html).toContain("position:absolute");
    expect(html).toContain("inset:0");
    expect(html).toContain("pointer-events:none");
    expect(html).toContain('pointer-events="none"');
    expect(html).toContain("user-select:none");
    expect(html).toContain('aria-hidden="true"');
    expect(html).toContain('focusable="false"');
    expect(html).not.toContain("viewBox");
    expect(html).not.toContain("tabindex");
    expect(html).not.toContain("tabIndex");
  });

  test("renders ring from top-left bounds centred as an ellipse in Fold accent", () => {
    const html = render([
      { id: "r1", kind: "ring", x: 100, y: 40, width: 120, height: 60 },
    ]);
    expect(html).toContain('data-mark-id="r1"');
    expect(html).toContain('data-mark-kind="ring"');
    expect(html).toContain("<ellipse");
    expect(html).toContain('cx="160"');
    expect(html).toContain('cy="70"');
    expect(html).toContain('rx="60"');
    expect(html).toContain('ry="30"');
    expect(html).toContain('fill="none"');
    expect(html).toContain('stroke="var(--fold-accent, #e8b33d)"');
  });

  test("renders box from top-left bounds as a rounded rectangle in Fold accent", () => {
    const html = render([
      { id: "b1", kind: "box", x: 20, y: 30, width: 140, height: 50 },
    ]);
    expect(html).toContain('data-mark-id="b1"');
    expect(html).toContain('data-mark-kind="box"');
    expect(html).toContain("<rect");
    expect(html).toContain('x="20"');
    expect(html).toContain('y="30"');
    expect(html).toContain('width="140"');
    expect(html).toContain('height="50"');
    expect(html).toContain('fill="none"');
    expect(html).toContain('stroke="var(--fold-accent, #e8b33d)"');
  });

  test("renders label centred at (x, y) with pill background and escaped text", () => {
    const html = render([
      { id: "l1", kind: "label", x: 250, y: 180, text: "Save & close" },
    ]);
    expect(html).toContain('data-mark-id="l1"');
    expect(html).toContain('data-mark-kind="label"');
    expect(html).toContain('x="250"');
    expect(html).toContain('y="180"');
    expect(html).toContain('text-anchor="middle"');
    expect(html).toContain('dominant-baseline="central"');
    expect(html).toContain("Save &amp; close");

    // Verify pill rect is centred on (250, 180)
    const rectMatch = html.match(
      /<rect[^>]*x="([^"]+)"[^>]*y="([^"]+)"[^>]*width="([^"]+)"[^>]*height="([^"]+)"/,
    );
    expect(rectMatch).not.toBeNull();
    const rx = Number(rectMatch![1]);
    const ry = Number(rectMatch![2]);
    const rw = Number(rectMatch![3]);
    const rh = Number(rectMatch![4]);
    expect(rx + rw / 2).toBeCloseTo(250, 5);
    expect(ry + rh / 2).toBeCloseTo(180, 5);
  });

  test("renders step badge centred at (x, y) with Fold accent and accessible text colour", () => {
    const html = render([{ id: "s1", kind: "step", x: 310, y: 95, number: 2 }]);
    expect(html).toContain('data-mark-id="s1"');
    expect(html).toContain('data-mark-kind="step"');
    expect(html).toContain("<circle");
    expect(html).toContain('cx="310"');
    expect(html).toContain('cy="95"');
    expect(html).toContain('fill="var(--fold-accent, #e8b33d)"');
    expect(html).toContain('fill="var(--fold-text-on-accent, #0a0a0a)"');
    expect(html).toContain(">2</text>");
  });

  test("renders smooth curved 3-point arrow with quadratic Bézier shaft and aligned arrowhead", () => {
    const html = render([
      {
        id: "a1",
        kind: "arrow",
        points: [
          { x: 100, y: 200 },
          { x: 200, y: 200 },
          { x: 200, y: 100 },
        ],
      },
    ]);
    expect(html).toContain('data-mark-id="a1"');
    expect(html).toContain('data-mark-kind="arrow"');
    // Shaft uses smooth quadratic Bézier through control point (200, 200) to tip (200, 100)
    expect(html).toContain('d="M 100 200 Q 200 200 200 100"');

    // Arrowhead arrives vertically upward (from y=200 to y=100), so wings flare downward symmetrically around x=200
    const paths = [...html.matchAll(/<path[^>]*d="([^"]+)"/g)].map(
      (m) => m[1]!,
    );
    expect(paths).toHaveLength(2);
    const head = paths[1]!;
    const coords = head.match(/-?\d+(?:\.\d+)?/g)!.map(Number);
    expect(coords).toHaveLength(6);
    const [w1x, w1y, tipX, tipY, w2x, w2y] = coords as [
      number,
      number,
      number,
      number,
      number,
      number,
    ];
    expect(tipX).toBe(200);
    expect(tipY).toBe(100);
    expect(Math.min(w1x, w2x)).toBeCloseTo(194, 1);
    expect(Math.max(w1x, w2x)).toBeCloseTo(206, 1);
    expect(w1y).toBeCloseTo(110.39, 1);
    expect(w2y).toBeCloseTo(110.39, 1);
  });

  test("renders 2-point straight arrow and multi-point smooth path", () => {
    const html = render([
      {
        id: "a2",
        kind: "arrow",
        points: [
          { x: 10, y: 20 },
          { x: 110, y: 20 },
        ],
      },
      {
        id: "p1",
        kind: "path",
        points: [
          { x: 0, y: 0 },
          { x: 40, y: 20 },
          { x: 80, y: 0 },
          { x: 120, y: 20 },
        ],
      },
    ]);
    expect(html).toContain('d="M 10 20 L 110 20"');
    expect(html).toContain('d="M 0 0 Q 40 20 60 10 Q 80 0 120 20"');
  });

  test("renders highlighter as a broad translucent stroke in Fold accent", () => {
    const html = render([
      {
        id: "h1",
        kind: "highlighter",
        points: [
          { x: 40, y: 80 },
          { x: 160, y: 80 },
        ],
      },
    ]);
    expect(html).toContain('data-mark-id="h1"');
    expect(html).toContain('data-mark-kind="highlighter"');
    expect(html).toContain('d="M 40 80 L 160 80"');
    expect(html).toContain('stroke="var(--fold-accent, #e8b33d)"');
    expect(html).toContain('stroke-width="18"');
    expect(html).toContain('stroke-opacity="0.32"');
  });

  test("renders all mark kinds together and handles degenerate inputs without NaN", () => {
    const html = render([
      { id: "ring-zero", kind: "ring", x: 10, y: 10, width: 0, height: 10 },
      { id: "box-zero", kind: "box", x: 10, y: 10, width: 10, height: 0 },
      { id: "arrow-short", kind: "arrow", points: [{ x: 5, y: 5 }] },
      {
        id: "arrow-same",
        kind: "arrow",
        points: [
          { x: 5, y: 5 },
          { x: 5, y: 5 },
        ],
      },
      { id: "path-empty", kind: "path", points: [] },
      { id: "label-blank", kind: "label", x: 10, y: 10, text: "   " },
      { id: "step-wide", kind: "step", x: 50, y: 50, number: 123 },
    ]);
    expect(html).not.toContain("NaN");
    expect(html).not.toContain('data-mark-id="ring-zero"');
    expect(html).not.toContain('data-mark-id="box-zero"');
    expect(html).not.toContain('data-mark-id="arrow-short"');
    expect(html).not.toContain('data-mark-id="path-empty"');
    expect(html).not.toContain('data-mark-id="label-blank"');
    expect(html).toContain('data-mark-id="step-wide"');
    expect(html).toContain(">123</text>");
  });

  test("renders separated assistant and user ink layers with Fold semantic colour tokens", () => {
    const store = new LayeredInkStore();
    store.setAssistantMarks([
      { id: "guide-ring", kind: "ring", x: 10, y: 10, width: 80, height: 40 },
    ]);
    store.setColour("settled");
    store.beginStroke({ x: 20, y: 80, pressure: 0.5 }, { now: 1 });
    store.extendStroke({ x: 80, y: 90, pressure: 0.5 });
    store.finishStroke({ dryImmediately: true });

    store.setColour("strike");
    store.stampStep({ x: 120, y: 80 }, { now: 2 });

    store.setColour("paper");
    store.addCaption({ x: 200, y: 80 }, "Check & confirm", { now: 3 });

    // In-progress wet stroke
    store.setColour("signal");
    store.beginStroke({ x: 30, y: 120, pressure: 0.8 }, { now: 4 });
    store.extendStroke({ x: 90, y: 120, pressure: 0.8 });

    const snap = store.getSnapshot();
    const html = renderToStaticMarkup(
      <Ink
        marks={snap.assistantMarks}
        userMarks={snap.userMarks}
        activeStroke={snap.activeStroke}
      />,
    );

    expect(html).toContain('data-ink-layer="assistant"');
    expect(html).toContain('data-ink-layer="user"');
    expect(html).toContain('data-mark-id="guide-ring"');
    expect(html).toContain('data-ink-colour="settled"');
    expect(html).toContain('stroke="var(--ink-color-settled)"');
    expect(html).toContain('stroke-opacity="var(--ink-dry-opacity)"');
    expect(html).toContain('data-ink-colour="strike"');
    expect(html).toContain('fill="var(--ink-color-strike)"');
    expect(html).toContain('fill="var(--ink-text-on-strike)"');
    expect(html).toContain('data-mark-kind="caption"');
    expect(html).toContain('stroke="var(--ink-color)"');
    expect(html).toContain("Check &amp; confirm");
    expect(html).toContain('data-ink-state="wet"');
    expect(html).toContain('stroke="var(--ink-color-signal)"');
    expect(html).toContain('stroke-opacity="var(--ink-wet-opacity)"');
  });

  test("renders accessible Fold manual ink toolbar and walkthrough controls", () => {
    const store = new LayeredInkStore();
    store.setTool("pen");
    store.setColour("signal");
    store.stampStep({ x: 40, y: 40 }, { now: 1 });
    store.setAssistantMarks([
      { id: "g1", kind: "ring", x: 10, y: 10, width: 60, height: 40 },
    ]);

    const toolbarHtml = renderToStaticMarkup(
      <ManualInkToolbar
        snapshot={store.getSnapshot()}
        onSelectTool={() => {}}
        onSelectColour={() => {}}
        onUndoUser={() => {}}
        onClearUser={() => {}}
        onUndoAssistant={() => {}}
        onClearAssistant={() => {}}
      />,
    );

    expect(toolbarHtml).toContain('role="toolbar"');
    expect(toolbarHtml).toContain('aria-label="Manual ink tools"');
    expect(toolbarHtml).toContain('role="radiogroup"');
    expect(toolbarHtml).toContain('aria-label="Ink colour"');
    expect(toolbarHtml).toContain('aria-checked="true"');
    expect(toolbarHtml).toContain("Clear my ink");
    expect(toolbarHtml).toContain("Clear Guide");
    expect(toolbarHtml).toContain("My ink: 1 · Guide ink: 1");

    const walkthrough = new WalkthroughController({
      id: "wt-1",
      title: "Save note",
      steps: [
        {
          id: "step-1",
          title: "Click Save",
          caption: "Save",
          anchor: {
            windowId: "win-1",
            controlId: "save",
            signature: { role: "button", label: "Save" },
          },
        },
        {
          id: "step-2",
          title: "Confirm",
          caption: "Done",
          anchor: {
            windowId: "win-1",
            controlId: "done",
            signature: { role: "button", label: "Done" },
          },
        },
      ],
    });
    walkthrough.updateObservation({
      revision: 1,
      viewport: { x: 0, y: 0, width: 640, height: 480 },
      controls: [
        {
          windowId: "win-1",
          controlId: "save",
          role: "button",
          label: "Save",
          bounds: { x: 100, y: 100, width: 96, height: 44 },
        },
      ],
    });

    const controlsHtml = renderToStaticMarkup(
      <WalkthroughControls
        snapshot={walkthrough.getSnapshot()}
        onPrevious={() => {}}
        onNext={() => {}}
        onReset={() => {}}
      />,
    );
    expect(controlsHtml).toContain('aria-label="Walkthrough: Save note"');
    expect(controlsHtml).toContain("Step 1 of 2");
    expect(controlsHtml).toContain("Previous");
    expect(controlsHtml).toContain("Next");
  });
});
