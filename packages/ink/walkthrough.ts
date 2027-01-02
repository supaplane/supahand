import { MAX_COORDINATE, type Mark } from "../protocol";
import type { ManualMark } from "./manual";

/** Logical CSS pixel rectangle. */
export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Observed UI control from accessibility/layout telemetry or synthetic fixture. */
export interface ObservedControl {
  windowId: string;
  controlId?: string;
  role: string;
  label: string;
  bounds: Rect;
  /** Whether the control is visible in the accessibility/layout tree (default true). */
  visible?: boolean;
  /** Explicit compositor/window-manager occlusion signal (default false). */
  occluded?: boolean;
  /** Optional z-order stacking depth; higher values sit in front. */
  zIndex?: number;
}

/** Surface or window region covering part of the viewport (modal, drawer, overlapping window). */
export interface Occluder {
  id: string;
  /** Target window covered, or "*" when covering all windows. Defaults to "*". */
  windowId?: string;
  bounds: Rect;
  /** Optional z-order; when omitted, the occluder sits in front of targets. */
  zIndex?: number;
}

/** Read-only observation snapshot used to re-anchor tracked marks. */
export interface ObservationFrame {
  revision: number;
  viewport: Rect;
  /** Optional per-window scrollable clip bounds. */
  windowViewports?: Readonly<Record<string, Rect>>;
  controls: readonly ObservedControl[];
  occluders?: readonly Occluder[];
}

export interface ControlSignature {
  role: string;
  label: string;
}

export interface RelativeOffset {
  /** Normalised horizontal anchor inside control bounds (0 = left, 0.5 = centre, 1 = right). */
  anchorX?: number;
  /** Normalised vertical anchor inside control bounds (0 = top, 0.5 = centre, 1 = bottom). */
  anchorY?: number;
  /** Logical pixel delta from the normalised anchor point. */
  dx: number;
  dy: number;
}

export interface ControlAnchor {
  windowId: string;
  controlId?: string;
  signature?: ControlSignature;
  offset?: RelativeOffset;
}

export type AnchorVisibility =
  | "visible"
  | "hidden-ambiguous"
  | "hidden-out-of-bounds"
  | "hidden-occluded"
  | "hidden-missing";

export interface AnchorResolutionOptions {
  /** Minimum fraction (0..1) of control area that must remain inside viewport bounds. Default 0.25. */
  minVisibleRatio?: number;
  /** Fraction (0..1) of visible control area covered by occluders that hides marks. Default 0.5. */
  occlusionThreshold?: number;
}

export interface AnchorResolution {
  visibility: AnchorVisibility;
  control: ObservedControl | null;
  anchorPoint: { x: number; y: number } | null;
  matchCount: number;
  reason: string;
}

export type AnchoredMarkTemplate =
  | {
      id: string;
      kind: "ring" | "box";
      /** Padding around the control bounds when hugging the control (default 8 px). */
      padding?: number;
      /** Explicit fixed size; omit to hug the target control bounds + padding. */
      width?: number;
      height?: number;
      /** Additional offset relative to the resolved anchor origin. */
      dx?: number;
      dy?: number;
    }
  | {
      id: string;
      kind: "label";
      text: string;
      dx?: number;
      dy?: number;
    }
  | {
      id: string;
      kind: "step";
      number: number;
      dx?: number;
      dy?: number;
    }
  | {
      id: string;
      kind: "path" | "arrow" | "highlighter";
      points: readonly { dx: number; dy: number }[];
    };

export interface ResolvedAnchoredMark {
  id: string;
  anchor: ControlAnchor;
  visibility: AnchorVisibility;
  /** Present only when visibility === "visible". Always null when hidden. */
  mark: Mark | null;
  control: ObservedControl | null;
  matchCount: number;
  reason: string;
}

export interface AttachedMark {
  anchor: ControlAnchor;
  template: AnchoredMarkTemplate;
}

