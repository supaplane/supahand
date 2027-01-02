import type { CSSProperties } from "react";
import type { Mark } from "../protocol";
import {
  LABEL_HEIGHT,
  LABEL_RADIUS,
  measureLabelWidth,
  resolveInkColour,
  stepBadgeRadius,
  type ManualMark,
  type ManualStrokeMark,
} from "./manual";

export * from "./manual";
export * from "./walkthrough";

type Point = { x: number; y: number };

export interface InkProps {
  /** Assistant (Guide) marks rendered in the separated assistant ink layer. */
  marks?: readonly Mark[];
  /** User (manual) marks rendered in the separated user ink layer. */
  userMarks?: readonly ManualMark[];
  /** Active wet freehand stroke while the pointer is down. */
  activeStroke?: ManualStrokeMark | null;
  viewBox?: string;
}

const ACCENT = "var(--fold-accent, #e8b33d)";
const TEXT_ON_ACCENT = "var(--fold-text-on-accent, #0a0a0a)";
const LABEL_BG = "var(--fold-bg-elevated, #242424)";
const LABEL_TEXT = "var(--fold-text-primary, #f5f0e8)";
const FONT_FAMILY = "var(--fold-font-mono, monospace)";

const MANUAL_LABEL_BG = "var(--fold-bg-elevated)";
const MANUAL_LABEL_TEXT = "var(--fold-text-primary)";
const MANUAL_FONT_FAMILY = "var(--fold-font-mono)";
const WET_OPACITY = "var(--ink-wet-opacity)";
const DRY_OPACITY = "var(--ink-dry-opacity)";

const STROKE_WIDTH = 3;
const HIGHLIGHTER_WIDTH = 18;
const HIGHLIGHTER_OPACITY = 0.32;
const BOX_RADIUS = 8;
const ARROW_HEAD_LENGTH = 12;
const ARROW_HEAD_SPREAD = Math.PI / 6;

const OVERLAY_STYLE: CSSProperties = {
  position: "absolute",
  inset: 0,
  width: "100%",
  height: "100%",
  pointerEvents: "none",
  userSelect: "none",
};

function fmt(value: number): string {
  const rounded = Math.round(value * 100) / 100;
  return String(rounded === 0 ? 0 : rounded);
}

/**
 * Builds a smooth SVG path in logical CSS pixels.
 * - 2 points: straight segment
 * - 3 points: quadratic Bézier curve using the middle point as control point
 * - 4+ points: C1-continuous midpoint quadratic Bézier spline
 */
function buildSmoothPath(points: readonly Point[]): string {
  const count = points.length;
  if (count === 0) return "";
  const first = points[0]!;
  if (count === 1)
    return `M ${fmt(first.x)} ${fmt(first.y)} L ${fmt(first.x)} ${fmt(first.y)}`;
  if (count === 2) {
    const second = points[1]!;
    return `M ${fmt(first.x)} ${fmt(first.y)} L ${fmt(second.x)} ${fmt(second.y)}`;
  }

  const segments: string[] = [`M ${fmt(first.x)} ${fmt(first.y)}`];
  for (let i = 1; i < count - 2; i += 1) {
    const curr = points[i]!;
    const next = points[i + 1]!;
    const midX = (curr.x + next.x) / 2;
    const midY = (curr.y + next.y) / 2;
    segments.push(`Q ${fmt(curr.x)} ${fmt(curr.y)} ${fmt(midX)} ${fmt(midY)}`);
  }

  const control = points[count - 2]!;
  const end = points[count - 1]!;
  segments.push(
    `Q ${fmt(control.x)} ${fmt(control.y)} ${fmt(end.x)} ${fmt(end.y)}`,
  );
  return segments.join(" ");
}

/**
 * Builds an open chevron arrowhead aligned to the arrival tangent of the path.
 */
