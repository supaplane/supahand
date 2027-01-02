import { Button, Keycap, Status } from "../../design";
import {
  INK_COLOURS,
  MANUAL_TOOLS,
  type InkColour,
  type LayeredInkSnapshot,
  type ManualTool,
} from "./manual";
import type { WalkthroughSnapshot } from "./walkthrough";
import "./toolbar.css";

export interface ManualInkToolbarProps {
  snapshot: LayeredInkSnapshot;
  onSelectTool: (tool: ManualTool) => void;
  onSelectColour: (colour: InkColour) => void;
  onUndoUser: () => void;
  onClearUser: () => void;
  onUndoAssistant: () => void;
  onClearAssistant: () => void;
}

/**
 * Accessible Fold toolbar for manual ink tools, semantic Fold colours,
 * and independent user vs assistant (Guide) layer removal.
 */
export function ManualInkToolbar({
  snapshot,
  onSelectTool,
  onSelectColour,
  onUndoUser,
  onClearUser,
  onUndoAssistant,
  onClearAssistant,
}: ManualInkToolbarProps) {
  const userCount = snapshot.userMarks.length;
  const assistantCount = snapshot.assistantMarks.length;
  const wet = snapshot.activeStroke !== null;

  return (
    <div
      className="fold-ink-toolbar"
      role="toolbar"
      aria-label="Manual ink tools"
    >
      <div className="fold-ink-group" role="group" aria-label="Ink mode">
        {MANUAL_TOOLS.map((tool) => (
          <Button
            key={tool.id}
            aria-pressed={snapshot.tool === tool.id}
            onClick={() => onSelectTool(tool.id)}
          >
            {tool.label} <Keycap>{tool.shortcut}</Keycap>
          </Button>
        ))}
      </div>

      <div
        className="fold-ink-colours"
        role="radiogroup"
        aria-label="Ink colour"
      >
        {INK_COLOURS.map((colour) => (
          <button
            key={colour.id}
            type="button"
            role="radio"
            className="fold-ink-swatch"
            aria-checked={snapshot.colour === colour.id}
            aria-label={`${colour.label} ink: ${colour.meaning}`}
            onClick={() => onSelectColour(colour.id)}
          >
            <span
              className="fold-ink-dot"
              data-ink-colour={colour.id}
              aria-hidden="true"
            />
            {colour.label}
          </button>
        ))}
      </div>

      <div
        className="fold-ink-layer-actions"
        role="group"
        aria-label="Layer actions"
      >
        <Button
          icon="undo"
          onClick={onUndoUser}
          disabled={!snapshot.canUndoUser && !wet}
        >
          Undo my ink
        </Button>
        <Button
          variant="danger"
          icon="clear"
          onClick={onClearUser}
          disabled={!snapshot.hasUserInk}
        >
          Clear my ink
        </Button>
        <Button
          icon="undo"
          onClick={onUndoAssistant}
          disabled={!snapshot.canUndoAssistant}
        >
          Undo Guide
        </Button>
        <Button
          variant="danger"
          icon="clear"
          onClick={onClearAssistant}
          disabled={!snapshot.hasAssistantInk}
        >
          Clear Guide
        </Button>
      </div>

      <div className="fold-ink-meta" aria-live="polite">
        <Status tone={wet ? "live" : userCount > 0 ? "success" : "neutral"}>
          {wet
            ? "Drawing wet stroke"
            : `My ink: ${userCount} · Guide ink: ${assistantCount}`}
        </Status>
      </div>
    </div>
  );
}

export interface WalkthroughControlsProps {
  snapshot: WalkthroughSnapshot;
  onPrevious: () => void;
  onNext: () => void;
  onReset?: () => void;
}

/**
 * Accessible Fold stepper for Guide-only tracked walkthroughs.
 * Navigates steps without injecting any OS or target input.
 */
export function WalkthroughControls({
  snapshot,
  onPrevious,
  onNext,
  onReset,
}: WalkthroughControlsProps) {
  const tone =
    snapshot.status === "visible"
      ? "live"
      : snapshot.status === "hidden-ambiguous" ||
          snapshot.status === "hidden-occluded" ||
          snapshot.status === "hidden-out-of-bounds" ||
          snapshot.status === "hidden-missing"
        ? "error"
        : "neutral";

  return (
    <section
      className="fold-walkthrough-bar"
      aria-label={`Walkthrough: ${snapshot.title}`}
    >
      <div className="fold-walkthrough-meta" aria-live="polite">
        <span className="fold-walkthrough-title">{snapshot.title}</span>
        <span className="fold-walkthrough-progress">
          {snapshot.stepCount > 0
            ? `Step ${snapshot.stepIndex + 1} of ${snapshot.stepCount}`
            : "No steps"}
        </span>
        <Status tone={tone}>{snapshot.statusText}</Status>
      </div>

      <div
        className="fold-walkthrough-nav"
        role="group"
        aria-label="Walkthrough navigation"
      >
        <Button onClick={onPrevious} disabled={!snapshot.canPrevious}>
          Previous
        </Button>
        <Button variant="primary" onClick={onNext} disabled={!snapshot.canNext}>
          Next
        </Button>
        {onReset ? (
          <Button
            variant="quiet"
            onClick={onReset}
            disabled={snapshot.stepIndex <= 0}
          >
            Restart
          </Button>
        ) : null}
      </div>
    </section>
  );
}
