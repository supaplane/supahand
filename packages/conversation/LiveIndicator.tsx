import { Button } from "../../design";
import type { LiveState } from "./live";
import "./live-indicator.css";

const status = {
  connecting: "Connecting to",
  sharing: "Sharing live audio with",
  muted: "Muted. Nothing is being sent to",
  paused: "Paused. Nothing is being sent to",
} as const;

/** Consent prompt and live-sharing indicator. Render it wherever Guide is visible. */
export function LiveIndicator({
  state,
  accept,
  decline,
  setMuted,
  disconnect,
}: {
  state: LiveState;
  accept(): void;
  decline(): void;
  setMuted(muted: boolean): void;
  disconnect(): void;
}) {
  if (state.phase === "off") {
    if (state.consent === "requested")
      return (
        <section className="live-indicator" aria-label="Start live sharing?">
          <p>
            Share live audio with {state.destination}? Your microphone is sent
            until you disconnect.
          </p>
          <div>
            <Button icon="mic" variant="primary" onClick={accept}>
              Start sharing
            </Button>
            <Button onClick={decline}>Not now</Button>
          </div>
        </section>
      );
    return state.error ? (
      <p className="live-indicator" role="alert">
        {state.error}
      </p>
    ) : null;
  }
  const indicator = state.indicator as keyof typeof status;
  return (
    <section
      className="live-indicator"
      aria-label="Live sharing"
      data-indicator={indicator}
    >
      <p role="status">
        {status[indicator]} {state.destination}
      </p>
      <meter
        aria-label="Microphone input level"
        min={0}
        max={1}
        value={state.level}
      />
      <div>
        <Button
          icon={state.muted ? "muted" : "sound"}
          aria-pressed={state.muted}
          onClick={() => setMuted(!state.muted)}
        >
          Mute
        </Button>
        <Button icon="stop" variant="danger" onClick={disconnect}>
          Disconnect
        </Button>
      </div>
    </section>
  );
}