function buildArrowHead(points: readonly Point[]): string {
  if (points.length < 2) return "";
  const tip = points[points.length - 1]!;
  let prev: Point | undefined;
  for (let i = points.length - 2; i >= 0; i -= 1) {
    const candidate = points[i]!;
    if (Math.hypot(tip.x - candidate.x, tip.y - candidate.y) > 1e-6) {
      prev = candidate;
      break;
    }
  }
  if (!prev) return "";

  const angle = Math.atan2(tip.y - prev.y, tip.x - prev.x);
  const w1x = tip.x - Math.cos(angle - ARROW_HEAD_SPREAD) * ARROW_HEAD_LENGTH;
  const w1y = tip.y - Math.sin(angle - ARROW_HEAD_SPREAD) * ARROW_HEAD_LENGTH;
  const w2x = tip.x - Math.cos(angle + ARROW_HEAD_SPREAD) * ARROW_HEAD_LENGTH;
  const w2y = tip.y - Math.sin(angle + ARROW_HEAD_SPREAD) * ARROW_HEAD_LENGTH;

  return `M ${fmt(w1x)} ${fmt(w1y)} L ${fmt(tip.x)} ${fmt(tip.y)} L ${fmt(w2x)} ${fmt(w2y)}`;
}

function renderMark(mark: Mark) {
  switch (mark.kind) {
    case "ring": {
      const width = Math.max(0, mark.width);
      const height = Math.max(0, mark.height);
      if (width === 0 || height === 0) return null;
      const rx = width / 2;
      const ry = height / 2;
      return (
        <g key={mark.id} data-mark-id={mark.id} data-mark-kind="ring">
          <ellipse
            cx={mark.x + rx}
            cy={mark.y + ry}
            rx={rx}
            ry={ry}
            fill="none"
            stroke={ACCENT}
            strokeWidth={STROKE_WIDTH}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </g>
      );
    }

    case "box": {
      const width = Math.max(0, mark.width);
      const height = Math.max(0, mark.height);
      if (width === 0 || height === 0) return null;
      const radius = Math.min(BOX_RADIUS, width / 2, height / 2);
      return (
        <g key={mark.id} data-mark-id={mark.id} data-mark-kind="box">
          <rect
            x={mark.x}
            y={mark.y}
            width={width}
            height={height}
            rx={radius}
            ry={radius}
            fill="none"
            stroke={ACCENT}
            strokeWidth={STROKE_WIDTH}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </g>
      );
    }

    case "label": {
      if (!mark.text.trim()) return null;
      const width = measureLabelWidth(mark.text);
      return (
        <g key={mark.id} data-mark-id={mark.id} data-mark-kind="label">
          <rect
            x={mark.x - width / 2}
            y={mark.y - LABEL_HEIGHT / 2}
            width={width}
            height={LABEL_HEIGHT}
            rx={LABEL_RADIUS}
            ry={LABEL_RADIUS}
            fill={LABEL_BG}
            stroke={ACCENT}
            strokeWidth={1.5}
          />
          <text
            x={mark.x}
            y={mark.y}
            textAnchor="middle"
            dominantBaseline="central"
            fill={LABEL_TEXT}
            fontFamily={FONT_FAMILY}
            fontSize={13}
            fontWeight={600}
          >
            {mark.text}
          </text>
        </g>
      );
    }

    case "step": {
      const text = String(mark.number);
      const radius = stepBadgeRadius(mark.number);
      return (
        <g key={mark.id} data-mark-id={mark.id} data-mark-kind="step">
          <circle
            cx={mark.x}
            cy={mark.y}
            r={radius}
            fill={ACCENT}
            stroke={ACCENT}
            strokeWidth={1.5}
          />
          <text
            x={mark.x}
            y={mark.y}
            textAnchor="middle"
            dominantBaseline="central"
            fill={TEXT_ON_ACCENT}
            fontFamily={FONT_FAMILY}
            fontSize={13}
            fontWeight={600}
          >
            {text}
          </text>
        </g>
      );
    }

    case "path": {
      const d = buildSmoothPath(mark.points);
      if (!d) return null;
      return (
        <g key={mark.id} data-mark-id={mark.id} data-mark-kind="path">
          <path
            d={d}
            fill="none"
            stroke={ACCENT}
            strokeWidth={STROKE_WIDTH}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </g>
      );
    }

    case "arrow": {
      if (mark.points.length < 2) return null;
      const shaft = buildSmoothPath(mark.points);
      const head = buildArrowHead(mark.points);
      return (
        <g key={mark.id} data-mark-id={mark.id} data-mark-kind="arrow">
          <path
            d={shaft}
            fill="none"
            stroke={ACCENT}
            strokeWidth={STROKE_WIDTH}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          {head ? (
            <path
              d={head}
              fill="none"
              stroke={ACCENT}
              strokeWidth={STROKE_WIDTH}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          ) : null}
        </g>
      );
    }

    case "highlighter": {
      const d = buildSmoothPath(mark.points);
      if (!d) return null;
      return (
        <g key={mark.id} data-mark-id={mark.id} data-mark-kind="highlighter">
          <path
            d={d}
            fill="none"
            stroke={ACCENT}
            strokeWidth={HIGHLIGHTER_WIDTH}
            strokeOpacity={HIGHLIGHTER_OPACITY}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </g>
      );
    }

    default: {
      const exhaustive: never = mark;
      return exhaustive;
    }
  }
}

