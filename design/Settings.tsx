import {
  useId,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { Button, Hands, Status } from "./index";
import { KeybindRow, keybindSignature, type KeybindSpec } from "./Keybind";
import { ProviderLogo, type ProviderId } from "./logos";
import { Select, type SelectOption } from "./Select";

type SwitchProps = {
  id?: string;
  label: string;
  description?: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
};

export function Switch({
  id,
  label,
  description,
  checked,
  onChange,
  disabled,
}: SwitchProps) {
  const generatedId = useId();
  const controlId = id ?? generatedId;
  const labelId = `${controlId}-label`;
  const descId = `${controlId}-desc`;
  return (
    <button
      id={controlId}
      type="button"
      role="switch"
      className="fold-switch"
      aria-checked={checked}
      aria-labelledby={labelId}
      aria-describedby={description ? descId : undefined}
      disabled={disabled}
      onClick={() => onChange(!checked)}
    >
      <span className="fold-switch-copy">
        <span id={labelId} className="fold-switch-label">
          {label}
        </span>
        {description && (
          <span id={descId} className="fold-switch-desc">
            {description}
          </span>
        )}
      </span>
      <span className="fold-switch-track" aria-hidden="true">
        <span className="fold-switch-thumb" />
      </span>
    </button>
  );
}

export type SegmentedOption<T extends string = string> = {
  value: T;
  label: string;
};

export function Segmented<T extends string>({
  id,
  label,
  options,
  value,
  onChange,
}: {
  id?: string;
  label: string;
  options: readonly SegmentedOption<T>[];
  value: T;
  onChange: (value: T) => void;
}) {
  const groupRef = useRef<HTMLDivElement>(null);

  function onKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    let next = -1;
    if (event.key === "ArrowRight" || event.key === "ArrowDown") {
      next = (index + 1) % options.length;
    } else if (event.key === "ArrowLeft" || event.key === "ArrowUp") {
      next = (index - 1 + options.length) % options.length;
    } else if (event.key === "Home") {
      next = 0;
    } else if (event.key === "End") {
      next = options.length - 1;
    }
    if (next < 0) return;
    event.preventDefault();
    onChange(options[next].value);
    const buttons =
      groupRef.current?.querySelectorAll<HTMLButtonElement>('[role="radio"]');
    buttons?.[next]?.focus();
  }

  return (
    <div
      ref={groupRef}
      id={id}
      role="radiogroup"
      aria-label={label}
      className="fold-segmented"
    >
      {options.map((option, index) => {
        const active = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={active}
            tabIndex={active ? 0 : -1}
            className="fold-segmented-item"
            onClick={() => onChange(option.value)}
            onKeyDown={(event) => onKeyDown(event, index)}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

export function SettingsSection({
  title,
  description,
  action,
  children,
}: {
  title: string;
  description?: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="fold-settings-section">
      <div className="fold-settings-heading-row">
        <div className="fold-settings-heading">
          <h3>{title}</h3>
          {description && <p>{description}</p>}
        </div>
        {action}
      </div>
      <div className="fold-settings-ledger">{children}</div>
    </section>
  );
}

export function SettingsRow({
  label,
  description,
  htmlFor,
  control,
}: {
  label: string;
  description?: string;
  htmlFor?: string;
  control: ReactNode;
}) {
  return (
    <div className="fold-settings-row">
      <div className="fold-settings-row-copy">
        {htmlFor ? (
          <label htmlFor={htmlFor}>{label}</label>
        ) : (
          <strong>{label}</strong>
        )}
        {description && <span>{description}</span>}
      </div>
      <div className="fold-settings-row-control">{control}</div>
    </div>
  );
}

export type ProviderPlan = {
  id: string;
  provider: ProviderId;
  name: string;
  planLabel: string;
  authKind: "plan" | "pkce" | "key" | "local";
  connected: boolean;
  usage?: {
    used: number;
    limit: number;
    unit: string;
  };
  note?: string;
};

export function PlanRow({
  item,
  onToggle,
  disabled,
}: {
  item: ProviderPlan;
  onToggle: (id: string) => void;
  disabled?: boolean;
}) {
  const tone = item.connected ? "success" : "neutral";
  const statusText =
    item.authKind === "local"
      ? item.connected
        ? "Ready"
        : "Offline"
      : item.authKind === "key"
        ? item.connected
          ? "Key saved"
          : "No key"
        : item.connected
          ? "Signed in"
          : "Not signed in";

  const actionLabel =
    item.authKind === "local"
      ? item.connected
        ? "Disconnect"
        : "Connect"
      : item.authKind === "key"
        ? item.connected
          ? "Remove"
          : "Add key"
        : item.connected
          ? "Sign out"
          : item.authKind === "pkce"
            ? "Sign in"
            : "Sign in";

  const ratio =
    item.usage && item.usage.limit > 0
      ? Math.min(100, Math.round((item.usage.used / item.usage.limit) * 100))
      : undefined;

  return (
    <div
      className="fold-plan-row"
      data-connected={item.connected ? "true" : "false"}
    >
      <div className="fold-plan-head">
        <div className="fold-plan-identity">
          <span className="fold-plan-glyph">
            <ProviderLogo provider={item.provider} size="sm" />
          </span>
          <div className="fold-plan-copy">
            <div className="fold-plan-title-line">
              <strong>{item.name}</strong>
              <span className="fold-plan-tag">{item.planLabel}</span>
            </div>
            {item.note && <span className="fold-plan-note">{item.note}</span>}
          </div>
        </div>
        <div className="fold-plan-actions">
          <Status tone={tone}>{statusText}</Status>
          <Button
            size="compact"
            variant={item.connected ? "quiet" : "secondary"}
            disabled={disabled}
            onClick={() => onToggle(item.id)}
          >
            {actionLabel}
          </Button>
        </div>
      </div>

      {item.connected && item.usage && ratio !== undefined && (
        <div className="fold-plan-usage">
          <div className="fold-plan-usage-bar" aria-hidden="true">
            <span style={{ width: `${ratio}%` }} />
          </div>
          <span className="fold-plan-usage-text">
            {item.usage.used} / {item.usage.limit} {item.usage.unit}
          </span>
        </div>
      )}
    </div>
  );
}

export type SettingsTab = "models" | "plans" | "keybinds" | "guide";

export const defaultVisionModels: readonly SelectOption[] = [
  {
    value: "qwen3-vl-2b-ollama",
    label: "Qwen3-VL 2B",
    description: "Self-hosted on loopback Ollama (:11434)",
    meta: "LOCAL",
    group: "Self-hosted (works offline)",
    provider: "qwen",
  },
  {
    value: "qwen3-vl-2b-mlx",
    label: "Qwen3-VL 2B MLX",
    description: "Lowest local latency on Apple Silicon",
    meta: "MLX",
    group: "Self-hosted (works offline)",
    provider: "mlx",
  },
  {
    value: "qwen25-vl-lmstudio",
    label: "Qwen2.5-VL 3B",
    description: "OpenAI-compatible loopback LM Studio (:1234)",
    meta: "LM STUDIO",
    group: "Self-hosted (works offline)",
    provider: "lmstudio",
  },
  {
    value: "gemini-2.5-flash",
    label: "Gemini 2.5 Flash",
    description: "Google AI Studio free or paid API key",
    meta: "API KEY",
    group: "Hosted (requires key or login)",
    provider: "gemini",
  },
  {
    value: "openrouter-vision",
    label: "OpenRouter Vision",
    description: "1-click OAuth PKCE desktop sign-in",
    meta: "PKCE",
    group: "Hosted (requires key or login)",
    provider: "openrouter",
  },
  {
    value: "deepseek-flash",
    label: "DeepSeek Flash",
    description: "Pay-as-you-go API key in OS keychain",
    meta: "API KEY",
    group: "Hosted (requires key or login)",
    provider: "deepseek",
  },
  {
    value: "gpt-4.1-mini",
    label: "GPT-4.1 mini",
    description: "ChatGPT sign-in (snapshots) or API key",
    meta: "PLAN / KEY",
    group: "Hosted (requires key or login)",
    provider: "openai",
  },
  {
    value: "claude-sonnet",
    label: "Claude Sonnet",
    description: "Anthropic API key only",
    meta: "API KEY",
    group: "Hosted (requires key or login)",
    provider: "claude",
  },
];

export const defaultVideoModels: readonly SelectOption[] = [
  {
    value: "snapshots-only",
    label: "Off — snapshots only",
    description: "Sends one approved crop per question",
    meta: "OFFLINE",
    group: "Snapshot only",
    provider: "local",
  },
  {
    value: "gemini-live",
    label: "Gemini Live",
    description: "1 fps screen and voice via AI Studio key",
    meta: "FREE TIER",
    group: "Live video & audio",
    provider: "gemini",
  },
  {
    value: "openrouter-gemini-live",
    label: "Gemini Live (OpenRouter)",
    description: "Realtime WebSocket via OAuth PKCE",
    meta: "PKCE",
    group: "Live video & audio",
    provider: "openrouter",
  },
  {
    value: "openai-realtime",
    label: "OpenAI Realtime",
    description: "Streamed voice and frames (paid API key)",
    meta: "PAID KEY",
    group: "Live video & audio",
    provider: "openai",
  },
  {
    value: "lmstudio-stream",
    label: "Local frame stream",
    description: "Loopback LM Studio polling, zero upload",
    meta: "LOCAL 1 FPS",
    group: "Self-hosted stream",
    provider: "lmstudio",
  },
];

export const defaultSpeechModels: readonly SelectOption[] = [
  {
    value: "parakeet-v3",
    label: "Parakeet v3 int8",
    description: "On-device sherpa-onnx · CC BY 4.0",
    meta: "672 MB",
    group: "On-device",
    provider: "nvidia",
  },
  {
    value: "typing-only",
    label: "Off — typing only",
    description: "Keep microphone disabled",
    meta: "0 MB",
    group: "On-device",
    provider: "local",
  },
];

export const defaultAuthModes: readonly SelectOption[] = [
  {
    value: "self-hosted",
    label: "Self-hosted local",
    description: "Ollama or Apple MLX with zero account setup",
    meta: "DEFAULT",
    provider: "ollama",
  },
  {
    value: "openrouter-pkce",
    label: "OpenRouter account",
    description: "Official OAuth PKCE desktop sign-in",
    meta: "PKCE",
    provider: "openrouter",
  },
  {
    value: "chatgpt-plan",
    label: "ChatGPT plan",
    description: "Snapshots only; Realtime requires an API key",
    meta: "OAUTH",
    provider: "openai",
  },
  {
    value: "api-keys",
    label: "Direct API keys",
    description: "Google AI Studio, Anthropic, OpenAI or DeepSeek",
    meta: "KEYCHAIN",
    provider: "gemini",
  },
];

export const defaultPlans: readonly ProviderPlan[] = [
  {
    id: "ollama",
    provider: "ollama",
    name: "Ollama",
    planLabel: "127.0.0.1:11434",
    authKind: "local",
    connected: true,
    note: "Runs Qwen3-VL 2B offline with no account or billing.",
  },
  {
    id: "openrouter",
    provider: "openrouter",
    name: "OpenRouter",
    planLabel: "OAuth PKCE",
    authKind: "pkce",
    connected: false,
    usage: { used: 38, limit: 250, unit: "requests this period" },
    note: "Official desktop login for Gemini Live and hosted vision.",
  },
  {
    id: "gemini",
    provider: "gemini",
    name: "Google Gemini",
    planLabel: "AI Studio API key",
    authKind: "key",
    connected: false,
    note: "Free tier supports Flash and Live (1 session). Consumer OAuth unsupported.",
  },
  {
    id: "openai",
    provider: "openai",
    name: "OpenAI",
    planLabel: "ChatGPT / API key",
    authKind: "plan",
    connected: false,
    note: "ChatGPT sign-in covers snapshots; Realtime audio/video needs an API key.",
  },
  {
    id: "claude",
    provider: "claude",
    name: "Anthropic Claude",
    planLabel: "API key only",
    authKind: "key",
    connected: false,
    note: "Requires an official API key. Consumer Pro/Max OAuth is first-party only.",
  },
  {
    id: "deepseek",
    provider: "deepseek",
    name: "DeepSeek",
    planLabel: "API key",
    authKind: "key",
    connected: false,
    note: "Stored in OS keychain. Usage billed directly by provider.",
  },
];

export const defaultKeybinds: readonly KeybindSpec[] = [
  {
    id: "toggle-bar",
    label: "Toggle Guide bar",
    description: "Fold or expand the floating command bar.",
    keys: ["Cmd", "K"],
    defaultKeys: ["Cmd", "K"],
  },
  {
    id: "push-to-talk",
    label: "Push to talk",
    description: "Hold to speak with local Parakeet v3, release to send.",
    keys: ["Ctrl", "Shift", "Space"],
    defaultKeys: ["Ctrl", "Shift", "Space"],
  },
  {
    id: "focus-command",
    label: "Quick command",
    description: "Open Guide with the typed command input focused.",
    keys: ["Cmd", "Shift", "G"],
    defaultKeys: ["Cmd", "Shift", "G"],
  },
  {
    id: "toggle-live",
    label: "Toggle live video stream",
    description: "Start or disconnect the active live screen stream.",
    keys: ["Cmd", "Shift", "L"],
    defaultKeys: ["Cmd", "Shift", "L"],
  },
  {
    id: "undo-mark",
    label: "Undo last mark",
    description: "Remove the most recent drawn mark.",
    keys: ["Cmd", "Z"],
    defaultKeys: ["Cmd", "Z"],
  },
  {
    id: "clear-ink",
    label: "Cancel and clear ink",
    description: "Stop speech, cancel requests and clear temporary marks.",
    keys: ["Esc"],
    defaultKeys: ["Esc"],
  },
];

const postureOptions: readonly SegmentedOption<"local" | "hybrid">[] = [
  { value: "local", label: "Local only" },
  { value: "hybrid", label: "Hybrid" },
];

const appearanceOptions: readonly SegmentedOption<
  "dark" | "light" | "system"
>[] = [
  { value: "dark", label: "Charcoal" },
  { value: "light", label: "Paper" },
  { value: "system", label: "System" },
];

const tabs: readonly {
  id: SettingsTab;
  index: string;
  label: string;
}[] = [
  { id: "models", index: "01", label: "Models" },
  { id: "plans", index: "02", label: "Plans & logins" },
  { id: "keybinds", index: "03", label: "Keybinds" },
  { id: "guide", index: "04", label: "Guide" },
];

export function SettingsMenu({
  idPrefix = "settings",
  initialTab = "models",
  onThemeChange,
}: {
  idPrefix?: string;
  initialTab?: SettingsTab;
  onThemeChange?: (theme: "dark" | "light" | "system") => void;
}) {
  const [tab, setTab] = useState<SettingsTab>(initialTab);
  const [visionModel, setVisionModel] = useState("qwen3-vl-2b-ollama");
  const [videoModel, setVideoModel] = useState("snapshots-only");
  const [speechModel, setSpeechModel] = useState("parakeet-v3");
  const [localEndpoint, setLocalEndpoint] = useState("http://127.0.0.1:11434");
  const [localOnly, setLocalOnly] = useState(true);
  const [confirmCrop, setConfirmCrop] = useState(true);
  const [authMode, setAuthMode] = useState("self-hosted");
  const [plans, setPlans] = useState<ProviderPlan[]>(() => [...defaultPlans]);
  const [keybinds, setKeybinds] = useState<KeybindSpec[]>(() => [
    ...defaultKeybinds,
  ]);
  const [keybindErrors, setKeybindErrors] = useState<Record<string, string>>(
    {},
  );
  const [theme, setTheme] = useState<"dark" | "light" | "system">("dark");
  const [clapSound, setClapSound] = useState(true);
  const [windowConsent, setWindowConsent] = useState(true);
  const [notice, setNotice] = useState("");
  const tabListRef = useRef<HTMLDivElement>(null);

  const visionOptions = defaultVisionModels.map((opt) =>
    localOnly && opt.group?.startsWith("Hosted")
      ? { ...opt, disabled: true, meta: "OFFLINE" }
      : opt,
  );
  const videoOptions = defaultVideoModels.map((opt) =>
    localOnly && opt.group === "Live video & audio"
      ? { ...opt, disabled: true, meta: "OFFLINE" }
      : opt,
  );

  function setLocalMode(next: boolean) {
    setLocalOnly(next);
    if (next) {
      const selectedVision = defaultVisionModels.find(
        (m) => m.value === visionModel,
      );
      if (selectedVision?.group?.startsWith("Hosted")) {
        setVisionModel("qwen3-vl-2b-ollama");
      }
      const selectedVideo = defaultVideoModels.find(
        (m) => m.value === videoModel,
      );
      if (selectedVideo?.group === "Live video & audio") {
        setVideoModel("snapshots-only");
      }
      setAuthMode("self-hosted");
      setNotice("Local-only mode on. Hosted models and live streams paused.");
    } else {
      setNotice(
        "Hybrid mode on. Connect a key or OAuth login to enable hosted models.",
      );
    }
  }

  function togglePlan(id: string) {
    setPlans((current) =>
      current.map((item) => {
        if (item.id !== id) return item;
        const connected = !item.connected;
        if (connected && item.authKind !== "local" && localOnly) {
          setLocalOnly(false);
        }
        setNotice(
          connected
            ? `${item.name} connected (${item.planLabel}).`
            : `${item.name} disconnected.`,
        );
        return { ...item, connected };
      }),
    );
  }

  function updateKeybind(id: string, nextKeys: readonly string[]) {
    const nextSig = keybindSignature(nextKeys);
    const conflict = keybinds.find(
      (item) => item.id !== id && keybindSignature(item.keys) === nextSig,
    );
    if (conflict) {
      setKeybindErrors((prev) => ({
        ...prev,
        [id]: `Already used by ${conflict.label}. Choose another shortcut.`,
      }));
      return;
    }
    setKeybindErrors((prev) => {
      if (!prev[id]) return prev;
      const copy = { ...prev };
      delete copy[id];
      return copy;
    });
    setKeybinds((current) =>
      current.map((item) =>
        item.id === id ? { ...item, keys: [...nextKeys] } : item,
      ),
    );
    const target = keybinds.find((item) => item.id === id);
    if (target) {
      setNotice(`${target.label} set to ${nextKeys.join(" + ")}.`);
    }
  }

  function resetAllKeybinds() {
    setKeybinds(
      defaultKeybinds.map((item) => ({
        ...item,
        keys: [...item.defaultKeys],
      })),
    );
    setKeybindErrors({});
    setNotice("Keybinds restored to defaults.");
  }

  function onTabKeyDown(
    event: KeyboardEvent<HTMLButtonElement>,
    index: number,
  ) {
    let next = -1;
    if (event.key === "ArrowRight") next = (index + 1) % tabs.length;
    else if (event.key === "ArrowLeft")
      next = (index - 1 + tabs.length) % tabs.length;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = tabs.length - 1;
    if (next < 0) return;
    event.preventDefault();
    setTab(tabs[next].id);
    const nodes =
      tabListRef.current?.querySelectorAll<HTMLButtonElement>('[role="tab"]');
    nodes?.[next]?.focus();
  }

  const hasCustomKeybinds = keybinds.some(
    (item) =>
      keybindSignature(item.keys) !== keybindSignature(item.defaultKeys),
  );
  const connectedCount = plans.filter((p) => p.connected).length;

  return (
    <div className="fold-settings" aria-label="Supahand settings">
      <header className="fold-settings-header">
        <div className="fold-settings-title">
          <Hands />
          <strong>Supahand</strong>
          <span className="fold-settings-slash" aria-hidden="true">
            /
          </span>
          <span className="fold-settings-sheet-label">Settings</span>
        </div>
        <div className="fold-settings-posture">
          <Status tone={localOnly ? "success" : "live"}>
            {localOnly ? "Offline ready" : `${connectedCount} connected`}
          </Status>
          <Segmented
            id={`${idPrefix}-posture`}
            label="Network posture"
            options={postureOptions}
            value={localOnly ? "local" : "hybrid"}
            onChange={(next) => setLocalMode(next === "local")}
          />
        </div>
      </header>

      <div
        ref={tabListRef}
        className="fold-settings-tabs"
        role="tablist"
        aria-label="Settings sections"
      >
        {tabs.map((item, index) => {
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              id={`${idPrefix}-tab-${item.id}`}
              type="button"
              role="tab"
              className="fold-settings-tab"
              aria-selected={active}
              tabIndex={active ? 0 : -1}
              aria-controls={`${idPrefix}-panel-${item.id}`}
              onClick={() => setTab(item.id)}
              onKeyDown={(event) => onTabKeyDown(event, index)}
            >
              <span className="fold-settings-tab-index" aria-hidden="true">
                {item.index}
              </span>
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>

      <div
        id={`${idPrefix}-panel-${tab}`}
        role="tabpanel"
        aria-labelledby={`${idPrefix}-tab-${tab}`}
        className="fold-settings-panel"
      >
        {tab === "models" && (
          <>
            <SettingsSection
              title="Model routing"
              description="Defaults run offline with OS accessibility, Parakeet v3 and loopback Ollama."
            >
              <SettingsRow
                label="Vision model"
                description="Simple controls resolve via accessibility without a model."
                htmlFor={`${idPrefix}-vision-model`}
                control={
                  <Select
                    id={`${idPrefix}-vision-model`}
                    label="Vision model"
                    inline
                    options={visionOptions}
                    value={visionModel}
                    onChange={(next) => {
                      setVisionModel(next);
                      setNotice("Vision model updated.");
                    }}
                  />
                }
              />
              <SettingsRow
                label="Video and live stream"
                description="Snapshots only by default; switch to Hybrid for live streams."
                htmlFor={`${idPrefix}-video-model`}
                control={
                  <Select
                    id={`${idPrefix}-video-model`}
                    label="Video and live stream model"
                    inline
                    options={videoOptions}
                    value={videoModel}
                    onChange={(next) => {
                      setVideoModel(next);
                      setNotice(
                        next === "snapshots-only"
                          ? "Live video off. Guide uses approved crops."
                          : "Live stream model selected. Sharing stays off until started.",
                      );
                    }}
                  />
                }
              />
              <SettingsRow
                label="Speech recognition"
                description="Local push-to-talk transcription on this device."
                htmlFor={`${idPrefix}-speech-model`}
                control={
                  <Select
                    id={`${idPrefix}-speech-model`}
                    label="Speech recognition"
                    inline
                    options={defaultSpeechModels}
                    value={speechModel}
                    onChange={(next) => {
                      setSpeechModel(next);
                      setNotice("Speech preference updated.");
                    }}
                  />
                }
              />
              <SettingsRow
                label="Local runtime endpoint"
                description="Loopback only (:11434 Ollama, :1234 LM Studio)."
                htmlFor={`${idPrefix}-local-endpoint`}
                control={
                  <input
                    id={`${idPrefix}-local-endpoint`}
                    type="text"
                    className="fold-inline-input"
                    value={localEndpoint}
                    spellCheck={false}
                    onChange={(event) => setLocalEndpoint(event.target.value)}
                  />
                }
              />
            </SettingsSection>

            <SettingsSection title="Privacy boundaries">
              <Switch
                id={`${idPrefix}-local-only`}
                label="Local-only mode"
                description="Keep audio and screen crops on this device."
                checked={localOnly}
                onChange={setLocalMode}
              />
              <Switch
                id={`${idPrefix}-confirm-crop`}
                label="Confirm screen crop before upload"
                description="Show the selected region and destination before sending an image."
                checked={confirmCrop}
                onChange={setConfirmCrop}
              />
            </SettingsSection>
          </>
        )}

        {tab === "plans" && (
          <>
            <SettingsSection
              title="Connections"
              description="Credentials stay in your OS keychain and never enter diagnostics."
            >
              <SettingsRow
                label="Default connection"
                description="Self-hosted works offline without an account."
                htmlFor={`${idPrefix}-auth-mode`}
                control={
                  <Select
                    id={`${idPrefix}-auth-mode`}
                    label="Default connection"
                    inline
                    options={defaultAuthModes}
                    value={authMode}
                    onChange={(next) => {
                      setAuthMode(next);
                      if (next === "self-hosted") setLocalMode(true);
                      else {
                        setLocalOnly(false);
                        setNotice("Default connection updated.");
                      }
                    }}
                  />
                }
              />
            </SettingsSection>

            <SettingsSection title="Providers">
              {plans.map((item) => (
                <PlanRow key={item.id} item={item} onToggle={togglePlan} />
              ))}
            </SettingsSection>
          </>
        )}

        {tab === "keybinds" && (
          <SettingsSection
            title="Keyboard shortcuts"
            description="Click any shortcut and press a new combination. Esc cancels; Backspace resets."
            action={
              hasCustomKeybinds ? (
                <Button
                  variant="quiet"
                  size="compact"
                  onClick={resetAllKeybinds}
                >
                  Reset all
                </Button>
              ) : undefined
            }
          >
            {keybinds.map((item) => (
              <KeybindRow
                key={item.id}
                item={item}
                error={keybindErrors[item.id]}
                onChange={(keys) => updateKeybind(item.id, keys)}
                onReset={() => updateKeybind(item.id, item.defaultKeys)}
              />
            ))}
          </SettingsSection>
        )}

        {tab === "guide" && (
          <SettingsSection
            title="Desktop bar and ink"
            description="Theme, tactile feedback and per-window permissions."
          >
            <SettingsRow
              label="Appearance"
              description="Switch between Charcoal, Paper or your system theme."
              control={
                <Segmented
                  id={`${idPrefix}-theme`}
                  label="Appearance"
                  options={appearanceOptions}
                  value={theme}
                  onChange={(chosen) => {
                    setTheme(chosen);
                    onThemeChange?.(chosen);
                    setNotice(`Appearance set to ${chosen}.`);
                  }}
                />
              }
            />
            <Switch
              id={`${idPrefix}-clap-sound`}
              label="Clap sound"
              description="Play a soft local tap when clicking the overlapping hands."
              checked={clapSound}
              onChange={setClapSound}
            />
            <Switch
              id={`${idPrefix}-window-consent`}
              label="Per-window consent"
              description="Ask before observing or annotating a newly focused window."
              checked={windowConsent}
              onChange={setWindowConsent}
            />
          </SettingsSection>
        )}

        {notice && (
          <div
            className="fold-settings-notice"
            role="status"
            aria-live="polite"
          >
            <Status tone={localOnly ? "success" : "live"}>{notice}</Status>
          </div>
        )}
      </div>
    </div>
  );
}