export type AttachedManualTemplate =
  | {
      id: string;
      kind: "stroke";
      colour: ManualMark["colour"];
      strokeWidth: number;
      state: "wet" | "dry";
      createdAt: number;
      points: readonly {
        dx: number;
        dy: number;
        pressure?: number;
        timestamp?: number;
      }[];
    }
  | {
      id: string;
      kind: "step";
      colour: ManualMark["colour"];
      number: number;
      createdAt: number;
      dx: number;
      dy: number;
    }
  | {
      id: string;
      kind: "caption";
      colour: ManualMark["colour"];
      text: string;
      createdAt: number;
      dx: number;
      dy: number;
    };

export interface AttachedManualMark {
  anchor: ControlAnchor;
  template: AttachedManualTemplate;
}

export interface ResolvedManualMark {
  id: string;
  anchor: ControlAnchor;
  visibility: AnchorVisibility;
  /** Present only when visibility === "visible". Always null when hidden. */
  mark: ManualMark | null;
  control: ObservedControl | null;
  matchCount: number;
  reason: string;
}

export interface WalkthroughStep {
  id: string;
  title: string;
  caption: string;
  stepNumber?: number;
  anchor: ControlAnchor;
  /** Optional explicit anchored mark templates; defaults to a ring, step badge and caption. */
  marks?: readonly AnchoredMarkTemplate[];
}

export interface WalkthroughDefinition {
  id: string;
  title: string;
  steps: readonly WalkthroughStep[];
}

export type WalkthroughStatus =
  | "empty"
  | "ready"
  | "visible"
  | "hidden-ambiguous"
  | "hidden-out-of-bounds"
  | "hidden-occluded"
  | "hidden-missing";

export interface WalkthroughSnapshot {
  readonly walkthroughId: string;
  readonly title: string;
  readonly stepIndex: number;
  readonly stepCount: number;
  readonly step: WalkthroughStep | null;
  readonly canPrevious: boolean;
  readonly canNext: boolean;
  readonly status: WalkthroughStatus;
  readonly statusText: string;
  readonly resolvedMarks: readonly ResolvedAnchoredMark[];
  readonly visibleMarks: readonly Mark[];
  readonly observationRevision: number | null;
}

const DEFAULT_MIN_VISIBLE_RATIO = 0.25;
const DEFAULT_OCCLUSION_THRESHOLD = 0.5;
const DEFAULT_HUG_PADDING = 8;

function normaliseText(value: string): string {
  return value.trim().toLowerCase();
}

function rectArea(rect: Rect): number {
  if (rect.width <= 0 || rect.height <= 0) return 0;
  return rect.width * rect.height;
}

function intersectRects(a: Rect, b: Rect): Rect | null {
  const left = Math.max(a.x, b.x);
  const top = Math.max(a.y, b.y);
  const right = Math.min(a.x + a.width, b.x + b.width);
  const bottom = Math.min(a.y + a.height, b.y + b.height);
  if (right <= left || bottom <= top) return null;
  return { x: left, y: top, width: right - left, height: bottom - top };
}

function pointInRect(point: { x: number; y: number }, rect: Rect): boolean {
  return (
    point.x >= rect.x &&
    point.x <= rect.x + rect.width &&
    point.y >= rect.y &&
    point.y <= rect.y + rect.height
  );
}

/** Exact union area of axis-aligned rectangles via coordinate compression. */
function unionRectArea(rects: readonly Rect[]): number {
  if (rects.length === 0) return 0;
  const xs = Array.from(
    new Set(rects.flatMap((r) => [r.x, r.x + r.width])),
  ).sort((a, b) => a - b);
  const ys = Array.from(
    new Set(rects.flatMap((r) => [r.y, r.y + r.height])),
  ).sort((a, b) => a - b);

  let total = 0;
  for (let i = 0; i < xs.length - 1; i += 1) {
    const x1 = xs[i]!;
    const x2 = xs[i + 1]!;
    const midX = (x1 + x2) / 2;
    for (let j = 0; j < ys.length - 1; j += 1) {
      const y1 = ys[j]!;
      const y2 = ys[j + 1]!;
      const midY = (y1 + y2) / 2;
      const covered = rects.some(
        (r) =>
          midX >= r.x &&
          midX <= r.x + r.width &&
          midY >= r.y &&
          midY <= r.y + r.height,
      );
      if (covered) total += (x2 - x1) * (y2 - y1);
    }
  }
  return total;
}

