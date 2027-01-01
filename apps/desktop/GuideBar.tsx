import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Button, clapHands, Field, Hands, Icon } from "../../design";
import type { Tier } from "../../packages/providers/catalog";
import type { Mark } from "../../packages/protocol";
import {
  buildMarksForResolution,
  planGuidanceTurn,
  type ControlTarget,
  type DisambiguationState,
} from "../../packages/session";
import { playClap } from "./clap";
import { parseCommand } from "./commands";
import { useProviders, type AIAskResult, type AIStreamEvent } from "./useProviders";
import { useVoice, type PackState } from "./useVoice";

const phaseIcons = {
  idle: "ring",
  drawing: "draw",
  marked: "ring",
  success: "tick",
  error: "warning",
} as const;
export type GuideStatus = { phase: keyof typeof phaseIcons; text: string };
type GuideBarProps = {
  active: boolean;
  canUndo: boolean;
  status: GuideStatus;
  controls: readonly ControlTarget[];
  submit: (command: string) => boolean;
  presentMarks: (marks: Mark[], summary: string, turnKey?: string) => void;
  clear: () => void;
  undo: () => void;
};
const soundKey = "supahand.clap.muted";
function soundEnabled() {
  try {
    return localStorage.getItem(soundKey) !== "yes";
  } catch {
    return true;
  }
}

function VoiceSettings({ pack, device }: { pack: PackState; device: string }) {
  const { phase, percent } = pack;
  const ready = phase === "ready";
  const downloading = phase === "downloading";
  return (
    <div className="voice-panel">
      <strong>On-device voice</strong>
      <p role="status">
        {phase === "checking"
          ? "Checking voice files…"
          : phase === "unavailable"
            ? "Voice isn’t available on this build. Typing still works."
            : ready
              ? "Tap the mic to start and stop, or hold Ctrl Shift Space. Up arrow edits the last prompt."
              : downloading
                ? `Downloading · ${percent}%`
                : (pack.message ??
                  "Download once to speak offline. Your audio stays on this device.")}
      </p>
      {ready && (
        <p className="credit">
          {device || "System default microphone"} · 15s limit
        </p>
      )}
      <p className="credit">
        NVIDIA Parakeet v3 · CC BY 4.0
        <br />
        sherpa-onnx int8 · Hugging Face
      </p>
      {downloading && <progress max={100} value={percent} />}
      {phase !== "checking" && phase !== "unavailable" && (
        <div className="pack-actions">
          {ready ? (
            <Button
              variant="quiet"
              onClick={() => void window.voice.manage("remove")}
            >
              Remove model
            </Button>
          ) : (
            <Button
              variant="quiet"
              onClick={() =>
                void window.voice.manage(downloading ? "pause" : "install")
              }
            >
              {downloading
                ? "Pause"
                : phase === "paused"
                  ? "Resume"
                  : phase === "error"
                    ? "Retry"
                    : "Download · 672 MB"}
            </Button>
          )}
          {(phase === "paused" || phase === "error") && (
            <Button
              variant="quiet"
              onClick={() => void window.voice.manage("remove")}
            >
              Discard
            </Button>
          )}
        </div>
      )}
    </div>
  );
}

