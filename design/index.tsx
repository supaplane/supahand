import { useId, useState, type ComponentProps, type ReactNode } from "react";
import "./fold.css";
import "./components.css";
export { clapHands } from "./clap";
export {
  AppTile,
  ProviderLogo,
  providerIds,
  providerLogos,
  type ProviderId,
} from "./logos";
export { Select, type SelectOption } from "./Select";
export {
  KeybindRow,
  formatKeyEvent,
  keybindSignature,
  type KeybindSpec,
} from "./Keybind";
export {
  PlanRow,
  Segmented,
  SettingsMenu,
  SettingsRow,
  SettingsSection,
  Switch,
  defaultAuthModes,
  defaultKeybinds,
  defaultPlans,
  defaultSpeechModels,
  defaultVideoModels,
  defaultVisionModels,
  type ProviderPlan,
  type SegmentedOption,
  type SettingsTab,
} from "./Settings";

const glyphs = {
  mic: "M8 6a4 4 0 0 1 8 0v6a4 4 0 0 1-8 0V6ZM5 11v1a7 7 0 0 0 14 0v-1M12 19v3",
  stop: "M6 5h12q1 0 1 1v12q0 1-1 1H6q-1 0-1-1V6q0-1 1-1Z",
  send: "M12 20V4m-7 7 7-7 7 7",
  help: "M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M9 9a3 3 0 1 1 4 3q-1 .4-1 2M12 17h.01",
  fold: "M5 12h14",
  box: "M5 4h14q2 0 2 2v12q0 2-2 2H5q-2 0-2-2V6q0-2 2-2Z",
  tick: "m5 12 4 4L19 6",
  retry: "M3 11a9 9 0 1 1 2 7M3 5v6h6",
  quit: "M12 3v9M7 6a9 9 0 1 0 10 0",
  enter: "M20 5v7a2 2 0 0 1-2 2H4m5-5-5 5 5 5",
  warning: "M12 7v6m0 4h.01M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0",
  sound: "M3 9h4l5-4v14l-5-4H3z M16 9q3 3 0 6 M19 6q6 6 0 12",
  muted: "M3 9h4l5-4v14l-5-4H3z M16 10l5 5m0-5-5 5",
  options: "M4 12h.1M12 12h.1M20 12h.1",
  sun: "M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0",
  moon: "M21 14A9 9 0 0 1 10 3a9 9 0 1 0 11 11Z",
  search: "M17 10.5a6.5 6.5 0 1 1-13 0 6.5 6.5 0 1 1 13 0M15 15l6 6",
  save: "M6 3h12v18l-6-4-6 4z",
  undo: "M9 5 3 11l6 6M3 11h11a7 7 0 0 1 7 7",
  draw: "M4 16 16 4a3 3 0 0 1 4 4L8 20l-5 1zM14 6l4 4",
  clear:
    "M3 15 14 4a2 2 0 0 1 3 0l4 4a2 2 0 0 1 0 3L12 20H8l-5-5ZM8 10l8 6M12 20h9",
  arrow: "M3 17C12 17 16 12 20 5M11 7l9-2 1 9",
  ring: "M22 12a10 7.5 0 1 1-20 0 10 7.5 0 1 1 20 0Z",
  label: "M5 8V5h14v3M12 5v14M8 19h8",
  chevron: "m6 9 6 6 6-6",
  settings: "M4 7h10M18 7h2M4 17h2M10 17h10M14 4v6M6 14v6",
  video:
    "M3 7a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7Zm13 3.5 5-3v9l-5-3",
  user: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm-7 8a7 7 0 0 1 14 0",
  key: "M15 7a4 4 0 1 1-3.8 5.2L5 18.4V20h3v-2h2v-2h1.6l1.2-1.2A4 4 0 0 1 15 7Z",
  keyboard:
    "M3 7a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7Zm4 3h.01M10 10h.01M14 10h.01M17 10h.01M8 14h8",
  shield: "M12 3 5 6v5.5c0 4.5 3 8 7 9.5 4-1.5 7-5 7-9.5V6l-7-3Z",
};

