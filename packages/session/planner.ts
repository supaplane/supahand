import {
  isSecureControl,
  resolveLocalPrompt,
  type ControlTarget,
  type DisambiguationState,
  type LocalResolution,
  type Rect,
} from "./resolver";

export type ObservationTier =
  | "tier0-local-deterministic"
  | "tier1-ax-text-only"
  | "tier2-selective-crop"
  | "tier2-capture-unavailable";

export type CoordinateScaleHint = "pixels" | "0..1000" | "0..1";

export type IndexedControl = {
  index: number;
  id: string;
  name: string;
  role: string;
  bounds: Rect;
};

export type TreeDiff = {
  changed: boolean;
  added: readonly string[];
  removed: readonly string[];
  moved: readonly string[];
  fingerprint: string;
};

export type CropPlan = {
  mode: "coarse" | "fine";
  rect: Rect;
  maxEdgePx: number;
  requiresConsent: boolean;
  reason: string;
};

export type GuidancePlan =
  | {
      tier: "tier0-local-deterministic";
      needsModel: false;
      needsScreenshot: false;
      resolution: Exclude<LocalResolution, { kind: "prompt" }>;
      estimatedPayloadTokens: 0;
    }
  | {
      tier: "tier1-ax-text-only";
      needsModel: true;
      needsScreenshot: false;
      prompt: string;
      indexedControls: readonly IndexedControl[];
      compactContext: string;
      contextSummary: string;
      treeDiff: TreeDiff;
      estimatedPayloadTokens: number;
      reason: string;
    }
  | {
      tier: "tier2-selective-crop";
      needsModel: true;
      needsScreenshot: true;
      prompt: string;
      indexedControls: readonly IndexedControl[];
      compactContext: string;
      contextSummary: string;
      crop: CropPlan;
      treeDiff: TreeDiff;
      estimatedPayloadTokens: number;
      reason: string;
    }
  | {
      tier: "tier2-capture-unavailable";
      needsModel: false;
      needsScreenshot: true;
      prompt: string;
      message: string;
      estimatedPayloadTokens: 0;
    };

export type PlanRequest = {
  rawPrompt: string;
  controls: readonly ControlTarget[];
  windowBounds: Rect;
  surfaceLabel?: string;
  coordinateScale?: CoordinateScaleHint;
  captureAvailable?: boolean;
  previousControls?: readonly ControlTarget[];
  pendingDisambiguation?: DisambiguationState | null;
  surfaceOpaque?: boolean;
  focusRegion?: Rect;
};

const VISUAL_INTENT_PATTERN =
  /\b(colou?r|icon|image|picture|photo|chart|graph|diagram|canvas|screenshot|looks? like|visual|pixel|shape|drawing|avatar|thumbnail|red|green|blue|yellow|amber|grey|gray)\b/i;

function sanitiseControls(controls: readonly ControlTarget[]): ControlTarget[] {
  return controls.filter((c) => !isSecureControl(c));
}

function controlKey(control: ControlTarget): string {
  const b = control.bounds;
  return `${control.id}|${control.name}|${control.role ?? "control"}|${Math.round(b.x)},${Math.round(b.y)},${Math.round(b.width)},${Math.round(b.height)}`;
}

export function diffControlTree(
  previous: readonly ControlTarget[] | undefined,
  current: readonly ControlTarget[],
): TreeDiff {
  const safeCurrent = sanitiseControls(current);
  const fingerprint = safeCurrent.map(controlKey).join(";");

  if (!previous) {
    return {
      changed: true,
      added: safeCurrent.map((c) => c.id),
      removed: [],
      moved: [],
      fingerprint,
    };
  }

  const safePrev = sanitiseControls(previous);
  const prevMap = new Map(safePrev.map((c) => [c.id, c]));
  const currMap = new Map(safeCurrent.map((c) => [c.id, c]));

  const added: string[] = [];
  const removed: string[] = [];
  const moved: string[] = [];

  for (const [id, curr] of currMap) {
    const prev = prevMap.get(id);
    if (!prev) {
      added.push(id);
    } else if (controlKey(prev) !== controlKey(curr)) {
      moved.push(id);
    }
  }
  for (const id of prevMap.keys()) {
    if (!currMap.has(id)) removed.push(id);
  }

  return {
    changed: added.length > 0 || removed.length > 0 || moved.length > 0,
    added,
    removed,
    moved,
    fingerprint,
  };
}

function scaleValue(
  value: number,
  axisLength: number,
  scale: CoordinateScaleHint,
): number {
  if (scale === "0..1000") {
    return axisLength > 0 ? Math.round((value / axisLength) * 1000) : 0;
  }
  if (scale === "0..1") {
    return axisLength > 0 ? Math.round((value / axisLength) * 10000) / 10000 : 0;
  }
  return Math.round(value);
}

/**
 * Serialises visible non-secure controls as escaped JSON rows (without internal IDs)
 * in the target model's exact coordinate scale, plus numeric refs for Set-of-Mark targeting.
 */
