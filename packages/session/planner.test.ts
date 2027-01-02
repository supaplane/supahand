import { describe, expect, test } from "bun:test";
import {
  buildCompactControlContext,
  diffControlTree,
  planGuidanceTurn,
} from "./planner";
import type { ControlTarget } from "./resolver";

const controls: ControlTarget[] = [
  {
    id: "search",
    name: "Search",
    role: "button",
    bounds: { x: 24, y: 20, width: 82, height: 44 },
  },
  {
    id: "save",
    name: "Save",
    role: "button",
    bounds: { x: 214, y: 20, width: 82, height: 44 },
  },
  {
    id: "secret",
    name: "Password",
    role: "password",
    secure: true,
    bounds: { x: 100, y: 70, width: 100, height: 30 },
  },
];

const windowBounds = { x: 0, y: 0, width: 1280, height: 800 };

describe("planGuidanceTurn (low-latency hybrid AX-first planner)", () => {
  test("resolves direct control queries at tier 0 with zero model and zero screenshot", () => {
    const plan = planGuidanceTurn({
      rawPrompt: "Where is the save button?",
      controls,
      windowBounds,
    });
    expect(plan.tier).toBe("tier0-local-deterministic");
    expect(plan.needsModel).toBe(false);
    expect(plan.needsScreenshot).toBe(false);
    expect(plan.estimatedPayloadTokens).toBe(0);
  });

  test("routes semantic freeform prompts through compact AX text without taking a screenshot", () => {
    const plan = planGuidanceTurn({
      rawPrompt: "Explain which button keeps my changes before I close this note",
      controls,
      windowBounds,
      previousControls: controls,
    });
    expect(plan.tier).toBe("tier1-ax-text-only");
    expect(plan.needsModel).toBe(true);
    expect(plan.needsScreenshot).toBe(false);
    if (plan.tier === "tier1-ax-text-only") {
      expect(plan.treeDiff.changed).toBe(false);
      expect(plan.indexedControls.map((c) => c.id)).toEqual(["search", "save"]);
      expect(plan.compactContext).not.toContain("Password");
      expect(plan.estimatedPayloadTokens).toBeLessThan(150);
    }

    // Scale conversion to 0..1000 matches grid-scale models (Gemini / Qwen / local).
    const scaled = planGuidanceTurn({
      rawPrompt: "Explain which button keeps my changes",
      controls,
      windowBounds: { x: 0, y: 0, width: 320, height: 116 },
      coordinateScale: "0..1000",
    });
    expect(scaled.tier).toBe("tier1-ax-text-only");
    if (scaled.tier === "tier1-ax-text-only") {
      const parsed = JSON.parse(scaled.compactContext);
      expect(parsed.coordinateScale).toBe("0..1000");
      expect(parsed.controls[1].x).toBe(Math.round((214 / 320) * 1000));
    }

    // Honest unavailable response when capture is not connected.
    const noCap = planGuidanceTurn({
      rawPrompt: "What colour is this icon?",
      controls,
      windowBounds,
      captureAvailable: false,
    });
    expect(noCap.tier).toBe("tier2-capture-unavailable");
    expect(noCap.needsModel).toBe(false);
  });

  test("escalates to a bounded coarse crop only when visual details or opaque canvases require pixels", () => {
    const visual = planGuidanceTurn({
      rawPrompt: "What colour is the icon next to the chart?",
      controls,
      windowBounds,
    });
    expect(visual.tier).toBe("tier2-selective-crop");
    expect(visual.needsScreenshot).toBe(true);
    if (visual.tier === "tier2-selective-crop") {
      expect(visual.crop.mode).toBe("coarse");
      expect(visual.crop.maxEdgePx).toBe(768);
      expect(visual.crop.requiresConsent).toBe(true);
    }

    const opaque = planGuidanceTurn({
      rawPrompt: "Point out the brush tool on this canvas",
      controls: [],
      windowBounds,
      surfaceOpaque: true,
      focusRegion: { x: 10, y: 10, width: 400, height: 300 },
    });
    expect(opaque.tier).toBe("tier2-selective-crop");
    if (opaque.tier === "tier2-selective-crop") {
      expect(opaque.crop.mode).toBe("fine");
      expect(opaque.crop.rect).toEqual({ x: 10, y: 10, width: 400, height: 300 });
    }
  });

  test("clamps out-of-window focus crops strictly to window bounds and masks secure fields", () => {
    const plan = planGuidanceTurn({
      rawPrompt: "Look at the diagram here",
      controls,
      windowBounds: { x: 100, y: 100, width: 500, height: 400 },
      focusRegion: { x: 0, y: 0, width: 9999, height: 9999 },
    });
    expect(plan.tier).toBe("tier2-selective-crop");
    if (plan.tier === "tier2-selective-crop") {
      expect(plan.crop.rect).toEqual({ x: 100, y: 100, width: 500, height: 400 });
    }
    const ctx = buildCompactControlContext(controls);
    expect(ctx.indexedControls).toHaveLength(2);
    expect(ctx.compactContext).not.toContain("Password");
  });

  test("diffs AX control trees accurately for added, removed, and moved controls", () => {
    const updated: ControlTarget[] = [
      { ...controls[0]!, bounds: { x: 40, y: 20, width: 82, height: 44 } },
      { id: "export", name: "Export", role: "button", bounds: { x: 300, y: 20, width: 80, height: 44 } },
    ];
    const diff = diffControlTree(controls, updated);
    expect(diff.changed).toBe(true);
    expect(diff.added).toEqual(["export"]);
    expect(diff.removed).toEqual(["save"]);
    expect(diff.moved).toEqual(["search"]);
  });
});