export function Icon({ name }: { name: keyof typeof glyphs }) {
  return (
    <svg
      className="fold-icon"
      viewBox="0 0 24 24"
      aria-hidden="true"
      focusable="false"
    >
      <path
        d={glyphs[name]}
        fill="none"
        stroke="currentColor"
        strokeWidth={name === "options" ? 3.6 : 1.8}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

// A negative-space seam keeps the two palms legible on any surface.
const palm =
  "M0 20V8a2 2 0 0 1 4 0v7a.8.8 0 0 0 1.6 0V4a2 2 0 0 1 4 0v10a.8.8 0 0 0 1.6 0V2a2 2 0 0 1 4 0v12a.8.8 0 0 0 1.6 0V6a2 2 0 0 1 4 0v12l3.7-3.4c2.3-2 5.1.7 3.4 3.1L21 27c-2.1 3-5 5-10 5C4.9 32 0 27.4 0 20Z";

export function Hands() {
  const seam = useId();
  return (
    <svg
      className="fold-hands"
      viewBox="0 0 46 40"
      aria-hidden="true"
      focusable="false"
      fill="currentColor"
    >
      <defs>
        <mask
          id={seam}
          maskUnits="userSpaceOnUse"
          x="-16"
          y="-16"
          width="78"
          height="72"
        >
          <rect x="-16" y="-16" width="78" height="72" fill="white" />
          <g data-palm="front">
            <path
              d={palm}
              transform="translate(17 8)"
              stroke="black"
              strokeWidth="4"
              fill="black"
            />
          </g>
        </mask>
      </defs>
      <g mask={`url(#${seam})`}>
        <g data-palm="back">
          <path d={palm} transform="translate(29 0) scale(-1 1)" />
        </g>
      </g>
      <g data-palm="front">
        <path d={palm} transform="translate(17 8)" />
      </g>
      <path
        className="fold-impact"
        d="M17 -5l-3 -4 M24 -6v-5 M31 -4l4 -4"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.6"
        strokeLinecap="round"
        opacity="0"
      />
    </svg>
  );
}

export function Wordmark() {
  return (
    <strong className="fold-brand">
      <Hands />
      Supahand
    </strong>
  );
}

type ButtonProps = ComponentProps<"button"> & {
  variant?: "primary" | "secondary" | "quiet" | "danger";
  size?: "default" | "compact";
  icon?: keyof typeof glyphs;
  busy?: boolean;
};

export function Button({
  variant = "secondary",
  size = "default",
  icon,
  busy,
  disabled,
  children,
  className = "",
  ...props
}: ButtonProps) {
  return (
    <button
      type="button"
      className={`fold-button ${className}`}
      data-variant={variant}
      data-size={size === "compact" ? "compact" : undefined}
      aria-busy={busy || undefined}
      disabled={disabled || busy}
      {...props}
    >
      {icon && <Icon name={icon} />}
      {children}
    </button>
  );
}

export function ThemeButton() {
  const [light, setLight] = useState(
    () => document.documentElement.dataset.theme === "light",
  );
  return (
    <Button
      variant="quiet"
      icon={light ? "moon" : "sun"}
      onClick={() => {
        document.documentElement.dataset.theme = light ? "dark" : "light";
        setLight(!light);
      }}
    >
      {light ? "Dark" : "Light"} theme
    </Button>
  );
}

type FieldProps = Omit<ComponentProps<"input">, "id"> & {
  id: string;
  label: string;
  hint?: ReactNode;
  error?: string;
  action?: ReactNode;
};

export function Field({
  id,
  label,
  hint,
  error,
  action,
  ...props
}: FieldProps) {
  const feedback = error || hint;
  return (
    <div className="fold-field">
      <label htmlFor={id}>{label}</label>
      <div className="fold-entry">
        <input
          {...props}
          id={id}
          aria-invalid={error ? true : undefined}
          aria-describedby={feedback ? id + "-help" : props["aria-describedby"]}
        />
        {action}
      </div>
      {feedback && (
        <small id={id + "-help"} role={error ? "alert" : undefined}>
          {feedback}
        </small>
      )}
    </div>
  );
}

export function Status({
  tone = "neutral",
  children,
}: {
  tone?: "neutral" | "live" | "success" | "error";
  children: ReactNode;
}) {
  return (
    <span className="fold-status" data-tone={tone}>
      {children}
    </span>
  );
}

export function Keycap({ children }: { children: ReactNode }) {
  return <kbd className="fold-key">{children}</kbd>;
}