export function buildCompactControlContext(
  controls: readonly ControlTarget[],
  options: {
    maxControls?: number;
    scale?: CoordinateScaleHint;
    viewport?: { width: number; height: number };
    surfaceLabel?: string;
  } = {},
): {
  indexedControls: IndexedControl[];
  compactContext: string;
  contextSummary: string;
  estimatedTokens: number;
} {
  const maxControls = options.maxControls ?? 64;
  const scale = options.scale ?? "pixels";
  const viewport = options.viewport ?? { width: 1, height: 1 };
  const safe = sanitiseControls(controls).slice(0, maxControls);
  const indexedControls: IndexedControl[] = safe.map((c, idx) => ({
    index: idx + 1,
    id: c.id,
    name: c.name.replace(/\s+/g, " ").trim().slice(0, 80),
    role: (c.role ?? "control").trim().slice(0, 24),
    bounds: {
      x: Math.round(c.bounds.x),
      y: Math.round(c.bounds.y),
      width: Math.round(c.bounds.width),
      height: Math.round(c.bounds.height),
    },
  }));

  const payload = {
    surface: options.surfaceLabel ?? "Practice controls",
    coordinateScale: scale,
    controls: indexedControls.map((c) => ({
      ref: c.index,
      role: c.role,
      name: c.name,
      x: scaleValue(c.bounds.x, viewport.width, scale),
      y: scaleValue(c.bounds.y, viewport.height, scale),
      w: scaleValue(c.bounds.width, viewport.width, scale),
      h: scaleValue(c.bounds.height, viewport.height, scale),
    })),
  };

  const compactContext = JSON.stringify(payload);
  const label = options.surfaceLabel ?? "practice controls";
  const contextSummary = `${indexedControls.length} ${label} (names & positions, no screenshot)`;
  const estimatedTokens = Math.ceil(compactContext.length / 4);
  return { indexedControls, compactContext, contextSummary, estimatedTokens };
}

function clampRectToWindow(rect: Rect, windowBounds: Rect): Rect {
  const x = Math.max(
    windowBounds.x,
    Math.min(rect.x, windowBounds.x + windowBounds.width),
  );
  const y = Math.max(
    windowBounds.y,
    Math.min(rect.y, windowBounds.y + windowBounds.height),
  );
  const maxW = Math.max(1, windowBounds.x + windowBounds.width - x);
  const maxH = Math.max(1, windowBounds.y + windowBounds.height - y);
  return {
    x: Math.round(x),
    y: Math.round(y),
    width: Math.round(Math.max(1, Math.min(rect.width, maxW))),
    height: Math.round(Math.max(1, Math.min(rect.height, maxH))),
  };
}

/**
 * Selects the lowest-latency observation tier for a Guide turn:
 * - Tier 0: Deterministic local resolution (0 inference, 0 screenshots)
 * - Tier 1: Compact AX-tree JSON rows (no screenshot, converted to model's scale)
 * - Tier 2: Selective crop (only when visual detail/opaque canvas needs pixels AND capture is available;
 *   otherwise fails honestly with `tier2-capture-unavailable` instead of pretending to see pixels)
 */
export function planGuidanceTurn(request: PlanRequest): GuidancePlan {
  const resolution = resolveLocalPrompt(
    request.rawPrompt,
    request.controls,
    request.pendingDisambiguation,
  );

  if (resolution.kind !== "prompt") {
    return {
      tier: "tier0-local-deterministic",
      needsModel: false,
      needsScreenshot: false,
      resolution,
      estimatedPayloadTokens: 0,
    };
  }

  const treeDiff = diffControlTree(request.previousControls, request.controls);
  const { indexedControls, compactContext, contextSummary, estimatedTokens } =
    buildCompactControlContext(request.controls, {
      scale: request.coordinateScale,
      viewport: {
        width: request.windowBounds.width,
        height: request.windowBounds.height,
      },
      surfaceLabel: request.surfaceLabel,
    });

  const needsVisualDetail = VISUAL_INTENT_PATTERN.test(resolution.text);
  const axHasCoverage = indexedControls.length > 0 && !request.surfaceOpaque;

  if (axHasCoverage && !needsVisualDetail) {
    return {
      tier: "tier1-ax-text-only",
      needsModel: true,
      needsScreenshot: false,
      prompt: resolution.text,
      indexedControls,
      compactContext,
      contextSummary,
      treeDiff,
      estimatedPayloadTokens:
        estimatedTokens + Math.ceil(resolution.text.length / 4),
      reason:
        "Resolved via compact control list without capturing a screenshot.",
    };
  }

  if (request.captureAvailable === false) {
    return {
      tier: "tier2-capture-unavailable",
      needsModel: false,
      needsScreenshot: true,
      prompt: resolution.text,
      message:
        "I can’t see this window yet. Ask about a named control or enable capture when available.",
      estimatedPayloadTokens: 0,
    };
  }

  const fineRegion = request.focusRegion
    ? clampRectToWindow(request.focusRegion, request.windowBounds)
    : null;
  const crop: CropPlan = fineRegion
    ? {
        mode: "fine",
        rect: fineRegion,
        maxEdgePx: 1024,
        requiresConsent: true,
        reason: "Tight high-detail crop around the requested region.",
      }
    : {
        mode: "coarse",
        rect: clampRectToWindow(request.windowBounds, request.windowBounds),
        maxEdgePx: 768,
        requiresConsent: true,
        reason: needsVisualDetail
          ? "Prompt asks about visual appearance not present in accessibility metadata."
          : "Active window has no accessible controls; coarse downscaled crop needed.",
      };

  const estimatedVisionTokens = crop.mode === "coarse" ? 850 : 520;
  return {
    tier: "tier2-selective-crop",
    needsModel: true,
    needsScreenshot: true,
    prompt: resolution.text,
    indexedControls,
    compactContext,
    contextSummary: `${contextSummary} + ${crop.mode} crop (${crop.rect.width}x${crop.rect.height})`,
    crop,
    treeDiff,
    estimatedPayloadTokens:
      estimatedTokens +
      Math.ceil(resolution.text.length / 4) +
      estimatedVisionTokens,
    reason: crop.reason,
  };
}
