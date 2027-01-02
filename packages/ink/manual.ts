import { MAX_COORDINATE, type Mark } from "../protocol";

/** Semantic Fold ink colours. Resolved purely via Fold CSS tokens. */
export type InkColour = "paper" | "signal" | "settled" | "strike";

export interface InkColourSpec {
  readonly id: InkColour;
  readonly label: string;
  readonly meaning: string;
  readonly strokeToken: string;
  readonly textToken: string;
}

export const INK_COLOURS: readonly InkColourSpec[] = [
  {
    id: "paper",
    label: "Paper",
    meaning: "Ordinary drawing and pointing annotations",
    strokeToken: "var(--ink-color)",
    textToken: "var(--ink-text-on-paper)",
  },
  {
    id: "signal",
    label: "Signal",
    meaning: "Primary focal highlight",
    strokeToken: "var(--ink-color-signal)",
    textToken: "var(--ink-text-on-signal)",
  },
  {
    id: "settled",
    label: "Settled",
    meaning: "Confirmed or completed",
    strokeToken: "var(--ink-color-settled)",
    textToken: "var(--ink-text-on-settled)",
  },
  {
    id: "strike",
    label: "Strike",
    meaning: "Crossing out or rejecting",
    strokeToken: "var(--ink-color-strike)",
    textToken: "var(--ink-text-on-strike)",
  },
] as const;

const INK_COLOUR_BY_ID: Readonly<Record<InkColour, InkColourSpec>> = {
  paper: INK_COLOURS[0]!,
  signal: INK_COLOURS[1]!,
  settled: INK_COLOURS[2]!,
  strike: INK_COLOURS[3]!,
};

export function isInkColour(value: unknown): value is InkColour {
  return (
    value === "paper" ||
    value === "signal" ||
    value === "settled" ||
    value === "strike"
  );
}

export function resolveInkColour(colour: InkColour): {
  stroke: string;
  text: string;
} {
  const spec = INK_COLOUR_BY_ID[colour];
  return { stroke: spec.strokeToken, text: spec.textToken };
}

export type ManualTool = "rest" | "pen" | "eraser" | "step" | "caption";

export interface ManualToolSpec {
  readonly id: ManualTool;
  readonly label: string;
  readonly shortcut: string;
}

export const MANUAL_TOOLS: readonly ManualToolSpec[] = [
  { id: "rest", label: "Rest", shortcut: "V" },
  { id: "pen", label: "Pen", shortcut: "I" },
  { id: "eraser", label: "Eraser", shortcut: "E" },
  { id: "step", label: "Step", shortcut: "S" },
  { id: "caption", label: "Caption", shortcut: "C" },
] as const;

export function toolFromShortcut(key: string): ManualTool | null {
  const normalised = key.trim().toUpperCase();
  if (normalised === "ESCAPE") return "rest";
  const match = MANUAL_TOOLS.find((tool) => tool.shortcut === normalised);
  return match ? match.id : null;
}

export type InkLayerKind = "assistant" | "user";

export interface InkPoint {
  x: number;
  y: number;
  /** Optional stylus pressure in 0..1. */
  pressure?: number;
  /** Optional monotonic timestamp in ms for velocity-based width. */
  timestamp?: number;
}

export interface ManualStrokeMark {
  id: string;
  layer: "user";
  kind: "stroke";
  colour: InkColour;
  points: InkPoint[];
  strokeWidth: number;
  state: "wet" | "dry";
  createdAt: number;
}

export interface ManualStepMark {
  id: string;
  layer: "user";
  kind: "step";
  colour: InkColour;
  x: number;
  y: number;
  number: number;
  createdAt: number;
}

export interface ManualCaptionMark {
  id: string;
  layer: "user";
  kind: "caption";
  colour: InkColour;
  x: number;
  y: number;
  text: string;
  createdAt: number;
}

export type ManualMark = ManualStrokeMark | ManualStepMark | ManualCaptionMark;

/** Shared visual metrics for pill labels/captions and step badges (logical CSS px). */
export const LABEL_HEIGHT = 28;
export const LABEL_PADDING_X = 10;
export const LABEL_CHAR_WIDTH = 7.8;
export const LABEL_RADIUS = 8;
export const STEP_RADIUS = 14;
export const STEP_WIDE_RADIUS = 16;
export const DEFAULT_ERASER_RADIUS = 12;
export const MAX_CAPTION_LENGTH = 128;