function ModelsPanel({
  providers,
}: {
  providers: ReturnType<typeof useProviders>;
}) {
  const { state, activeProvider, scanning } = providers;
  const [tier, setTier] = useState<Tier>(activeProvider.tier);
  const [viewedProviderId, setViewedProviderId] = useState(state.providerId);
  const [secretInput, setSecretInput] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    setTier(activeProvider.tier);
    setViewedProviderId(state.providerId);
  }, [activeProvider.tier, state.providerId]);

  const tierProviders = providers.providersForTier(tier);
  const selected =
    tierProviders.find((p) => p.id === viewedProviderId) ??
    tierProviders.find((p) => p.id === state.providerId) ??
    tierProviders[0];
  const isActive = selected?.id === state.providerId;
  const hasSecret = selected
    ? state.storedSecretIds.includes(selected.id)
    : false;
  const cliInfo = selected ? state.cliStatus[selected.id] : undefined;
  const localInfo = selected
    ? state.localDiscovery.find((d) => d.providerId === selected.id)
    : undefined;

  const billingLabel =
    state.usage.lastBilling === "plan"
      ? "Plan"
      : state.usage.lastBilling === "local"
        ? "Local"
        : "Unknown";

  const storageDetail = state.keychainEncrypted
    ? "stored in OS keychain."
    : "stored for this session only.";

  const statusLine = !selected
    ? ""
    : selected.tier === "local"
      ? localInfo?.error
        ? localInfo.error
        : localInfo && localInfo.models.length > 0
          ? `${localInfo.models.length} local model(s) found on loopback.`
          : "Loopback only. Click Scan to check running local models."
      : selected.tier === "token-plan"
        ? selected.cli
          ? (cliInfo?.detail ?? "Click Scan to detect signed-in CLI sessions.")
          : hasSecret
            ? `Token ${storageDetail}`
            : (cliInfo?.detail ?? "Save a plan token to use this provider.")
        : hasSecret
          ? `API key ${storageDetail}`
          : "Add an API key to use this provider.";

  const showSecretRow = Boolean(
    selected && selected.tier !== "local" && !selected.cli,
  );

  return (
    <div className="models-panel">
      <div className="models-header">
        <strong>Models &amp; plans</strong>
        <Button
          variant="quiet"
          icon="lock"
          aria-pressed={state.localOnly}
          onClick={() =>
            void providers.configure({ localOnly: !state.localOnly })
          }
        >
          Local only
          <span aria-hidden="true" className="switch" />
        </Button>
      </div>
      <div className="tier-tabs" role="tablist" aria-label="Provider tiers">
        {(
          [
            ["token-plan", "Plans"],
            ["local", "Local"],
            ["api-key", "Keys"],
          ] as const
        ).map(([id, label]) => (
          <Button
            key={id}
            role="tab"
            aria-selected={tier === id}
            variant="quiet"
            className="tier-tab"
            onClick={() => {
              setTier(id);
              setSecretInput("");
              setNotice("");
              const first = providers.providersForTier(id)[0];
              if (first) setViewedProviderId(first.id);
            }}
          >
            {label}
          </Button>
        ))}
      </div>
      {selected && (
        <div className="models-fields">
          <label className="select-label">
            <span>Provider</span>
            <select
              aria-label="Provider"
              value={selected.id}
              onChange={(e) => {
                const nextId = e.target.value as typeof selected.id;
                setViewedProviderId(nextId);
                setSecretInput("");
                setNotice("");
                void providers.configure({ providerId: nextId });
              }}
            >
              {tierProviders.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                  {item.id === state.providerId ? " · Active" : ""}
                </option>
              ))}
            </select>
          </label>
          <label className="select-label">
            <span>Model</span>
            <select
              aria-label="Model"
              value={
                isActive && selected.models.some((m) => m.id === state.modelId)
                  ? state.modelId
                  : selected.defaultModel
              }
              onChange={(e) =>
                void providers.configure({
                  providerId: selected.id,
                  modelId: e.target.value,
                })
              }
            >
              {selected.models.map((m, idx) => (
                <option key={m.id} value={m.id}>
                  {m.id}
                  {idx === 0 ? " (Recommended)" : ""}
                </option>
              ))}
            </select>
          </label>
          <p className="credit" role="status">
            {notice || statusLine}
          </p>
          {showSecretRow && (
            <div className="secret-row">
              <input
                type="password"
                aria-label={
                  selected.tier === "token-plan" ? "Plan token" : "API key"
                }
                placeholder={
                  selected.tier === "token-plan"
                    ? "Paste plan token…"
                    : "Paste API key…"
                }
                value={secretInput}
                onChange={(e) => setSecretInput(e.target.value)}
              />
              <Button
                variant="quiet"
                onClick={async () => {
                  if (!secretInput.trim()) return;
                  const ok = await providers.saveSecret(
                    selected.id,
                    secretInput,
                  );
                  setSecretInput("");
                  setNotice(
                    ok
                      ? `Saved (${state.keychainEncrypted ? "OS keychain" : "session only"}).`
                      : "Could not save credential.",
                  );
                }}
              >
                Save
              </Button>
              {hasSecret && (
                <Button
                  variant="quiet"
                  onClick={async () => {
                    await providers.clearSecret(selected.id);
                    setNotice("Credential removed.");
                  }}
                >
                  Clear
                </Button>
              )}
            </div>
          )}
          <div className="pack-actions">
            {!isActive && (
              <Button
                variant="quiet"
                onClick={() =>
                  void providers.configure({
                    providerId: selected.id,
                    modelId: selected.defaultModel,
                  })
                }
              >
                Use
              </Button>
            )}
            <Button
              variant="quiet"
              busy={scanning}
              onClick={() => {
                setNotice("");
                void providers.refresh();
              }}
            >
              {scanning ? "Scanning…" : "Scan"}
            </Button>
            <span className="credit usage-pill">
              {state.usage.requests} req · {state.usage.lastElapsedMs} ms ·{" "}
              {billingLabel}
            </span>
          </div>
        </div>
      )}
    </div>
  );
}

