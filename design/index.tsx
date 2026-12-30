import { useState, type ComponentProps, type ReactNode } from "react";
import "./fold.css";
import "./components.css";

const glyphs = {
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
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function Wordmark() {
  return (
    <strong className="fold-brand">
      <svg viewBox="0 0 32 32" aria-hidden="true" focusable="false">
        <path
          fill="currentColor"
          d="M6 16V7a1.8 1.8 0 0 1 3.6 0v7.2a.7.7 0 0 0 1.4 0V3.8a1.9 1.9 0 0 1 3.8 0v9.4a.7.7 0 0 0 1.4 0V2.7a1.9 1.9 0 0 1 3.8 0v10.5a.7.7 0 0 0 1.4 0V5.8a1.8 1.8 0 0 1 3.6 0v12.4l3.2-3a2 2 0 0 1 3 2.6l-6.9 9.4C22.6 29.5 20 31 16 31 10 31 6 26.5 6 21z"
          transform="translate(-2 0)"
        />
      </svg>
      Supahand
    </strong>
  );
}

type ButtonProps = ComponentProps<"button"> & {
  variant?: "primary" | "secondary" | "quiet" | "danger";
  icon?: keyof typeof glyphs;
  busy?: boolean;
};

export function Button({
  variant = "secondary",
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
          aria-describedby={feedback ? id + "-help" : undefined}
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