function roundTwo(value: number): number {
  const rounded = Math.round(value * 100) / 100;
  return rounded === 0 ? 0 : rounded;
}

function inProtocolBounds(x: number, y: number): boolean {
  return (
    Number.isFinite(x) &&
    Number.isFinite(y) &&
    x >= 0 &&
    x <= MAX_COORDINATE &&
    y >= 0 &&
    y <= MAX_COORDINATE
  );
}

function clampCoord(value: number): number {
  return roundTwo(Math.max(0, Math.min(MAX_COORDINATE, value)));
}

function computeControlAnchorPoint(
  bounds: Rect,
  offset?: RelativeOffset,
): { x: number; y: number } {
  const anchorX = offset?.anchorX ?? 0.5;
  const anchorY = offset?.anchorY ?? 0.5;
  const dx = offset?.dx ?? 0;
  const dy = offset?.dy ?? 0;
  return {
    x: roundTwo(bounds.x + bounds.width * anchorX + dx),
    y: roundTwo(bounds.y + bounds.height * anchorY + dy),
  };
}

function matchBySignature(
  controls: readonly ObservedControl[],
  windowId: string,
  signature: ControlSignature,
): ObservedControl[] {
  const role = normaliseText(signature.role);
  const label = normaliseText(signature.label);
  return controls.filter(
    (control) =>
      control.windowId === windowId &&
      control.visible !== false &&
      normaliseText(control.role) === role &&
      normaliseText(control.label) === label,
  );
}

/**
 * Resolves a control anchor against an observation frame.
 * Immediately hides the anchor when missing, ambiguous (multiple matches),
 * scrolled out of viewport bounds, or occluded by another surface.
 */
