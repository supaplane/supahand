import { expect, test } from "bun:test";
import { parseCommand } from "./commands";
test("typed and spoken commands share whole-phrase matching", () => {
  expect(parseCommand("  Please switch to LIGHT mode. ")).toEqual({
    kind: "light",
  });
  expect(parseCommand("What can you do?")).toEqual({ kind: "help" });
  expect(parseCommand("Mute the clap sound!")).toEqual({ kind: "mute" });
  expect(parseCommand("Open voice settings")).toEqual({ kind: "voice" });
  expect(parseCommand("Minimize Guide")).toEqual({ kind: "fold" });
});
test("empty and unrelated speech never trigger commands", () => {
  for (const text of [
    "",
    "  ",
    "search",
    "draw",
    "never mute the sound",
    "delete all files",
    "Tell me about dark mode.",
    "quit",
  ])
    expect(parseCommand(text)).toBeNull();
});
test("practice commands require an explicit request", () => {
  expect(parseCommand("practice")?.kind).toBe("ink");
  expect(parseCommand("Circle the save button.")).toEqual({
    kind: "ink",
    text: "circle save",
  });
});