export function measureLabelWidth(text: string): number {
  return Math.max(
    LABEL_HEIGHT,
    Math.ceil(text.length * LABEL_CHAR_WIDTH + LABEL_PADDING_X * 2),
  );
}

export function stepBadgeRadius(number: number): number {
  return String(number).length > 2 ? STEP_WIDE_RADIUS : STEP_RADIUS;
}

export function measureCaptionBounds(caption: {
  x: number;
  y: number;
  text: string;
}): { x: number; y: number; width: number; height: number } {
  const width = measureLabelWidth(caption.text);
  return {
    x: caption.x - width / 2,
    y: caption.y - LABEL_HEIGHT / 2,
    width,
    height: LABEL_HEIGHT,
  };
}

function isFinitePoint(point: { x: number; y: number }): boolean {
  return (
    Number.isFinite(point.x) &&
    Number.isFinite(point.y) &&
    point.x >= 0 &&
    point.x <= MAX_COORDINATE &&
    point.y >= 0 &&
    point.y <= MAX_COORDINATE
  );
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function roundTwo(value: number): number {
  return Math.round(value * 100) / 100;
}

/**
 * Computes stroke width per Fold live-ink rules:
 * - Stylus pressure in (0, 1] maps linearly to 1–6 px.
 * - Mouse/trackpad velocity thins fast movement to 1.5 px and settles slow movement at 3 px.
 */
export function computeStrokeWidth(points: readonly InkPoint[]): number {
  const pressures = points
    .map((p) => p.pressure)
    .filter(
      (p): p is number => typeof p === "number" && Number.isFinite(p) && p > 0,
    );
  if (pressures.length > 0) {
    const avg =
      pressures.reduce((sum, value) => sum + clamp(value, 0, 1), 0) /
      pressures.length;
    return roundTwo(clamp(1 + avg * 5, 1, 6));
  }

  let totalDistance = 0;
  let totalTime = 0;
  for (let i = 1; i < points.length; i += 1) {
    const prev = points[i - 1]!;
    const curr = points[i]!;
    if (
      typeof prev.timestamp === "number" &&
      typeof curr.timestamp === "number" &&
      Number.isFinite(prev.timestamp) &&
      Number.isFinite(curr.timestamp) &&
      curr.timestamp > prev.timestamp
    ) {
      totalDistance += Math.hypot(curr.x - prev.x, curr.y - prev.y);
      totalTime += curr.timestamp - prev.timestamp;
    }
  }

  if (totalTime > 0) {
    const velocity = totalDistance / totalTime; // px per ms
    const ratio = clamp((velocity - 0.15) / (1.5 - 0.15), 0, 1);
    return roundTwo(3 - ratio * 1.5);
  }

  return 3;
}

function distancePointToSegment(
  p: { x: number; y: number },
  a: { x: number; y: number },
  b: { x: number; y: number },
): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq <= 1e-9) return Math.hypot(p.x - a.x, p.y - a.y);
  const t = clamp(((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq, 0, 1);
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

function orient(
  a: { x: number; y: number },
  b: { x: number; y: number },
  c: { x: number; y: number },
): number {
  return (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
}

function onSegment(
  a: { x: number; y: number },
  b: { x: number; y: number },
  p: { x: number; y: number },
): boolean {
  return (
    p.x >= Math.min(a.x, b.x) - 1e-6 &&
    p.x <= Math.max(a.x, b.x) + 1e-6 &&
    p.y >= Math.min(a.y, b.y) - 1e-6 &&
    p.y <= Math.max(a.y, b.y) + 1e-6
  );
}

function segmentsIntersect(
  a1: { x: number; y: number },
  a2: { x: number; y: number },
  b1: { x: number; y: number },
  b2: { x: number; y: number },
): boolean {
  const o1 = orient(a1, a2, b1);
  const o2 = orient(a1, a2, b2);
  const o3 = orient(b1, b2, a1);
  const o4 = orient(b1, b2, a2);
  if (
    ((o1 > 0 && o2 < 0) || (o1 < 0 && o2 > 0)) &&
    ((o3 > 0 && o4 < 0) || (o3 < 0 && o4 > 0))
  ) {
    return true;
  }
  if (Math.abs(o1) <= 1e-6 && onSegment(a1, a2, b1)) return true;
  if (Math.abs(o2) <= 1e-6 && onSegment(a1, a2, b2)) return true;
  if (Math.abs(o3) <= 1e-6 && onSegment(b1, b2, a1)) return true;
  if (Math.abs(o4) <= 1e-6 && onSegment(b1, b2, a2)) return true;
  return false;
}

function distanceSegmentToSegment(
  a1: { x: number; y: number },
  a2: { x: number; y: number },
  b1: { x: number; y: number },
  b2: { x: number; y: number },
): number {
  if (segmentsIntersect(a1, a2, b1, b2)) return 0;
  return Math.min(
    distancePointToSegment(a1, b1, b2),
    distancePointToSegment(a2, b1, b2),
    distancePointToSegment(b1, a1, a2),
    distancePointToSegment(b2, a1, a2),
  );
}

function distancePointToRect(
  p: { x: number; y: number },
  rect: { x: number; y: number; width: number; height: number },
): number {
  const clampedX = clamp(p.x, rect.x, rect.x + rect.width);
  const clampedY = clamp(p.y, rect.y, rect.y + rect.height);
  return Math.hypot(p.x - clampedX, p.y - clampedY);
}

function distanceSegmentToRect(
  a: { x: number; y: number },
  b: { x: number; y: number },
  rect: { x: number; y: number; width: number; height: number },
): number {
  if (distancePointToRect(a, rect) === 0 || distancePointToRect(b, rect) === 0)
    return 0;
  const tl = { x: rect.x, y: rect.y };
  const tr = { x: rect.x + rect.width, y: rect.y };
  const br = { x: rect.x + rect.width, y: rect.y + rect.height };
  const bl = { x: rect.x, y: rect.y + rect.height };
  return Math.min(
    distanceSegmentToSegment(a, b, tl, tr),
    distanceSegmentToSegment(a, b, tr, br),
    distanceSegmentToSegment(a, b, br, bl),
    distanceSegmentToSegment(a, b, bl, tl),
  );
}

/** Hit-tests a single manual ink mark against an eraser point and radius. */
export function hitTestManualMark(
  mark: ManualMark,
  point: { x: number; y: number },
  radius: number = DEFAULT_ERASER_RADIUS,
): boolean {
  if (!Number.isFinite(point.x) || !Number.isFinite(point.y)) return false;
  const r = Math.max(0, radius);

  switch (mark.kind) {
    case "stroke": {
      if (mark.points.length === 0) return false;
      const threshold = r + mark.strokeWidth / 2;
      if (mark.points.length === 1) {
        const only = mark.points[0]!;
        return Math.hypot(point.x - only.x, point.y - only.y) <= threshold;
      }
      for (let i = 1; i < mark.points.length; i += 1) {
        if (
          distancePointToSegment(point, mark.points[i - 1]!, mark.points[i]!) <=
          threshold
        ) {
          return true;
        }
      }
      return false;
    }

    case "step": {
      const badgeRadius = stepBadgeRadius(mark.number);
      return Math.hypot(point.x - mark.x, point.y - mark.y) <= r + badgeRadius;
    }

    case "caption": {
      const bounds = measureCaptionBounds(mark);
      return distancePointToRect(point, bounds) <= r;
    }
  }
}

/**
 * Hit-tests a single manual ink mark against an eraser drag path so fast drags
 * cannot tunnel through thin strokes or badges.
 */
export function hitTestManualMarkPath(
  mark: ManualMark,
  eraserPoints: readonly { x: number; y: number }[],
  radius: number = DEFAULT_ERASER_RADIUS,
): boolean {
  if (eraserPoints.length === 0) return false;
  if (eraserPoints.length === 1) {
    return hitTestManualMark(mark, eraserPoints[0]!, radius);
  }
  const r = Math.max(0, radius);

  for (let e = 1; e < eraserPoints.length; e += 1) {
    const e1 = eraserPoints[e - 1]!;
    const e2 = eraserPoints[e]!;
    if (
      !Number.isFinite(e1.x) ||
      !Number.isFinite(e1.y) ||
      !Number.isFinite(e2.x) ||
      !Number.isFinite(e2.y)
    ) {
      continue;
    }

    switch (mark.kind) {
      case "stroke": {
        const threshold = r + mark.strokeWidth / 2;
        if (mark.points.length === 1) {
          if (distancePointToSegment(mark.points[0]!, e1, e2) <= threshold) {
            return true;
          }
        } else {
          for (let i = 1; i < mark.points.length; i += 1) {
            if (
              distanceSegmentToSegment(
                e1,
                e2,
                mark.points[i - 1]!,
                mark.points[i]!,
              ) <= threshold
            ) {
              return true;
            }
          }
        }
        break;
      }

      case "step": {
        const badgeRadius = stepBadgeRadius(mark.number);
        if (distancePointToSegment(mark, e1, e2) <= r + badgeRadius) {
          return true;
        }
        break;
      }

      case "caption": {
        const bounds = measureCaptionBounds(mark);
        if (distanceSegmentToRect(e1, e2, bounds) <= r) {
          return true;
        }
        break;
      }
    }
  }
  return false;
}

interface UserUndoEntry {
  marks: ManualMark[];
  nextStepNumber: number;
}

export interface LayeredInkSnapshot {
  readonly assistantMarks: readonly Mark[];
  readonly userMarks: readonly ManualMark[];
  readonly activeStroke: ManualStrokeMark | null;
  readonly tool: ManualTool;
  readonly colour: InkColour;
  readonly nextStepNumber: number;
  readonly canUndoAssistant: boolean;
  readonly canUndoUser: boolean;
  readonly hasAssistantInk: boolean;
  readonly hasUserInk: boolean;
}

function cloneManualMark(mark: ManualMark): ManualMark {
  if (mark.kind === "stroke") {
    return { ...mark, points: mark.points.map((p) => ({ ...p })) };
  }
  return { ...mark };
}

function cloneProtocolMark(mark: Mark): Mark {
  if (
    mark.kind === "path" ||
    mark.kind === "arrow" ||
    mark.kind === "highlighter"
  ) {
    return { ...mark, points: mark.points.map((p) => ({ ...p })) };
  }
  return { ...mark };
}

/**
 * Manages assistant (Guide) ink and user (manual) ink in strictly separated
 * layers so each can be created, erased, undone, or cleared independently.
 */
export class LayeredInkStore {
  #assistantMarks: Mark[] = [];
  #assistantUndoStack: Mark[][] = [];

  #userMarks: ManualMark[] = [];
  #userUndoStack: UserUndoEntry[] = [];
  #activeStroke: ManualStrokeMark | null = null;
  #tool: ManualTool = "rest";
  #colour: InkColour = "paper";
  #nextStepNumber = 1;
  #idCounter = 0;

  #listeners = new Set<() => void>();
  #snapshot: LayeredInkSnapshot | null = null;

  #nextId(prefix: string): string {
    this.#idCounter += 1;
    return `${prefix}-${this.#idCounter}`;
  }

  #notify(): void {
    this.#snapshot = null;
    for (const listener of this.#listeners) listener();
  }

  #pushUserUndo(): void {
    this.#userUndoStack.push({
      marks: this.#userMarks.map(cloneManualMark),
      nextStepNumber: this.#nextStepNumber,
    });
  }

  subscribe(listener: () => void): () => void {
    this.#listeners.add(listener);
    return () => {
      this.#listeners.delete(listener);
    };
  }

  getSnapshot(): LayeredInkSnapshot {
    if (!this.#snapshot) {
      this.#snapshot = Object.freeze({
        assistantMarks: this.#assistantMarks.map(cloneProtocolMark),
        userMarks: this.#userMarks.map(cloneManualMark),
        activeStroke: this.#activeStroke
          ? (cloneManualMark(this.#activeStroke) as ManualStrokeMark)
          : null,
        tool: this.#tool,
        colour: this.#colour,
        nextStepNumber: this.#nextStepNumber,
        canUndoAssistant: this.#assistantUndoStack.length > 0,
        canUndoUser: this.#userUndoStack.length > 0,
        hasAssistantInk: this.#assistantMarks.length > 0,
        hasUserInk: this.#userMarks.length > 0 || this.#activeStroke !== null,
      });
    }
    return this.#snapshot;
  }

  getAssistantMarks(): readonly Mark[] {
    return this.getSnapshot().assistantMarks;
  }

  getUserMarks(): readonly ManualMark[] {
    return this.getSnapshot().userMarks;
  }

  // ── Assistant (Guide) layer ────────────────────────────────────────────────

  setAssistantMarks(marks: readonly Mark[]): void {
    this.#assistantUndoStack.push(this.#assistantMarks.map(cloneProtocolMark));
    this.#assistantMarks = marks.map(cloneProtocolMark);
    this.#notify();
  }

  undoAssistant(): boolean {
    const previous = this.#assistantUndoStack.pop();
    if (!previous) return false;
    this.#assistantMarks = previous;
    this.#notify();
    return true;
  }

  clearAssistant(): boolean {
    if (this.#assistantMarks.length === 0) return false;
    this.#assistantUndoStack.push(this.#assistantMarks.map(cloneProtocolMark));
    this.#assistantMarks = [];
    this.#notify();
    return true;
  }

  // ── User (manual) tool & colour controls ──────────────────────────────────

  setTool(tool: ManualTool): void {
    if (this.#tool === tool) return;
    // Per Fold spec: switching modes mid-stroke finishes and dries the stroke immediately.
    if (this.#activeStroke) {
      this.finishStroke({ dryImmediately: true });
    }
    this.#tool = tool;
    this.#notify();
  }

  setColour(colour: InkColour): void {
    if (this.#colour === colour) return;
    this.#colour = colour;
    this.#notify();
  }

  // ── User (manual) pen strokes ─────────────────────────────────────────────

  beginStroke(
    point: InkPoint,
    options?: { colour?: InkColour; now?: number },
  ): ManualStrokeMark | null {
    if (!isFinitePoint(point)) return null;
    if (this.#activeStroke) {
      this.finishStroke({ dryImmediately: true });
    }
    const colour = options?.colour ?? this.#colour;
    const stroke: ManualStrokeMark = {
      id: this.#nextId("user-stroke"),
      layer: "user",
      kind: "stroke",
      colour,
      points: [{ ...point }],
      strokeWidth: computeStrokeWidth([point]),
      state: "wet",
      createdAt: options?.now ?? Date.now(),
    };
    this.#activeStroke = stroke;
    this.#notify();
    return cloneManualMark(stroke) as ManualStrokeMark;
  }

  extendStroke(point: InkPoint): ManualStrokeMark | null {
    if (!this.#activeStroke || !isFinitePoint(point)) return null;
    const points = [...this.#activeStroke.points, { ...point }];
    this.#activeStroke = {
      ...this.#activeStroke,
      points,
      strokeWidth: computeStrokeWidth(points),
    };
    this.#notify();
    return cloneManualMark(this.#activeStroke) as ManualStrokeMark;
  }

  finishStroke(options?: {
    dryImmediately?: boolean;
  }): ManualStrokeMark | null {
    if (!this.#activeStroke) return null;
    this.#pushUserUndo();
    const finalised: ManualStrokeMark = {
      ...this.#activeStroke,
      points: this.#activeStroke.points.map((p) => ({ ...p })),
      strokeWidth: computeStrokeWidth(this.#activeStroke.points),
      state: options?.dryImmediately === false ? "wet" : "dry",
    };
    this.#activeStroke = null;
    this.#userMarks = [...this.#userMarks, finalised];
    this.#notify();
    return cloneManualMark(finalised) as ManualStrokeMark;
  }

  cancelActiveStroke(): boolean {
    if (!this.#activeStroke) return false;
    this.#activeStroke = null;
    this.#notify();
    return true;
  }

  dryStroke(id: string): boolean {
    const index = this.#userMarks.findIndex(
      (mark) =>
        mark.id === id && mark.kind === "stroke" && mark.state === "wet",
    );
    if (index === -1) return false;
    const existing = this.#userMarks[index] as ManualStrokeMark;
    this.#userMarks = [
      ...this.#userMarks.slice(0, index),
      { ...existing, state: "dry" },
      ...this.#userMarks.slice(index + 1),
    ];
    this.#notify();
    return true;
  }

  dryAllStrokes(): number {
    let dried = 0;
    this.#userMarks = this.#userMarks.map((mark) => {
      if (mark.kind === "stroke" && mark.state === "wet") {
        dried += 1;
        return { ...mark, state: "dry" };
      }
      return mark;
    });
    if (dried > 0) this.#notify();
    return dried;
  }

  // ── User (manual) numbered step stamps ────────────────────────────────────

  stampStep(
    point: { x: number; y: number },
    options?: { number?: number; colour?: InkColour; now?: number },
  ): ManualStepMark | null {
    if (!isFinitePoint(point)) return null;
    const stepNumber = options?.number ?? this.#nextStepNumber;
    if (!Number.isSafeInteger(stepNumber) || stepNumber < 1) return null;

    this.#pushUserUndo();
    const mark: ManualStepMark = {
      id: this.#nextId("user-step"),
      layer: "user",
      kind: "step",
      colour: options?.colour ?? this.#colour,
      x: point.x,
      y: point.y,
      number: stepNumber,
      createdAt: options?.now ?? Date.now(),
    };
    this.#userMarks = [...this.#userMarks, mark];
    this.#nextStepNumber = Math.max(this.#nextStepNumber, stepNumber) + 1;
    this.#notify();
    return cloneManualMark(mark) as ManualStepMark;
  }

  // ── User (manual) captions / labels ───────────────────────────────────────

  addCaption(
    point: { x: number; y: number },
    text: string,
    options?: { colour?: InkColour; now?: number },
  ): ManualCaptionMark | null {
    if (!isFinitePoint(point)) return null;
    const trimmed = text.trim();
    if (!trimmed || trimmed.length > MAX_CAPTION_LENGTH) return null;

    this.#pushUserUndo();
    const mark: ManualCaptionMark = {
      id: this.#nextId("user-caption"),
      layer: "user",
      kind: "caption",
      colour: options?.colour ?? this.#colour,
      x: point.x,
      y: point.y,
      text: trimmed,
      createdAt: options?.now ?? Date.now(),
    };
    this.#userMarks = [...this.#userMarks, mark];
    this.#notify();
    return cloneManualMark(mark) as ManualCaptionMark;
  }

  updateCaption(id: string, text: string): ManualCaptionMark | null {
    const trimmed = text.trim();
    if (!trimmed || trimmed.length > MAX_CAPTION_LENGTH) return null;
    const index = this.#userMarks.findIndex(
      (mark) => mark.id === id && mark.kind === "caption",
    );
    if (index === -1) return null;

    this.#pushUserUndo();
    const existing = this.#userMarks[index] as ManualCaptionMark;
    const updated: ManualCaptionMark = { ...existing, text: trimmed };
    this.#userMarks = [
      ...this.#userMarks.slice(0, index),
      updated,
      ...this.#userMarks.slice(index + 1),
    ];
    this.#notify();
    return cloneManualMark(updated) as ManualCaptionMark;
  }

  // ── User (manual) eraser (never erases assistant Guide ink) ───────────────

  eraseAt(
    point: { x: number; y: number },
    radius: number = DEFAULT_ERASER_RADIUS,
  ): ManualMark[] {
    return this.eraseAlong([point], radius);
  }

  eraseAlong(
    points: readonly { x: number; y: number }[],
    radius: number = DEFAULT_ERASER_RADIUS,
  ): ManualMark[] {
    if (points.length === 0 || this.#userMarks.length === 0) return [];
    const removed: ManualMark[] = [];

    // Remove hit marks one-by-one onto the undo stack so Cmd/Ctrl+Z restores them
    // in reverse order, one mark per step (Fold specification).
    for (const candidate of [...this.#userMarks]) {
      if (hitTestManualMarkPath(candidate, points, radius)) {
        this.#pushUserUndo();
        this.#userMarks = this.#userMarks.filter(
          (mark) => mark.id !== candidate.id,
        );
        removed.push(cloneManualMark(candidate));
      }
    }

    if (removed.length > 0) this.#notify();
    return removed;
  }

  // ── User (manual) undo & clear ────────────────────────────────────────────

  undoUser(): boolean {
    if (this.#activeStroke) {
      this.#activeStroke = null;
      this.#notify();
      return true;
    }
    const previous = this.#userUndoStack.pop();
    if (!previous) return false;
    this.#userMarks = previous.marks;
    this.#nextStepNumber = previous.nextStepNumber;
    this.#notify();
    return true;
  }

  clearUser(): boolean {
    if (this.#userMarks.length === 0 && !this.#activeStroke) return false;
    this.#pushUserUndo();
    this.#activeStroke = null;
    this.#userMarks = [];
    this.#nextStepNumber = 1;
    this.#notify();
    return true;
  }

  // ── Layer-scoped helpers ──────────────────────────────────────────────────

  clearLayer(layer: InkLayerKind): boolean {
    return layer === "assistant" ? this.clearAssistant() : this.clearUser();
  }

  undoLayer(layer: InkLayerKind): boolean {
    return layer === "assistant" ? this.undoAssistant() : this.undoUser();
  }

  clearAll(): void {
    const clearedAssistant = this.clearAssistant();
    const clearedUser = this.clearUser();
    if (!clearedAssistant && !clearedUser) return;
  }
}