export function resolveControlAnchor(
  anchor: ControlAnchor,
  frame: ObservationFrame,
  options?: AnchorResolutionOptions,
): AnchorResolution {
  const minVisibleRatio = options?.minVisibleRatio ?? DEFAULT_MIN_VISIBLE_RATIO;
  const occlusionThreshold =
    options?.occlusionThreshold ?? DEFAULT_OCCLUSION_THRESHOLD;

  let candidates: ObservedControl[] = [];

  if (anchor.controlId) {
    const byId = frame.controls.filter(
      (control) =>
        control.windowId === anchor.windowId &&
        control.controlId === anchor.controlId &&
        control.visible !== false,
    );
    if (byId.length > 1) {
      return {
        visibility: "hidden-ambiguous",
        control: null,
        anchorPoint: null,
        matchCount: byId.length,
        reason: `Target hidden while ${byId.length} controls share this identifier.`,
      };
    }
    if (byId.length === 1) {
      candidates = byId;
    } else if (anchor.signature) {
      candidates = matchBySignature(
        frame.controls,
        anchor.windowId,
        anchor.signature,
      );
    }
  } else if (anchor.signature) {
    candidates = matchBySignature(
      frame.controls,
      anchor.windowId,
      anchor.signature,
    );
  }

  if (candidates.length === 0) {
    return {
      visibility: "hidden-missing",
      control: null,
      anchorPoint: null,
      matchCount: 0,
      reason: "Target control is not currently visible.",
    };
  }

  if (candidates.length > 1) {
    return {
      visibility: "hidden-ambiguous",
      control: null,
      anchorPoint: null,
      matchCount: candidates.length,
      reason: `Target hidden while ${candidates.length} controls match.`,
    };
  }

  const control = candidates[0]!;
  const controlArea = rectArea(control.bounds);
  if (controlArea <= 0) {
    return {
      visibility: "hidden-out-of-bounds",
      control,
      anchorPoint: null,
      matchCount: 1,
      reason: "Target control has no visible area.",
    };
  }

  const windowViewport = frame.windowViewports?.[control.windowId];
  const clipViewport = windowViewport
    ? intersectRects(frame.viewport, windowViewport)
    : frame.viewport;

  if (!clipViewport) {
    return {
      visibility: "hidden-out-of-bounds",
      control,
      anchorPoint: null,
      matchCount: 1,
      reason: "Target scrolled out of view.",
    };
  }

  const visibleRegion = intersectRects(control.bounds, clipViewport);
  const visibleRatio = visibleRegion
    ? rectArea(visibleRegion) / controlArea
    : 0;
  if (!visibleRegion || visibleRatio < minVisibleRatio) {
    return {
      visibility: "hidden-out-of-bounds",
      control,
      anchorPoint: null,
      matchCount: 1,
      reason: "Target scrolled out of view.",
    };
  }

  const baseAnchorPoint = computeControlAnchorPoint(control.bounds, {
    anchorX: anchor.offset?.anchorX,
    anchorY: anchor.offset?.anchorY,
    dx: 0,
    dy: 0,
  });

  if (control.occluded === true) {
    return {
      visibility: "hidden-occluded",
      control,
      anchorPoint: null,
      matchCount: 1,
      reason: "Target covered by another surface.",
    };
  }

  const controlZ = control.zIndex ?? 0;
  const coveringRects: Rect[] = [];
  for (const occluder of frame.occluders ?? []) {
    const applies =
      !occluder.windowId ||
      occluder.windowId === "*" ||
      occluder.windowId === control.windowId;
    if (!applies) continue;
    if (occluder.zIndex !== undefined && occluder.zIndex <= controlZ) continue;
    if (pointInRect(baseAnchorPoint, occluder.bounds)) {
      return {
        visibility: "hidden-occluded",
        control,
        anchorPoint: null,
        matchCount: 1,
        reason: "Target covered by another surface.",
      };
    }
    const overlap = intersectRects(visibleRegion, occluder.bounds);
    if (overlap) coveringRects.push(overlap);
  }

  if (coveringRects.length > 0) {
    const occludedArea = unionRectArea(coveringRects);
    if (occludedArea / rectArea(visibleRegion) >= occlusionThreshold) {
      return {
        visibility: "hidden-occluded",
        control,
        anchorPoint: null,
        matchCount: 1,
        reason: "Target covered by another surface.",
      };
    }
  }

  const anchorPoint = computeControlAnchorPoint(control.bounds, anchor.offset);
  return {
    visibility: "visible",
    control,
    anchorPoint,
    matchCount: 1,
    reason: "Target anchored.",
  };
}

