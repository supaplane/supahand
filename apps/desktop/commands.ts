import {
  resolveLocalPrompt,
  type ControlTarget,
  type DisambiguationState,
  type DrawStyle,
} from "../../packages/session/resolver";

export type GuideCommand =
  | {
      kind:
        | "light"
        | "dark"
        | "fold"
        | "options"
        | "voice"
        | "models"
        | "help"
        | "mute"
        | "unmute"
        | "stop";
    }
  | { kind: "ink"; text: string }
  | { kind: "target"; style: DrawStyle; target: ControlTarget; explanation: string }
  | { kind: "connect"; from: ControlTarget; to: ControlTarget; explanation: string }
  | { kind: "walkthrough"; targets: readonly ControlTarget[]; explanation: string }
  | {
      kind: "disambiguate";
      style: DrawStyle;
      query: string;
      candidates: readonly ControlTarget[];
      prompt: string;
    }
  | { kind: "secure-blocked"; message: string }
  | { kind: "prompt"; text: string };

export const practiceTargets: ControlTarget[] = [
  {
    id: "search",
    name: "Search",
    role: "button",
    aliases: ["find", "search notes", "search bar"],
    bounds: { x: 24, y: 20, width: 82, height: 44 },
  },
  {
    id: "save",
    name: "Save",
    role: "button",
    aliases: ["save note", "save notes"],
    bounds: { x: 214, y: 20, width: 82, height: 44 },
  },
];

export function parseCommand(
  raw: string,
  controls: readonly ControlTarget[] = practiceTargets,
  pending?: DisambiguationState | null,
): GuideCommand | null {
  const resolved = resolveLocalPrompt(raw, controls, pending);
  switch (resolved.kind) {
    case "empty":
      return null;
    case "app":
      if (resolved.action === "practice") {
        return { kind: "ink", text: "Circle Save" };
      }
      if (resolved.action === "clear" || resolved.action === "undo") {
        return { kind: "ink", text: resolved.action };
      }
      return { kind: resolved.action };
    case "target":
      return {
        kind: "target",
        style: resolved.style,
        target: resolved.target,
        explanation: resolved.explanation,
      };
    case "connect":
      return {
        kind: "connect",
        from: resolved.from,
        to: resolved.to,
        explanation: resolved.explanation,
      };
    case "walkthrough":
      return {
        kind: "walkthrough",
        targets: resolved.targets,
        explanation: resolved.explanation,
      };
    case "disambiguate":
      return {
        kind: "disambiguate",
        style: resolved.style,
        query: resolved.query,
        candidates: resolved.candidates,
        prompt: resolved.prompt,
      };
    case "secure-blocked":
      return { kind: "secure-blocked", message: resolved.message };
    case "prompt":
      return { kind: "prompt", text: resolved.text };
  }
}
