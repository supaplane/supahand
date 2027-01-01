import { expect, test } from "bun:test";
import { parseCommand } from "./commands";

test("typed and spoken settings commands share whole-phrase matching", () => {
  expect(parseCommand("  Please switch to LIGHT mode. ")).toEqual({
    kind: "light",
  });
  expect(parseCommand("What can you do?")).toEqual({ kind: "help" });
  expect(parseCommand("Mute the clap sound!")).toEqual({ kind: "mute" });
  expect(parseCommand("Open voice settings")).toEqual({ kind: "voice" });
  expect(parseCommand("Open token plans")).toEqual({ kind: "models" });
  expect(parseCommand("Minimize Guide")).toEqual({ kind: "fold" });
  expect(parseCommand("Stop")).toEqual({ kind: "stop" });
  expect(parseCommand("Cancel")).toEqual({ kind: "stop" });
});

test("empty input does nothing and freeform prompts never trigger accidental settings", () => {
  expect(parseCommand("")).toBeNull();
  expect(parseCommand("   ")).toBeNull();
  for (const text of [
    "never mute the sound",
    "delete all files",
    "Tell me about dark mode.",
    "Explain what these buttons do",
    "Where is Arc?",
  ]) {
    expect(parseCommand(text)).toEqual({ kind: "prompt", text });
  }
});

test("practice and natural-language control queries resolve locally without inference", () => {
  expect(parseCommand("practice")?.kind).toBe("ink");
  const circle = parseCommand("Circle the save button.");
  expect(circle?.kind).toBe("target");
  if (circle?.kind === "target") {
    expect(circle.style).toBe("circle");
    expect(circle.target.id).toBe("save");
  }
  const where = parseCommand("Where is the save button?");
  expect(where?.kind).toBe("target");
  if (where?.kind === "target") {
    expect(where.style).toBe("show");
    expect(where.target.id).toBe("save");
  }
  const arrow = parseCommand("Point to Search");
  expect(arrow?.kind).toBe("target");
  if (arrow?.kind === "target") {
    expect(arrow.style).toBe("arrow");
    expect(arrow.target.id).toBe("search");
  }
  expect(parseCommand("Connect Search to Save")?.kind).toBe("connect");
  expect(parseCommand("Walk me through Search then Save")?.kind).toBe(
    "walkthrough",
  );
});