/** Projects an anchored mark template into concrete logical coordinates if visible. */
export function projectAnchoredMark(
  template: AnchoredMarkTemplate,
  anchor: ControlAnchor,
  frame: ObservationFrame,
  options?: AnchorResolutionOptions,
): ResolvedAnchoredMark {
  const resolution = resolveControlAnchor(anchor, frame, options);
  if (
    resolution.visibility !== "visible" ||
    !resolution.control ||
    !resolution.anchorPoint
  ) {
    return {
      id: template.id,
      anchor,
      visibility: resolution.visibility,
      mark: null,
      control: resolution.control,
      matchCount: resolution.matchCount,
      reason: resolution.reason,
    };
  }

  const { control, anchorPoint } = resolution;

  switch (template.kind) {
    case "ring":
    case "box": {
      const padding = template.padding ?? DEFAULT_HUG_PADDING;
      const offsetDx = (anchor.offset?.dx ?? 0) + (template.dx ?? 0);
      const offsetDy = (anchor.offset?.dy ?? 0) + (template.dy ?? 0);
      const width = template.width ?? control.bounds.width + padding * 2;
      const height = template.height ?? control.bounds.height + padding * 2;
      const rawX =
        template.width !== undefined
          ? anchorPoint.x + (template.dx ?? 0) - width / 2
          : control.bounds.x - padding + offsetDx;
      const rawY =
        template.height !== undefined
          ? anchorPoint.y + (template.dy ?? 0) - height / 2
          : control.bounds.y - padding + offsetDy;

      const x = clampCoord(rawX);
      const y = clampCoord(rawY);
      const clampedW = roundTwo(Math.min(width, MAX_COORDINATE - x));
      const clampedH = roundTwo(Math.min(height, MAX_COORDINATE - y));
      if (clampedW <= 0 || clampedH <= 0) {
        return {
          id: template.id,
          anchor,
          visibility: "hidden-out-of-bounds",
          mark: null,
          control,
          matchCount: 1,
          reason: "Target scrolled out of view.",
        };
      }
      return {
        id: template.id,
        anchor,
        visibility: "visible",
        mark: {
          id: template.id,
          kind: template.kind,
          x,
          y,
          width: clampedW,
          height: clampedH,
        },
        control,
        matchCount: 1,
        reason: resolution.reason,
      };
    }

    case "label": {
      const text = template.text.trim();
      if (!text) {
        return {
          id: template.id,
          anchor,
          visibility: "hidden-missing",
          mark: null,
          control,
          matchCount: 1,
          reason: "Caption text is empty.",
        };
      }
      const x = clampCoord(anchorPoint.x + (template.dx ?? 0));
      const y = clampCoord(anchorPoint.y + (template.dy ?? 0));
      return {
        id: template.id,
        anchor,
        visibility: "visible",
        mark: {
          id: template.id,
          kind: "label",
          x,
          y,
          text,
        },
        control,
        matchCount: 1,
        reason: resolution.reason,
      };
    }

    case "step": {
      const x = clampCoord(anchorPoint.x + (template.dx ?? 0));
      const y = clampCoord(anchorPoint.y + (template.dy ?? 0));
      return {
        id: template.id,
        anchor,
        visibility: "visible",
        mark: {
          id: template.id,
          kind: "step",
          x,
          y,
          number: template.number,
        },
        control,
        matchCount: 1,
        reason: resolution.reason,
      };
    }

    case "path":
    case "arrow":
    case "highlighter": {
      const points = template.points.map((pt) => ({
        x: roundTwo(anchorPoint.x + pt.dx),
        y: roundTwo(anchorPoint.y + pt.dy),
      }));
      if (
        points.length < 2 ||
        !points.every((pt) => inProtocolBounds(pt.x, pt.y))
      ) {
        return {
          id: template.id,
          anchor,
          visibility: "hidden-out-of-bounds",
          mark: null,
          control,
          matchCount: 1,
          reason: "Target scrolled out of view.",
        };
      }
      return {
        id: template.id,
        anchor,
        visibility: "visible",
        mark: {
          id: template.id,
          kind: template.kind,
          points,
        },
        control,
        matchCount: 1,
        reason: resolution.reason,
      };
    }
  }
}

/**
 * Attaches an existing protocol mark to an observed control so it follows the
 * control across scroll and layout moves.
 */
