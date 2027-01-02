import { MAX_COORDINATE, type Mark } from "../protocol/index";

export type Rect = { x: number; y: number; width: number; height: number };

export type ControlTarget = {
  id: string;
  name: string;
  role?: string;
  aliases?: readonly string[];
  bounds: Rect;
  secure?: boolean;
};

export type DrawStyle =
  | "circle"
  | "box"
  | "highlight"
  | "label"
  | "arrow"
  | "step"
  | "path"
  | "show";

export type AppAction =
  | "light"
  | "dark"
  | "fold"
  | "options"
  | "voice"
  | "models"
  | "help"
  | "mute"
  | "unmute"
  | "clear"
  | "undo"
  | "practice"
  | "stop";

export type DisambiguationState = {
  style: DrawStyle;
  query: string;
  candidates: readonly ControlTarget[];
};

export type LocalResolution =
  | { kind: "empty" }
  | { kind: "app"; action: AppAction }
  | {
      kind: "target";
      style: DrawStyle;
      target: ControlTarget;
      explanation: string;
      inferenceUsed: false;
    }
  | {
      kind: "connect";
      from: ControlTarget;
      to: ControlTarget;
      explanation: string;
      inferenceUsed: false;
    }
  | {
      kind: "walkthrough";
      targets: readonly ControlTarget[];
      explanation: string;
      inferenceUsed: false;
    }
  | {
      kind: "disambiguate";
      style: DrawStyle;
      query: string;
      candidates: readonly ControlTarget[];
      prompt: string;
      inferenceUsed: false;
    }
  | {
      kind: "secure-blocked";
      message: string;
      inferenceUsed: false;
    }
  | {
      kind: "prompt";
      text: string;
    };

// Match complete app-control phrases only so conversational prompts like
// "Tell me about dark mode" or "never mute the sound" never trigger settings.
const appAliases: Record<AppAction, RegExp> = {
  stop: /^(?:stop|cancel|abort|never\s*mind)$/,
  light: /^(?:switch to |use |enable )?light (?:mode|theme)$/,
  dark: /^(?:switch to |use |enable )?dark (?:mode|theme)$/,
  fold: /^(?:minimi[sz]e|fold|hide)(?: guide| supahand| the bar)?$/,
  options: /^(?:open |show )?(?:options|settings|menu)$/,
  voice: /^(?:open |show )?(?:voice|microphone|mic)(?: settings| setup)?$/,
  models:
    /^(?:open |show |connect |switch |choose )?(?:models?|providers?|token plans?|plans?|ai settings?)$/,
  help: /^(?:help|commands|show commands|examples|what can you do)$/,
  mute: /^(?:mute|disable|turn off)(?: the)? (?:clap|sound|clap sound)$/,
  unmute: /^(?:unmute|enable|turn on)(?: the)? (?:clap|sound|clap sound)$/,
  clear: /^clear(?: ink| marks| screen)?$/,
  undo: /^undo(?: ink| mark| last)?$/,
  practice: /^(?:open |start |show )?practice(?: mode| window)?$/,
};

const ordinals: Record<string, number> = {
  one: 1,
  first: 1,
  "1st": 1,
  two: 2,
  second: 2,
  "2nd": 2,
  three: 3,
  third: 3,
  "3rd": 3,
  four: 4,
  fourth: 4,
  "4th": 4,
  five: 5,
  fifth: 5,
  "5th": 5,
};

const SECURE_ROLE_PATTERN =
  /(?:password|secure[-_\s]?text|axsecuretextfield|secret|passcode)/i;
const SECURE_NAME_PATTERN = /\b(?:password|passcode|pin|secret key|api key)\b/i;

export function isSecureControl(control: ControlTarget): boolean {
  if (control.secure) return true;
  if (control.role && SECURE_ROLE_PATTERN.test(control.role)) return true;
  if (SECURE_NAME_PATTERN.test(control.name)) return true;
  return false;
}

function normalise(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[?.!,]+$/g, "")
    .replace(/\s+/g, " ")
    .replace(/^(?:please|hey guide|ok guide|guide)[,:]?\s+/, "");
}

function controlNames(control: ControlTarget): string[] {
  const values = [control.name, ...(control.aliases ?? [])];
  return values.map((v) => v.trim().toLowerCase()).filter((v) => v.length > 0);
}

function cleanTargetPhrase(phrase: string): string {
  return phrase
    .trim()
    .toLowerCase()
    .replace(/^(?:the|a|an|my|this)\s+/, "")
    .replace(/\s+(?:button|control|field|input|link|icon|menu|tab|option)$/, "")
    .trim();
}

