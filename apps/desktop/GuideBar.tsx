import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Button, clapHands, Field, Hands, Icon } from "../../design";
import { playClap } from "./clap";
import { parseCommand } from "./commands";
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
  submit: (command: string) => boolean;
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
              ? "Tap the mic to start and stop, or hold Ctrl Shift Space. Up arrow edits the last command."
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
const examples = [
  "Switch to light mode",
  "Switch to dark mode",
  "Mute clap",
  "Minimise Guide",
];
type Panel = "options" | "voice" | "help" | null;
export function GuideBar({
  active,
  canUndo,
  status,
  submit,
  clear,
  undo,
}: GuideBarProps) {
  const [sound, setSound] = useState(soundEnabled);
  const [light, setLight] = useState(
    () => document.documentElement.dataset.theme === "light",
  );
  const [value, setValue] = useState("");
  const [message, setMessage] = useState("");
  const [small, setSmall] = useState(false);
  const [panel, setPanel] = useState<Panel>(null);
  const field = useRef<HTMLInputElement>(null);
  const compact = useRef<HTMLButtonElement>(null);
  const last = useRef("");
  const held = useRef(false);
  const voice = useVoice(run, setMessage);
  const busy = voice.mode !== "idle";
  const listening = voice.mode === "listening";

  useLayoutEffect(() => {
    if (small) compact.current?.focus();
    else field.current?.focus();
  }, [small]);
  function toggleSize() {
    voice.cancel();
    setPanel(null);
    setMessage("");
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
  function run(raw: string) {
    if (!raw.trim()) return;
    const command = parseCommand(raw);
    last.current = raw;
    setMessage("");
    setPanel(null);
    if (!command) {
      setValue(raw);
      setMessage("Unknown command. Type “help” for examples.");
      field.current?.focus();
      return;
    }
    setValue("");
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
      case "help":
        setPanel(command.kind);
        break;
      case "ink":
        submit(command.text);
        break;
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
        setPanel(null);
        setMessage("");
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
              label="Type a command"
              id="command"
              value={value}
              maxLength={256}
              spellCheck={false}
              autoComplete="off"
              placeholder={busy ? "" : "Type a command"}
              onKeyDown={(e) => {
                if (e.key === "ArrowUp" && !value && last.current) {
                  e.preventDefault();
                  setValue(last.current);
                  setMessage("");
                }
              }}
              onChange={(event) => {
                if (busy) voice.cancel();
                setValue(event.target.value);
                setMessage("");
                setPanel(null);
              }}
              onClick={() => setPanel(null)}
              action={
                value.trim() && !busy ? (
                  <Button
                    key="submit"
                    type="submit"
                    variant="primary"
                    aria-label="Send command"
                    title="Send command (Enter)"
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
              icon="help"
              variant="quiet"
              onClick={() => setPanel("help")}
            >
              Commands
            </Button>
            <Button
              icon="mic"
              variant="quiet"
              onClick={() => setPanel("voice")}
            >
              Voice settings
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
        {panel === "voice" && (
          <VoiceSettings pack={voice.pack} device={voice.device} />
        )}
        {panel === "help" && (
          <div className="command-list">
            <strong>Say or type a command</strong>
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
      {!panel && !small && message && (
        <div className="voice-status" role="status">
          {message}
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
          <Button variant="quiet" onClick={undo}>
            Undo
          </Button>
        )}
        <Button
          variant="quiet"
          title="Clear ink (Esc)"
          aria-label="Clear ink"
          aria-keyshortcuts="Escape"
          onClick={() => {
            setMessage("");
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
