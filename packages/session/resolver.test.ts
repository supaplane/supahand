import { describe, expect, test } from "bun:test";
import { isMark } from "../protocol/index";
import {
  buildMarksForResolution,
  resolveLocalPrompt,
  type ControlTarget,
} from "./resolver";

const practiceControls: ControlTarget[] = [
  {
    id: "search",
    name: "Search",
    role: "button",
    aliases: ["find", "lookup"],
    bounds: { x: 24, y: 20, width: 82, height: 44 },
  },
  {
    id: "save",
    name: "Save",
    role: "button",
    aliases: ["save notes", "store"],
    bounds: { x: 214, y: 20, width: 82, height: 44 },
  },
  {
    id: "password",
    name: "Password",
    role: "password",
    secure: true,
    bounds: { x: 110, y: 70, width: 100, height: 32 },
  },
];

describe("resolveLocalPrompt (Issue #12 + freeform Guide)", () => {
  test("resolves exact built-in app settings without false positives", () => {
    expect(resolveLocalPrompt("Please switch to LIGHT mode.")).toEqual({
      kind: "app",
      action: "light",
    });
    expect(resolveLocalPrompt("Open token plans")).toEqual({
      kind: "app",
      action: "models",
    });
    expect(resolveLocalPrompt("What can you do?")).toEqual({
      kind: "app",
      action: "help",
    });
    expect(resolveLocalPrompt("Tell me about dark mode.", practiceControls)).toEqual({
      kind: "prompt",
      text: "Tell me about dark mode.",
    });
    expect(resolveLocalPrompt("never mute the sound", practiceControls)).toEqual({
      kind: "prompt",
      text: "never mute the sound",
    });
  });

  test("resolves unique spoken/typed controls locally without inference", () => {
    const res = resolveLocalPrompt("Where is the save button?", practiceControls);
    expect(res.kind).toBe("target");
    if (res.kind === "target") {
      expect(res.target.id).toBe("save");
      expect(res.inferenceUsed).toBe(false);
      const marks = buildMarksForResolution(res, { width: 320, height: 116 });
      expect(marks.length).toBeGreaterThan(0);
      expect(marks.every(isMark)).toBe(true);
    }

    const arrow = resolveLocalPrompt("Point to Search", practiceControls);
    expect(arrow.kind).toBe("target");
    if (arrow.kind === "target") {
      expect(arrow.style).toBe("arrow");
      expect(arrow.target.id).toBe("search");
    }
  });

  test("disambiguates duplicate Save controls with numbered steps and follow-up pick", () => {
    const duplicates: ControlTarget[] = [
      { id: "save-top", name: "Save", role: "button", bounds: { x: 20, y: 20, width: 70, height: 32 } },
      { id: "save-bottom", name: "Save", role: "button", bounds: { x: 200, y: 20, width: 70, height: 32 } },
    ];
    const first = resolveLocalPrompt("Circle Save", duplicates);
    expect(first.kind).toBe("disambiguate");
    if (first.kind === "disambiguate") {
      expect(first.candidates).toHaveLength(2);
      expect(first.inferenceUsed).toBe(false);
      const stepMarks = buildMarksForResolution(first, { width: 320, height: 116 });
      expect(stepMarks).toHaveLength(2);
      expect(stepMarks.every(isMark)).toBe(true);

      const picked = resolveLocalPrompt("the second one", duplicates, first);
      expect(picked.kind).toBe("target");
      if (picked.kind === "target") {
        expect(picked.target.id).toBe("save-bottom");
        expect(picked.style).toBe("circle");
      }
    }
  });

  test("excludes secure/password/AXSecureTextField/PIN fields and avoids substring false matches", () => {
    const blocked = resolveLocalPrompt("Where is the password field?", practiceControls);
    expect(blocked).toEqual({
      kind: "secure-blocked",
      message: "Secure fields are hidden from Guide.",
      inferenceUsed: false,
    });

    const macPin: ControlTarget[] = [
      ...practiceControls,
      {
        id: "pin-input",
        name: "PIN",
        role: "AXSecureTextField",
        bounds: { x: 10, y: 10, width: 80, height: 28 },
      },
    ];
    expect(resolveLocalPrompt("Where is PIN?", macPin)).toEqual({
      kind: "secure-blocked",
      message: "Secure fields are hidden from Guide.",
      inferenceUsed: false,
    });

    // "arc" must NEVER falsely match "Search" by interior substring.
    expect(resolveLocalPrompt("Where is Arc?", practiceControls)).toEqual({
      kind: "prompt",
      text: "Where is Arc?",
    });

    // "stop" and "cancel" resolve locally without calling a model.
    expect(resolveLocalPrompt("cancel", practiceControls)).toEqual({
      kind: "app",
      action: "stop",
    });

    // Numeric disambiguation works past 5 (up to 16).
    const many = Array.from({ length: 8 }, (_, idx) => ({
      id: `save-${idx + 1}`,
      name: "Save",
      role: "button",
      bounds: { x: idx * 30, y: 20, width: 24, height: 24 },
    }));
    const ambig = resolveLocalPrompt("Circle Save", many);
    expect(ambig.kind).toBe("disambiguate");
    if (ambig.kind === "disambiguate") {
      const picked = resolveLocalPrompt("7", many, ambig);
      expect(picked.kind).toBe("target");
      if (picked.kind === "target") expect(picked.target.id).toBe("save-7");
    }
  });

  test("supports connecting two controls and short walkthroughs locally", () => {
    const connected = resolveLocalPrompt("Connect Search to Save", practiceControls);
    expect(connected.kind).toBe("connect");
    if (connected.kind === "connect") {
      expect(connected.from.id).toBe("search");
      expect(connected.to.id).toBe("save");
      const marks = buildMarksForResolution(connected, { width: 320, height: 116 });
      expect(marks.every(isMark)).toBe(true);
    }

    const walk = resolveLocalPrompt("Walk me through Search then Save", practiceControls);
    expect(walk.kind).toBe("walkthrough");
    if (walk.kind === "walkthrough") {
      expect(walk.targets.map((t) => t.id)).toEqual(["search", "save"]);
      const marks = buildMarksForResolution(walk, { width: 320, height: 116 });
      expect(marks.every(isMark)).toBe(true);
    }
  });

  test("passes open-ended freeform questions through to the model router", () => {
    const res = resolveLocalPrompt(
      "Explain how I should organise my notes before archiving them",
      practiceControls,
    );
    expect(res).toEqual({
      kind: "prompt",
      text: "Explain how I should organise my notes before archiving them",
    });
  });
});