export function attachMarkToControl(
  mark: Mark,
  control: ObservedControl,
  offset?: Omit<RelativeOffset, "dx" | "dy">,
): AttachedMark {
  const anchor: ControlAnchor = {
    windowId: control.windowId,
    controlId: control.controlId,
    signature: { role: control.role, label: control.label },
    offset: {
      anchorX: offset?.anchorX ?? 0.5,
      anchorY: offset?.anchorY ?? 0.5,
      dx: 0,
      dy: 0,
    },
  };
  const origin = computeControlAnchorPoint(control.bounds, anchor.offset);

  switch (mark.kind) {
    case "ring":
    case "box": {
      const centreX = mark.x + mark.width / 2;
      const centreY = mark.y + mark.height / 2;
      return {
        anchor,
        template: {
          id: mark.id,
          kind: mark.kind,
          width: mark.width,
          height: mark.height,
          dx: roundTwo(centreX - origin.x),
          dy: roundTwo(centreY - origin.y),
        },
      };
    }

    case "label":
      return {
        anchor,
        template: {
          id: mark.id,
          kind: "label",
          text: mark.text,
          dx: roundTwo(mark.x - origin.x),
          dy: roundTwo(mark.y - origin.y),
        },
      };

    case "step":
      return {
        anchor,
        template: {
          id: mark.id,
          kind: "step",
          number: mark.number,
          dx: roundTwo(mark.x - origin.x),
          dy: roundTwo(mark.y - origin.y),
        },
      };

    case "path":
    case "arrow":
    case "highlighter":
      return {
        anchor,
        template: {
          id: mark.id,
          kind: mark.kind,
          points: mark.points.map((pt) => ({
            dx: roundTwo(pt.x - origin.x),
            dy: roundTwo(pt.y - origin.y),
          })),
        },
      };
  }
}

export function reanchorAttachedMark(
  attached: AttachedMark,
  frame: ObservationFrame,
  options?: AnchorResolutionOptions,
): ResolvedAnchoredMark {
  return projectAnchoredMark(
    attached.template,
    attached.anchor,
    frame,
    options,
  );
}

/**
 * Attaches a user manual ink mark (stroke, step stamp, or caption) to an
 * observed control so manual drawings re-anchor across scroll and move events.
 */
export function attachManualMarkToControl(
  mark: ManualMark,
  control: ObservedControl,
  offset?: Omit<RelativeOffset, "dx" | "dy">,
): AttachedManualMark {
  const anchor: ControlAnchor = {
    windowId: control.windowId,
    controlId: control.controlId,
    signature: { role: control.role, label: control.label },
    offset: {
      anchorX: offset?.anchorX ?? 0.5,
      anchorY: offset?.anchorY ?? 0.5,
      dx: 0,
      dy: 0,
    },
  };
  const origin = computeControlAnchorPoint(control.bounds, anchor.offset);

  switch (mark.kind) {
    case "stroke":
      return {
        anchor,
        template: {
          id: mark.id,
          kind: "stroke",
          colour: mark.colour,
          strokeWidth: mark.strokeWidth,
          state: mark.state,
          createdAt: mark.createdAt,
          points: mark.points.map((pt) => ({
            dx: roundTwo(pt.x - origin.x),
            dy: roundTwo(pt.y - origin.y),
            pressure: pt.pressure,
            timestamp: pt.timestamp,
          })),
        },
      };

    case "step":
      return {
        anchor,
        template: {
          id: mark.id,
          kind: "step",
          colour: mark.colour,
          number: mark.number,
          createdAt: mark.createdAt,
          dx: roundTwo(mark.x - origin.x),
          dy: roundTwo(mark.y - origin.y),
        },
      };

    case "caption":
      return {
        anchor,
        template: {
          id: mark.id,
          kind: "caption",
          colour: mark.colour,
          text: mark.text,
          createdAt: mark.createdAt,
          dx: roundTwo(mark.x - origin.x),
          dy: roundTwo(mark.y - origin.y),
        },
      };
  }
}