function parseChoiceIndex(token: string, max: number): number | null {
  const cleaned = token
    .replace(/^(?:option|choice|number|#)\s*/, "")
    .replace(/^the\s+/, "")
    .replace(/\s+one$/, "")
    .trim();
  if (/^\d+$/.test(cleaned)) {
    const parsed = Number.parseInt(cleaned, 10);
    return parsed >= 1 && parsed <= max ? parsed : null;
  }
  const word = ordinals[cleaned];
  return word !== undefined && word >= 1 && word <= max ? word : null;
}

function matchesWholeOrPrefix(candidateName: string, query: string): boolean {
  if (candidateName === query) return true;
  const words = candidateName.split(/[\s/_-]+/).filter(Boolean);
  const queryWords = query.split(/[\s/_-]+/).filter(Boolean);
  if (queryWords.length === 1) {
    const q = queryWords[0]!;
    return words.some((w) => w === q || (q.length >= 3 && w.startsWith(q)));
  }
  return queryWords.every((qw) =>
    words.some((w) => w === qw || (qw.length >= 3 && w.startsWith(qw))),
  );
}

function matchControls(
  phrase: string,
  controls: readonly ControlTarget[],
): { visible: ControlTarget[]; secureHit: boolean } {
  const cleaned = cleanTargetPhrase(phrase);
  if (!cleaned) return { visible: [], secureHit: false };

  const visibleExact: ControlTarget[] = [];
  const visiblePrefix: ControlTarget[] = [];
  let secureHit = false;

  for (const control of controls) {
    const names = controlNames(control);
    const exact = names.some((n) => n === cleaned);
    const prefix =
      !exact && names.some((n) => matchesWholeOrPrefix(n, cleaned));
    if (exact || prefix) {
      if (isSecureControl(control)) {
        secureHit = true;
      } else if (exact) {
        visibleExact.push(control);
      } else {
        visiblePrefix.push(control);
      }
    }
  }

  return {
    visible: visibleExact.length > 0 ? visibleExact : visiblePrefix,
    secureHit,
  };
}

function describeSingle(style: DrawStyle, name: string): string {
  switch (style) {
    case "arrow":
      return `The arrow points to ${name}.`;
    case "box":
      return `Boxed ${name}.`;
    case "highlight":
      return `Highlighted ${name}.`;
    case "step":
      return `Marked ${name} as step 1.`;
    case "label":
      return `Labelled ${name}.`;
    case "path":
      return `Drew a path to ${name}.`;
    default:
      return `Click ${name} through the circle.`;
  }
}

function parseStyleAndQuery(
  input: string,
): { style: DrawStyle; query: string } | null {
  const explicit =
    /^(circle|ring|box|frame|highlight|label|arrow|step|path|show|point(?: to| at| out)?|find|locate)\s+(?:me\s+)?(?:to\s+|at\s+|around\s+|out\s+)?(.+)$/.exec(
      input,
    );
  if (explicit) {
    const rawVerb = explicit[1]!;
    const query = explicit[2]!;
    const styleMap: Record<string, DrawStyle> = {
      circle: "circle",
      ring: "circle",
      box: "box",
      frame: "box",
      highlight: "highlight",
      label: "label",
      arrow: "arrow",
      step: "step",
      path: "path",
      show: "show",
      point: "arrow",
      "point to": "arrow",
      "point at": "arrow",
      "point out": "show",
      find: "show",
      locate: "show",
    };
    return { style: styleMap[rawVerb] ?? "show", query };
  }

  const question =
    /^(?:where(?:'s| is| can i find| do i)|how do i|can you (?:show|point out|find|highlight|circle|box)(?: me)?|show me where(?: to)?)\s+(.+)$/.exec(
      input,
    );
  if (question) {
    const query = question[1]!.replace(/\s+(?:here|now|lives?|is)$/, "");
    return { style: "show", query };
  }

  return null;
}

export function resolveLocalPrompt(
  raw: string,
  controls: readonly ControlTarget[] = [],
  pending?: DisambiguationState | null,
): LocalResolution {
  const trimmed = raw.trim();
  if (!trimmed) return { kind: "empty" };
  const input = normalise(trimmed);
  if (!input) return { kind: "empty" };

  // 1. Pending duplicate-control disambiguation ("1", "2", ..., "16", "the second one")
  if (pending && pending.candidates.length > 0) {
    const index = parseChoiceIndex(input, pending.candidates.length);
    if (index !== null) {
      const target = pending.candidates[index - 1]!;
      return {
        kind: "target",
        style: pending.style,
        target,
        explanation: describeSingle(pending.style, target.name),
        inferenceUsed: false,
      };
    }
  }

  // 2. Exact built-in app actions (zero inference)
  for (const [action, pattern] of Object.entries(appAliases)) {
    if (pattern.test(input)) {
      return { kind: "app", action: action as AppAction };
    }
  }

  if (controls.length === 0) {
    return { kind: "prompt", text: trimmed };
  }

  // 3. Connect two visible controls ("connect search to save", "arrow from search to save")
  const connectMatch =
    /^(?:connect|link|draw (?:an? )?(?:arrow|line|path) from|arrow from)\s+(.+?)\s+(?:to|and|with)\s+(.+)$/.exec(
      input,
    );
  if (connectMatch) {
    const fromHits = matchControls(connectMatch[1]!, controls);
    const toHits = matchControls(connectMatch[2]!, controls);
    if (fromHits.secureHit || toHits.secureHit) {
      return {
        kind: "secure-blocked",
        message: "Secure fields are hidden from Guide.",
        inferenceUsed: false,
      };
    }
    if (fromHits.visible.length === 1 && toHits.visible.length === 1) {
      const from = fromHits.visible[0]!;
      const to = toHits.visible[0]!;
      if (from.id !== to.id) {
        return {
          kind: "connect",
          from,
          to,
          explanation: `Connected ${from.name} to ${to.name}.`,
          inferenceUsed: false,
        };
      }
    }
  }

  // 4. Short multi-step walkthrough ("walk me through search then save")
  const walkMatch =
    /^(?:walk(?: me)? through|step through|steps? for)\s+(.+?)\s+(?:then|and then|to)\s+(.+)$/.exec(
      input,
    );
  if (walkMatch) {
    const first = matchControls(walkMatch[1]!, controls);
    const second = matchControls(walkMatch[2]!, controls);
    if (first.secureHit || second.secureHit) {
      return {
        kind: "secure-blocked",
        message: "Secure fields are hidden from Guide.",
        inferenceUsed: false,
      };
    }
    if (first.visible.length === 1 && second.visible.length === 1) {
      const targets = [first.visible[0]!, second.visible[0]!];
      return {
        kind: "walkthrough",
        targets,
        explanation: `Step 1: ${targets[0]!.name}. Step 2: ${targets[1]!.name}.`,
        inferenceUsed: false,
      };
    }
  }

  // 5. Single-target natural-language or styled query
  const parsed = parseStyleAndQuery(input);
  if (parsed) {
    const { visible, secureHit } = matchControls(parsed.query, controls);
    if (secureHit && visible.length === 0) {
      return {
        kind: "secure-blocked",
        message: "Secure fields are hidden from Guide.",
        inferenceUsed: false,
      };
    }
    if (visible.length === 1) {
      const target = visible[0]!;
      return {
        kind: "target",
        style: parsed.style,
        target,
        explanation: describeSingle(parsed.style, target.name),
        inferenceUsed: false,
      };
    }
    if (visible.length > 1) {
      const label = visible[0]!.name;
      return {
        kind: "disambiguate",
        style: parsed.style,
        query: parsed.query,
        candidates: visible.slice(0, 16),
        prompt: `Found ${Math.min(visible.length, 16)} “${label}” controls. Reply 1–${Math.min(visible.length, 16)} to choose.`,
        inferenceUsed: false,
      };
    }
  }

  // 6. Freeform prompt: hand off to the configured model or token plan
  return { kind: "prompt", text: trimmed };
}

function clampCoord(value: number, max = MAX_COORDINATE): number {
  return Math.max(0, Math.min(max, Math.round(value * 100) / 100));
}

export function buildMarksForResolution(
  resolution: Extract<
    LocalResolution,
    { kind: "target" | "connect" | "walkthrough" | "disambiguate" }
  >,
  surface: { width: number; height: number },
): Mark[] {
  const maxX = Math.min(surface.width, MAX_COORDINATE);
  const maxY = Math.min(surface.height, MAX_COORDINATE);

  if (resolution.kind === "disambiguate") {
    return resolution.candidates.slice(0, 16).map((candidate, index) => ({
      id: `choice-${index + 1}`,
      kind: "step" as const,
      x: clampCoord(candidate.bounds.x + candidate.bounds.width / 2, maxX),
      y: clampCoord(
        Math.min(maxY - 18, candidate.bounds.y + candidate.bounds.height + 24),
        maxY,
      ),
      number: index + 1,
    }));
  }

  if (resolution.kind === "connect") {
    const { from, to } = resolution;
    const fx = clampCoord(from.bounds.x + from.bounds.width / 2, maxX);
    const fy = clampCoord(from.bounds.y + from.bounds.height / 2, maxY);
    const tx = clampCoord(to.bounds.x + to.bounds.width / 2, maxX);
    const ty = clampCoord(to.bounds.y + to.bounds.height / 2, maxY);
    const midY = clampCoord(Math.min(maxY - 16, Math.max(fy, ty) + 46), maxY);
    return [
      {
        id: "from-step",
        kind: "step",
        x: fx,
        y: clampCoord(Math.min(maxY - 18, fy + 44), maxY),
        number: 1,
      },
      {
        id: "connect-arrow",
        kind: "arrow",
        points: [
          { x: fx, y: clampCoord(fy + 28, maxY) },
          { x: clampCoord((fx + tx) / 2, maxX), y: midY },
          { x: tx, y: clampCoord(ty + 28, maxY) },
        ],
      },
      {
        id: "to-ring",
        kind: "ring",
        x: clampCoord(Math.max(4, to.bounds.x - 8), maxX - 10),
        y: clampCoord(Math.max(4, to.bounds.y - 8), maxY - 10),
        width: clampCoord(Math.min(maxX - 8, to.bounds.width + 16), maxX),
        height: clampCoord(Math.min(maxY - 8, to.bounds.height + 16), maxY),
      },
    ];
  }

  if (resolution.kind === "walkthrough") {
    const marks: Mark[] = [];
    const points: { x: number; y: number }[] = [];
    resolution.targets.slice(0, 10).forEach((target, index) => {
      const cx = clampCoord(target.bounds.x + target.bounds.width / 2, maxX);
      const cy = clampCoord(
        Math.min(maxY - 18, target.bounds.y + target.bounds.height + 24),
        maxY,
      );
      points.push({ x: cx, y: cy });
      marks.push({
        id: `step-${index + 1}`,
        kind: "step",
        x: cx,
        y: cy,
        number: index + 1,
      });
    });
    if (points.length >= 2) {
      marks.unshift({
        id: "walkthrough-path",
        kind: "path",
        points,
      });
    }
    return marks;
  }

  const { target, style } = resolution;
  const cx = clampCoord(target.bounds.x + target.bounds.width / 2, maxX);
  const cy = clampCoord(target.bounds.y + target.bounds.height / 2, maxY);
  const direction = cx > surface.width / 2 ? -1 : 1;
  const labelY = clampCoord(Math.min(maxY - 16, cy + 58), maxY);
  const label: Mark = {
    id: "caption",
    kind: "label",
    text: target.name.slice(0, 128),
    x: clampCoord(surface.width / 2, maxX),
    y: labelY,
  };
  const curve: Mark = {
    id: "curve",
    kind: style === "path" ? "path" : "arrow",
    points: [
      { x: clampCoord(surface.width / 2 - direction * 42, maxX), y: labelY },
      {
        x: clampCoord(cx + direction * 12, maxX),
        y: clampCoord(Math.min(maxY - 12, cy + 62), maxY),
      },
      { x: cx, y: clampCoord(Math.min(maxY - 10, cy + 35), maxY) },
    ],
  };
  const outline: Mark = {
    id: "outline",
    kind: style === "box" ? "box" : "ring",
    x: clampCoord(Math.max(4, cx - target.bounds.width / 2 - 9), maxX - 10),
    y: clampCoord(Math.max(4, cy - 30), maxY - 10),
    width: clampCoord(Math.min(maxX - 8, target.bounds.width + 18), maxX),
    height: clampCoord(Math.min(maxY - 8, 60), maxY),
  };

  switch (style) {
    case "step":
      return [
        {
          id: "step",
          kind: "step",
          x: cx,
          y: clampCoord(Math.min(maxY - 16, cy + 62), maxY),
          number: 1,
        },
      ];
    case "label":
      return [
        { ...label, x: cx, y: clampCoord(Math.min(maxY - 16, cy + 62), maxY) },
      ];
    case "highlight":
      return [
        {
          id: "highlight",
          kind: "highlighter",
          points: [
            { x: clampCoord(cx - target.bounds.width / 2, maxX), y: cy },
            { x: clampCoord(cx + target.bounds.width / 2, maxX), y: cy },
          ],
        },
      ];
    case "box":
      return [outline];
    case "path":
    case "arrow":
      return [curve, label];
    default:
      return [outline, curve, label];
  }
}