const examples = [
  "Where is the save button?",
  "Connect Search to Save",
  "Switch to light mode",
  "Open models",
];
type Panel = "options" | "voice" | "models" | "help" | null;
type PendingConsent = {
  turnId: number;
  consentId: string;
  destination: string;
  model: string;
  contextSummary: string;
};

export function GuideBar({
  active,
  canUndo,
  status,
  controls,
  submit,
  presentMarks,
  clear,
  undo,
}: GuideBarProps) {
  const [sound, setSound] = useState(soundEnabled);
  const [light, setLight] = useState(
    () => document.documentElement.dataset.theme === "light",
  );
  const [value, setValue] = useState("");
  const [message, setMessage] = useState("");
  const [needsPlanCta, setNeedsPlanCta] = useState(false);
  const [thinking, setThinking] = useState(false);
  const [consent, setConsent] = useState<PendingConsent | null>(null);
  const [disambiguation, setDisambiguation] =
    useState<DisambiguationState | null>(null);
  const [small, setSmall] = useState(false);
  const [panel, setPanel] = useState<Panel>(null);
  const field = useRef<HTMLInputElement>(null);
  const compact = useRef<HTMLButtonElement>(null);
  const allowButton = useRef<HTMLButtonElement>(null);
  const last = useRef("");
  const held = useRef(false);

  // Monotonic turnId guards EVERY streamed mark and async IPC completion against stale draws after Escape/Clear/Stop.
  const turnSeq = useRef(0);
  const activeTurnId = useRef(0);
  const streamedMarks = useRef<Mark[]>([]);
  const streamedReply = useRef("");
  const previousControls = useRef<readonly ControlTarget[] | undefined>(
    undefined,
  );

  const handleStream = useCallback(
    (event: AIStreamEvent) => {
      if (event.turnId !== activeTurnId.current || activeTurnId.current === 0) {
        return;
      }
      if (event.kind === "mark") {
        streamedMarks.current = [...streamedMarks.current, event.mark];
        presentMarks(
          streamedMarks.current,
          streamedReply.current || "Showing Guide marks…",
          `ai-${event.turnId}`,
        );
      } else if (event.kind === "reply") {
        streamedReply.current = streamedReply.current
          ? `${streamedReply.current} ${event.text}`
          : event.text;
        setMessage(streamedReply.current);
      }
    },
    [presentMarks],
  );

  const providers = useProviders(handleStream);
  const voice = useVoice(run, setMessage);
  const busy = voice.mode !== "idle";
  const listening = voice.mode === "listening";

  const endTurn = useCallback(
    (clearNotice = false) => {
      activeTurnId.current = 0;
      streamedMarks.current = [];
      streamedReply.current = "";
      providers.cancel();
      setThinking(false);
      setConsent(null);
      if (clearNotice) {
        setMessage("");
        setNeedsPlanCta(false);
      }
    },
    [providers],
  );

  useLayoutEffect(() => {
    if (consent) allowButton.current?.focus();
    else if (small) compact.current?.focus();
    else field.current?.focus();
  }, [small, consent]);

  function toggleSize() {
    voice.cancel();
    endTurn(true);
    setDisambiguation(null);
    setPanel(null);
    setSmall((current) => !current);
  }
  function switchSound(enabled: boolean) {
    setSound(enabled);
    try {
      localStorage.setItem(soundKey, enabled ? "no" : "yes");
    } catch {
      /* Session only. */
    }
  }
  function theme(isLight: boolean) {
    document.documentElement.dataset.theme = isLight ? "light" : "dark";
    setLight(isLight);
  }

  function handleAskOutcome(turnId: number, result: AIAskResult) {
    if (turnId !== activeTurnId.current) return;

    if (result.status === "consent-required") {
      setMessage("");
      setConsent({
        turnId,
        consentId: result.consentId,
        destination: result.destination,
        model: result.summary.model,
        contextSummary: result.contextSummary,
      });
      return;
    }

    if (result.status === "cancelled") {
      setMessage("");
      return;
    }

    if (result.status === "error") {
      setMessage(result.message);
      setNeedsPlanCta(
        result.code === "local-only" ||
          result.code === "auth" ||
          result.code === "configuration" ||
          result.code === "unsupported" ||
          result.code === "unavailable",
      );
      return;
    }

    const billing =
      result.usage?.billing === "plan"
        ? "Plan"
        : result.usage?.billing === "local"
          ? "Local"
          : "Unknown";
    const elapsed = result.usage ? Math.round(result.usage.elapsedMs) : 0;
    const summary =
      streamedReply.current ||
      `${providers.activeProvider.name} · ${elapsed} ms · ${billing}`;
    setMessage(summary);
  }

  async function dispatchPrompt(
    promptText: string,
    windowContext: string | undefined,
    contextSummary: string | undefined,
  ) {
    endTurn(false);
    const turnId = (turnSeq.current += 1);
    activeTurnId.current = turnId;
    streamedMarks.current = [];
    streamedReply.current = "";
    setThinking(true);
    setConsent(null);
    setNeedsPlanCta(false);
    setMessage("Thinking…");

    try {
      const result = await providers.ask({
        turnId,
        prompt: promptText,
        windowContext,
        contextSummary,
        viewport: { width: 320, height: 116 },
      });
      handleAskOutcome(turnId, result);
    } catch {
      if (turnId === activeTurnId.current) {
        setMessage("Request failed. Try again.");
      }
    } finally {
      if (turnId === activeTurnId.current) {
        setThinking(false);
      }
    }
  }

  async function approveConsent(pending: PendingConsent) {
    const turnId = pending.turnId;
    if (turnId !== activeTurnId.current) return;
    streamedMarks.current = [];
    streamedReply.current = "";
    setConsent(null);
    setThinking(true);
    setMessage("Thinking…");
    try {
      const result = await providers.approve(pending.consentId, turnId);
      handleAskOutcome(turnId, result);
    } catch {
      if (turnId === activeTurnId.current) {
        setMessage("Request failed. Try again.");
      }
    } finally {
      if (turnId === activeTurnId.current) {
        setThinking(false);
      }
    }
  }

  function run(raw: string) {
    if (!raw.trim()) return;
    last.current = raw;
    setMessage("");
    setNeedsPlanCta(false);
    setPanel(null);

    const command = parseCommand(raw, controls, disambiguation);
    if (!command) return;

    setValue("");

    if (command.kind === "stop") {
      endTurn(false);
      setDisambiguation(null);
      setMessage("Cancelled.");
      field.current?.focus();
      return;
    }

    endTurn(false);
    setDisambiguation(null);

    switch (command.kind) {
      case "fold":
        toggleSize();
        return;
      case "light":
      case "dark":
        theme(command.kind === "light");
        break;
      case "mute":
      case "unmute":
        switchSound(command.kind === "unmute");
        setMessage(
          command.kind === "mute" ? "Clap sound off." : "Clap sound on.",
        );
        break;
      case "options":
      case "voice":
      case "models":
      case "help":
        setPanel(command.kind);
        break;
      case "ink":
        submit(command.text);
        break;
      case "secure-blocked":
        setMessage(command.message);
        break;
      case "disambiguate": {
        setDisambiguation({
          style: command.style,
          query: command.query,
          candidates: command.candidates,
        });
        const badges = buildMarksForResolution(
          { ...command, inferenceUsed: false },
          { width: 320, height: 116 },
        );
        presentMarks(badges, command.prompt);
        setMessage(command.prompt);
        break;
      }
      case "target": {
        if (command.target.id === "save" || command.target.id === "search") {
          submit(`${command.style} ${command.target.id}`);
        } else {
          const marks = buildMarksForResolution(
            { ...command, inferenceUsed: false },
            { width: 320, height: 116 },
          );
          presentMarks(marks, command.explanation);
        }
        break;
      }
      case "connect": {
        const marks = buildMarksForResolution(
          { ...command, inferenceUsed: false },
          { width: 320, height: 116 },
        );
        presentMarks(marks, command.explanation);
        break;
      }
      case "walkthrough": {
        const marks = buildMarksForResolution(
          { ...command, inferenceUsed: false },
          { width: 320, height: 116 },
        );
        presentMarks(marks, command.explanation);
        break;
      }
      case "prompt": {
        const activeModel = providers.activeProvider.models.find(
          (m) => m.id === providers.state.modelId,
        );
        const plan = planGuidanceTurn({
          rawPrompt: command.text,
          controls,
          windowBounds: { x: 0, y: 0, width: 320, height: 116 },
          surfaceLabel: "practice controls",
          coordinateScale: activeModel?.coordinateScale ?? "pixels",
          captureAvailable: false,
          previousControls: previousControls.current,
          pendingDisambiguation: disambiguation,
        });
        previousControls.current = controls;
        if (plan.tier === "tier2-capture-unavailable") {
          setMessage(plan.message);
        } else if (plan.tier === "tier1-ax-text-only") {
          void dispatchPrompt(
            plan.prompt,
            plan.compactContext,
            plan.contextSummary,
          );
        } else if (plan.tier === "tier2-selective-crop") {
          void dispatchPrompt(
            plan.prompt,
            plan.compactContext || undefined,
            plan.contextSummary,
          );
        }
        break;
      }
    }
    field.current?.focus();
  }

  function microphone() {
    setMessage("");
    if (busy) {
      voice.stop();
      return;
    }
    if (voice.pack.phase !== "ready") {
      setPanel("voice");
      return;
    }
    setPanel(null);
    void voice.start();
  }
  useEffect(() => {
    function keydown(event: KeyboardEvent) {
      if (event.isComposing || event.repeat) return;
      if (event.key === "Escape") {
        setValue("");
        held.current = false;
        voice.cancel();
        endTurn(true);
        setDisambiguation(null);
        setPanel(null);
        clear();
        field.current?.focus();
      } else if (
        (event.ctrlKey || event.metaKey) &&
        event.key.toLowerCase() === "k"
      ) {
        event.preventDefault();
        toggleSize();
      } else if (
        !small &&
        !value.trim() &&
        event.ctrlKey &&
        event.shiftKey &&
        event.code === "Space" &&
        !busy
      ) {
        event.preventDefault();
        held.current = true;
        microphone();
      }
    }
    function keyup(event: KeyboardEvent) {
      if (event.code === "Space" && held.current) {
        held.current = false;
        voice.stop();
      }
    }
    function dismiss() {
      setPanel(null);
      held.current = false;
      if (voice.mode === "listening" || voice.mode === "opening")
        voice.cancel();
    }
    window.addEventListener("keydown", keydown);
    window.addEventListener("keyup", keyup);
    window.addEventListener("blur", dismiss);
    return () => {
      window.removeEventListener("keydown", keydown);
      window.removeEventListener("keyup", keyup);
      window.removeEventListener("blur", dismiss);
    };
  });
  const toggleLabel = small ? "Open Guide" : "Minimise Guide";
  const micLabel = {
    idle: "Voice command",
    opening: "Cancel microphone",
    listening: "Stop listening",
    processing: "Cancel transcription",
  }[voice.mode];
  const voiceMessage = {
    idle: "",
    opening: "Starting mic…",
    listening: "Listening…",
    processing: "Transcribing…",
  }[voice.mode];
  return (
    <header className="guide" aria-label="Supahand Guide">
      <form
        className={small ? "mini" : "bar"}
        onSubmit={(e) => {
          e.preventDefault();
          if (!busy) run(value);
        }}
      >
        <span className="grip" title="Drag to move" aria-hidden="true" />
        <Button
          variant="quiet"
          className="symbol"
          ref={compact}
          title={toggleLabel}
          aria-label={toggleLabel}
          aria-keyshortcuts="Control+k Meta+k"
          onClick={(event) => {
            toggleSize();
            if (!event.detail) return;
            const contact = clapHands(event.currentTarget);
            if (sound && contact !== undefined) playClap(contact);
          }}
        >
          <Hands />
        </Button>
        {!small && (
          <>
            {busy && (
              <div className="voice-status" role="status">
                {listening && (
                  <span aria-hidden="true" className="wave">
                    <i />
                    <i />
                    <i />
                    <i />
                    <i />
                  </span>
                )}
                {voiceMessage}
              </div>
            )}
            <Field
              ref={field}
              label="Ask Guide"
              id="command"
              value={value}
              maxLength={512}
              spellCheck={false}
              autoComplete="off"
              placeholder={busy ? "" : "Ask Guide…"}
              onKeyDown={(e) => {
                if (e.key === "ArrowUp" && !value && last.current) {
                  e.preventDefault();
                  setValue(last.current);
                  setMessage("");
                  setNeedsPlanCta(false);
                }
              }}
              onChange={(event) => {
                if (busy) voice.cancel();
                setValue(event.target.value);
                setMessage("");
                setNeedsPlanCta(false);
                setConsent(null);
                setPanel(null);
              }}
              onClick={() => setPanel(null)}
              action={
                thinking ? (
                  <Button
                    key="stop-ai"
                    variant="primary"
                    aria-label="Cancel request"
                    title="Cancel request (Esc)"
                    className="microphone"
                    data-mode="processing"
                    onClick={() => {
                      endTurn(false);
                      setMessage("Cancelled.");
                    }}
                  >
                    <Icon name="stop" />
                  </Button>
                ) : value.trim() && !busy ? (
                  <Button
                    key="submit"
                    type="submit"
                    variant="primary"
                    aria-label="Send prompt"
                    title="Send prompt (Enter)"
                    className="send"
                    icon="send"
                  />
                ) : (
                  <Button
                    key="mic"
                    variant="primary"
                    aria-label={micLabel}
                    title={micLabel + " · Hold Ctrl Shift Space"}
                    aria-keyshortcuts="Control+Shift+Space"
                    className="microphone"
                    data-mode={voice.mode}
                    data-pack={voice.pack.phase}
                    onClick={microphone}
                  >
                    <Icon name={busy ? "stop" : "mic"} />
                  </Button>
                )
              }
            />
            <Button
              className="options-button"
              aria-expanded={!!panel}
              aria-controls="guide-options"
              aria-label="Guide options"
              title="Guide options"
              variant="quiet"
              onClick={() => {
                voice.cancel();
                setMessage("");
                setNeedsPlanCta(false);
                setConsent(null);
                setPanel(panel ? null : "options");
              }}
            >
              <span className="more" aria-hidden="true">
                <i />
                <i />
                <i />
              </span>
            </Button>
          </>
        )}
      </form>
      <div id="guide-options" hidden={!panel}>
        {panel === "options" && (
          <>
            <Button
              icon="spark"
              variant="quiet"
              onClick={() => setPanel("models")}
            >
              Models &amp; plans
            </Button>
            <Button
              icon="mic"
              variant="quiet"
              onClick={() => setPanel("voice")}
            >
              Voice settings
            </Button>
            <Button
              icon="help"
              variant="quiet"
              onClick={() => setPanel("help")}
            >
              Examples
            </Button>
            <Button
              variant="quiet"
              icon={light ? "moon" : "sun"}
              onClick={() => theme(!light)}
            >
              {light ? "Dark" : "Light"} theme
            </Button>
            <Button
              variant="quiet"
              icon={sound ? "sound" : "muted"}
              aria-pressed={sound}
              onClick={() => switchSound(!sound)}
            >
              Clap sound
              <span aria-hidden="true" className="switch" />
            </Button>
            <Button variant="quiet" icon="fold" onClick={toggleSize}>
              Minimise
            </Button>
            <Button variant="quiet" icon="quit" onClick={() => window.close()}>
              Quit Supahand
            </Button>
          </>
        )}
        {panel === "models" && <ModelsPanel providers={providers} />}
        {panel === "voice" && (
          <VoiceSettings pack={voice.pack} device={voice.device} />
        )}
        {panel === "help" && (
          <div className="command-list">
            <strong>Ask Guide or try an example</strong>
            {examples.map((text) => (
              <Button
                key={text}
                variant="quiet"
                icon="enter"
                onClick={() => run(text)}
              >
                {text}
              </Button>
            ))}
          </div>
        )}
      </div>
      {!panel && !small && consent && (
        <div
          className="consent-bar"
          role="group"
          aria-label="Context sharing approval"
        >
          <p>
            Share {consent.contextSummary} with {consent.destination} (
            {consent.model})?
          </p>
          <div className="pack-actions">
            <Button
              ref={allowButton}
              variant="primary"
              onClick={() => void approveConsent(consent)}
            >
              Allow once
            </Button>
            <Button
              variant="quiet"
              onClick={() => {
                endTurn(true);
                field.current?.focus();
              }}
            >
              Cancel
            </Button>
          </div>
        </div>
      )}
      {!panel && !small && !consent && message && (
        <div className="voice-status" role="status">
          <span>{message}</span>
          {needsPlanCta && (
            <Button
              variant="quiet"
              onClick={() => {
                setMessage("");
                setNeedsPlanCta(false);
                setPanel("models");
              }}
            >
              Models
            </Button>
          )}
        </div>
      )}
      <div className="feedback" hidden={small || !active || !!panel}>
        <output>
          <span className="phase-icon" key={status.phase}>
            <Icon name={phaseIcons[status.phase]} />
          </span>
          {status.text}
        </output>
        {canUndo && (
          <Button
            variant="quiet"
            onClick={() => {
              endTurn(true);
              undo();
            }}
          >
            Undo
          </Button>
        )}
        <Button
          variant="quiet"
          title="Clear ink (Esc)"
          aria-label="Clear ink"
          aria-keyshortcuts="Escape"
          onClick={() => {
            endTurn(true);
            setDisambiguation(null);
            clear();
            field.current?.focus();
          }}
        >
          Clear
        </Button>
      </div>
    </header>
  );
}