export function reanchorManualMark(
  attached: AttachedManualMark,
  frame: ObservationFrame,
  options?: AnchorResolutionOptions,
): ResolvedManualMark {
  const resolution = resolveControlAnchor(attached.anchor, frame, options);
  const { template } = attached;
  if (
    resolution.visibility !== "visible" ||
    !resolution.control ||
    !resolution.anchorPoint
  ) {
    return {
      id: template.id,
      anchor: attached.anchor,
      visibility: resolution.visibility,
      mark: null,
      control: resolution.control,
      matchCount: resolution.matchCount,
      reason: resolution.reason,
    };
  }

  const origin = resolution.anchorPoint;

  switch (template.kind) {
    case "stroke": {
      const points = template.points.map((pt) => ({
        x: roundTwo(origin.x + pt.dx),
        y: roundTwo(origin.y + pt.dy),
        pressure: pt.pressure,
        timestamp: pt.timestamp,
      }));
      if (
        points.length === 0 ||
        !points.every((pt) => inProtocolBounds(pt.x, pt.y))
      ) {
        return {
          id: template.id,
          anchor: attached.anchor,
          visibility: "hidden-out-of-bounds",
          mark: null,
          control: resolution.control,
          matchCount: 1,
          reason: "Target scrolled out of view.",
        };
      }
      return {
        id: template.id,
        anchor: attached.anchor,
        visibility: "visible",
        mark: {
          id: template.id,
          layer: "user",
          kind: "stroke",
          colour: template.colour,
          points,
          strokeWidth: template.strokeWidth,
          state: template.state,
          createdAt: template.createdAt,
        },
        control: resolution.control,
        matchCount: 1,
        reason: resolution.reason,
      };
    }

    case "step": {
      const x = roundTwo(origin.x + template.dx);
      const y = roundTwo(origin.y + template.dy);
      if (!inProtocolBounds(x, y)) {
        return {
          id: template.id,
          anchor: attached.anchor,
          visibility: "hidden-out-of-bounds",
          mark: null,
          control: resolution.control,
          matchCount: 1,
          reason: "Target scrolled out of view.",
        };
      }
      return {
        id: template.id,
        anchor: attached.anchor,
        visibility: "visible",
        mark: {
          id: template.id,
          layer: "user",
          kind: "step",
          colour: template.colour,
          x,
          y,
          number: template.number,
          createdAt: template.createdAt,
        },
        control: resolution.control,
        matchCount: 1,
        reason: resolution.reason,
      };
    }

    case "caption": {
      const x = roundTwo(origin.x + template.dx);
      const y = roundTwo(origin.y + template.dy);
      if (!inProtocolBounds(x, y)) {
        return {
          id: template.id,
          anchor: attached.anchor,
          visibility: "hidden-out-of-bounds",
          mark: null,
          control: resolution.control,
          matchCount: 1,
          reason: "Target scrolled out of view.",
        };
      }
      return {
        id: template.id,
        anchor: attached.anchor,
        visibility: "visible",
        mark: {
          id: template.id,
          layer: "user",
          kind: "caption",
          colour: template.colour,
          x,
          y,
          text: template.text,
          createdAt: template.createdAt,
        },
        control: resolution.control,
        matchCount: 1,
        reason: resolution.reason,
      };
    }
  }
}

function defaultStepTemplates(
  step: WalkthroughStep,
  stepIndex: number,
): AnchoredMarkTemplate[] {
  const stepNumber = step.stepNumber ?? stepIndex + 1;
  return [
    { id: `${step.id}-ring`, kind: "ring", padding: DEFAULT_HUG_PADDING },
    {
      id: `${step.id}-step`,
      kind: "step",
      number: stepNumber,
      dx: -42,
      dy: -32,
    },
    {
      id: `${step.id}-caption`,
      kind: "label",
      text: step.caption,
      dx: 0,
      dy: 46,
    },
  ];
}

/**
 * Guide-only multi-step tracked walkthrough controller.
 * Purely projects anchored ink from observation frames; never injects input.
 */
export class WalkthroughController {
  readonly #definition: WalkthroughDefinition;
  readonly #options: AnchorResolutionOptions;
  #stepIndex: number;
  #lastFrame: ObservationFrame | null = null;
  #listeners = new Set<() => void>();
  #snapshot: WalkthroughSnapshot | null = null;