function renderManualMark(mark: ManualMark) {
  const { stroke, text: textOnColour } = resolveInkColour(mark.colour);

  switch (mark.kind) {
    case "stroke": {
      const d = buildSmoothPath(mark.points);
      if (!d) return null;
      const baseWidth = Number.isFinite(mark.strokeWidth)
        ? Math.max(1, mark.strokeWidth)
        : STROKE_WIDTH;
      const renderedWidth =
        mark.state === "dry"
          ? Math.max(1, Math.round(baseWidth * 0.92 * 100) / 100)
          : baseWidth;
      return (
        <g
          key={mark.id}
          data-mark-id={mark.id}
          data-mark-kind="stroke"
          data-ink-layer="user"
          data-ink-colour={mark.colour}
          data-ink-state={mark.state}
        >
          <path
            d={d}
            fill="none"
            stroke={stroke}
            strokeWidth={renderedWidth}
            strokeOpacity={mark.state === "wet" ? WET_OPACITY : DRY_OPACITY}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </g>
      );
    }

    case "step": {
      const text = String(mark.number);
      const radius = stepBadgeRadius(mark.number);
      return (
        <g
          key={mark.id}
          data-mark-id={mark.id}
          data-mark-kind="step"
          data-ink-layer="user"
          data-ink-colour={mark.colour}
        >
          <circle
            cx={mark.x}
            cy={mark.y}
            r={radius}
            fill={stroke}
            stroke={stroke}
            strokeWidth={1.5}
          />
          <text
            x={mark.x}
            y={mark.y}
            textAnchor="middle"
            dominantBaseline="central"
            fill={textOnColour}
            fontFamily={MANUAL_FONT_FAMILY}
            fontSize={13}
            fontWeight={600}
          >
            {text}
          </text>
        </g>
      );
    }

    case "caption": {
      const trimmed = mark.text.trim();
      if (!trimmed) return null;
      const width = measureLabelWidth(trimmed);
      return (
        <g
          key={mark.id}
          data-mark-id={mark.id}
          data-mark-kind="caption"
          data-ink-layer="user"
          data-ink-colour={mark.colour}
        >
          <rect
            x={mark.x - width / 2}
            y={mark.y - LABEL_HEIGHT / 2}
            width={width}
            height={LABEL_HEIGHT}
            rx={LABEL_RADIUS}
            ry={LABEL_RADIUS}
            fill={MANUAL_LABEL_BG}
            stroke={stroke}
            strokeWidth={1.5}
          />
          <text
            x={mark.x}
            y={mark.y}
            textAnchor="middle"
            dominantBaseline="central"
            fill={MANUAL_LABEL_TEXT}
            fontFamily={MANUAL_FONT_FAMILY}
            fontSize={13}
            fontWeight={600}
          >
            {trimmed}
          </text>
        </g>
      );
    }

    default: {
      const exhaustive: never = mark;
      return exhaustive;
    }
  }
}

export function Ink({
  marks = [],
  userMarks = [],
  activeStroke = null,
  viewBox,
}: InkProps) {
  return (
    <svg
      viewBox={viewBox}
      aria-hidden="true"
      focusable="false"
      width="100%"
      height="100%"
      pointerEvents="none"
      style={OVERLAY_STYLE}
    >
      <g data-ink-layer="assistant">{marks.map(renderMark)}</g>
      <g data-ink-layer="user">
        {userMarks.map(renderManualMark)}
        {activeStroke ? renderManualMark(activeStroke) : null}
      </g>
    </svg>
  );
}
