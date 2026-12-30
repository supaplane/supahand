/** Bounded Guide drawing protocol. Coordinates are logical pixels in 0..8192. */

export const MAX_COORDINATE = 8192;

export type Mark =
  | {
      id: string;
      kind: "ring" | "box";
      x: number;
      y: number;
      width: number;
      height: number;
    }
  | { id: string; kind: "label"; x: number; y: number; text: string }
  | { id: string; kind: "step"; x: number; y: number; number: number }
  | {
      id: string;
      kind: "path" | "arrow" | "highlighter";
      points: { x: number; y: number }[];
    };

export type DrawMessage = {
  version: 1;
  type: "draw";
  epoch: number;
  revision: number;
  marks: Mark[];
};
export type AckMessage = {
  version: 1;
  type: "ack";
  epoch: number;
  revision: number;
  ids: string[];
};
export type GuideMessage = DrawMessage | AckMessage;

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

const exactKeys = (v: Record<string, unknown>, keys: string[]): boolean => {
  const own = Object.keys(v);
  return (
    own.length === keys.length &&
    keys.every((k) => Object.prototype.hasOwnProperty.call(v, k))
  );
};

const coord = (v: unknown): v is number =>
  typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= MAX_COORDINATE;

const id = (v: unknown): v is string =>
  typeof v === "string" && v.length > 0 && v.length <= 64;

export function isMark(value: unknown): value is Mark {
  if (!isRecord(value) || !id(value.id)) return false;
  switch (value.kind) {
    case "ring":
    case "box":
      return (
        exactKeys(value, ["id", "kind", "x", "y", "width", "height"]) &&
        coord(value.x) &&
        coord(value.y) &&
        typeof value.width === "number" &&
        Number.isFinite(value.width) &&
        value.width > 0 &&
        value.x + value.width <= MAX_COORDINATE &&
        typeof value.height === "number" &&
        Number.isFinite(value.height) &&
        value.height > 0 &&
        value.y + value.height <= MAX_COORDINATE
      );
    case "label":
      return (
        exactKeys(value, ["id", "kind", "x", "y", "text"]) &&
        coord(value.x) &&
        coord(value.y) &&
        typeof value.text === "string" &&
        value.text.length <= 128 &&
        value.text.trim().length > 0
      );
    case "step":
      return (
        exactKeys(value, ["id", "kind", "x", "y", "number"]) &&
        coord(value.x) &&
        coord(value.y) &&
        typeof value.number === "number" &&
        Number.isSafeInteger(value.number) &&
        value.number >= 1
      );
    case "path":
    case "arrow":
    case "highlighter":
      return (
        exactKeys(value, ["id", "kind", "points"]) &&
        Array.isArray(value.points) &&
        value.points.length >= 2 &&
        value.points.length <= 256 &&
        value.points.every(
          (p) =>
            isRecord(p) && exactKeys(p, ["x", "y"]) && coord(p.x) && coord(p.y),
        )
      );
    default:
      return false;
  }
}

const nonNegInt = (v: unknown): v is number =>
  typeof v === "number" && Number.isSafeInteger(v) && v >= 0;

export function isGuideMessage(value: unknown): value is GuideMessage {
  if (
    !isRecord(value) ||
    value.version !== 1 ||
    !nonNegInt(value.epoch) ||
    !nonNegInt(value.revision)
  )
    return false;
  if (value.type === "draw") {
    return (
      exactKeys(value, ["version", "type", "epoch", "revision", "marks"]) &&
      Array.isArray(value.marks) &&
      value.marks.length > 0 &&
      value.marks.length <= 32 &&
      value.marks.every(isMark) &&
      new Set(value.marks.map((m: Mark) => m.id)).size === value.marks.length
    );
  }
  if (value.type === "ack") {
    return (
      exactKeys(value, ["version", "type", "epoch", "revision", "ids"]) &&
      Array.isArray(value.ids) &&
      value.ids.length > 0 &&
      value.ids.length <= 32 &&
      value.ids.every(id) &&
      new Set(value.ids).size === value.ids.length
    );
  }
  return false;
}

// Fixed handshake for the in-process practice renderer. No OS grants.
export const capabilities = {
  version: 1,
  type: "capabilities",
  mode: "guide",
  surface: "practice",
  ink: true,
} as const;
export function isCapabilities(value: unknown): value is typeof capabilities {
  return (
    isRecord(value) &&
    exactKeys(value, Object.keys(capabilities)) &&
    Object.entries(capabilities).every(
      ([key, expected]) => value[key] === expected,
    )
  );
}