  constructor(
    definition: WalkthroughDefinition,
    options?: AnchorResolutionOptions,
  ) {
    this.#definition = {
      id: definition.id,
      title: definition.title,
      steps: [...definition.steps],
    };
    this.#options = { ...options };
    this.#stepIndex = this.#definition.steps.length > 0 ? 0 : -1;
  }

  subscribe(listener: () => void): () => void {
    this.#listeners.add(listener);
    return () => {
      this.#listeners.delete(listener);
    };
  }

  #notify(): void {
    this.#snapshot = null;
    for (const listener of this.#listeners) listener();
  }

  getSnapshot(): WalkthroughSnapshot {
    if (this.#snapshot) return this.#snapshot;

    const stepCount = this.#definition.steps.length;
    if (stepCount === 0 || this.#stepIndex < 0) {
      this.#snapshot = Object.freeze({
        walkthroughId: this.#definition.id,
        title: this.#definition.title,
        stepIndex: -1,
        stepCount: 0,
        step: null,
        canPrevious: false,
        canNext: false,
        status: "empty",
        statusText: "No walkthrough steps loaded.",
        resolvedMarks: [],
        visibleMarks: [],
        observationRevision: this.#lastFrame?.revision ?? null,
      });
      return this.#snapshot;
    }

    const step = this.#definition.steps[this.#stepIndex]!;
    const canPrevious = this.#stepIndex > 0;
    const canNext = this.#stepIndex < stepCount - 1;

    if (!this.#lastFrame) {
      this.#snapshot = Object.freeze({
        walkthroughId: this.#definition.id,
        title: this.#definition.title,
        stepIndex: this.#stepIndex,
        stepCount,
        step,
        canPrevious,
        canNext,
        status: "ready",
        statusText: `Step ${this.#stepIndex + 1} of ${stepCount}: ${step.title}`,
        resolvedMarks: [],
        visibleMarks: [],
        observationRevision: null,
      });
      return this.#snapshot;
    }

    const templates = step.marks ?? defaultStepTemplates(step, this.#stepIndex);
    const resolvedMarks = templates.map((template) =>
      projectAnchoredMark(
        template,
        step.anchor,
        this.#lastFrame!,
        this.#options,
      ),
    );
    const visibleMarks = resolvedMarks
      .map((item) => item.mark)
      .filter((mark): mark is Mark => mark !== null);

    const firstHidden = resolvedMarks.find(
      (item) => item.visibility !== "visible",
    );
    const status: WalkthroughStatus =
      visibleMarks.length > 0 && !firstHidden
        ? "visible"
        : firstHidden
          ? firstHidden.visibility
          : "visible";

    const statusText =
      status === "visible"
        ? `Step ${this.#stepIndex + 1} of ${stepCount}: ${step.title}`
        : firstHidden!.reason;

    this.#snapshot = Object.freeze({
      walkthroughId: this.#definition.id,
      title: this.#definition.title,
      stepIndex: this.#stepIndex,
      stepCount,
      step,
      canPrevious,
      canNext,
      status,
      statusText,
      resolvedMarks,
      visibleMarks,
      observationRevision: this.#lastFrame.revision,
    });
    return this.#snapshot;
  }

  updateObservation(frame: ObservationFrame): WalkthroughSnapshot {
    this.#lastFrame = frame;
    this.#notify();
    return this.getSnapshot();
  }

  next(): WalkthroughSnapshot {
    if (this.#stepIndex < this.#definition.steps.length - 1) {
      this.#stepIndex += 1;
      this.#notify();
    }
    return this.getSnapshot();
  }

  previous(): WalkthroughSnapshot {
    if (this.#stepIndex > 0) {
      this.#stepIndex -= 1;
      this.#notify();
    }
    return this.getSnapshot();
  }

  goTo(index: number): WalkthroughSnapshot {
    if (
      Number.isSafeInteger(index) &&
      index >= 0 &&
      index < this.#definition.steps.length &&
      index !== this.#stepIndex
    ) {
      this.#stepIndex = index;
      this.#notify();
    }
    return this.getSnapshot();
  }

  reset(): WalkthroughSnapshot {
    const target = this.#definition.steps.length > 0 ? 0 : -1;
    if (this.#stepIndex !== target) {
      this.#stepIndex = target;
      this.#notify();
    }
    return this.getSnapshot();
  }
}
