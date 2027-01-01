import { useId, useState, type KeyboardEvent } from "react";
import { Button, Keycap } from "./index";

export type KeybindSpec = {
  id: string;
  label: string;
  description: string;
  keys: readonly string[];
  defaultKeys: readonly string[];
};

const modifierKeys = new Set(["Meta", "Control", "Shift", "Alt"]);

export function formatKeyEvent(event: KeyboardEvent): string[] | null {
  if (modifierKeys.has(event.key)) return null;
  const keys: string[] = [];
  if (event.metaKey) keys.push("Cmd");
  if (event.ctrlKey) keys.push("Ctrl");
  if (event.altKey) keys.push("Alt");
  if (event.shiftKey) keys.push("Shift");

  const raw = event.key;
  const key =
    raw === " "
      ? "Space"
      : raw === "Escape"
        ? "Esc"
        : raw.length === 1
          ? raw.toUpperCase()
          : raw.replace(/^Arrow/, "");

  keys.push(key);
  return keys;
}

export function keybindSignature(keys: readonly string[]): string {
  return keys.join("+").toLowerCase();
}

export function KeybindRow({
  item,
  error,
  onChange,
  onReset,
}: {
  item: KeybindSpec;
  error?: string;
  onChange: (keys: readonly string[]) => void;
  onReset?: () => void;
}) {
  const [recording, setRecording] = useState(false);
  const labelId = useId();
  const helpId = useId();
  const isCustom =
    keybindSignature(item.keys) !== keybindSignature(item.defaultKeys);

  function onKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    if (!recording) {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        setRecording(true);
      }
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    if (
      event.key === "Escape" &&
      !event.metaKey &&
      !event.ctrlKey &&
      !event.altKey &&
      !event.shiftKey
    ) {
      setRecording(false);
      return;
    }
    if (
      (event.key === "Backspace" || event.key === "Delete") &&
      !event.metaKey &&
      !event.ctrlKey &&
      !event.altKey &&
      !event.shiftKey
    ) {
      onChange(item.defaultKeys);
      setRecording(false);
      return;
    }
    const captured = formatKeyEvent(event);
    if (!captured) return;
    onChange(captured);
    setRecording(false);
  }

  return (
    <div
      className="fold-keybind-row"
      data-recording={recording ? "true" : "false"}
      data-invalid={error ? "true" : undefined}
    >
      <div className="fold-keybind-main">
        <div className="fold-keybind-copy">
          <strong id={labelId}>{item.label}</strong>
          <span>{item.description}</span>
        </div>
        <div className="fold-keybind-controls">
          {isCustom && onReset && (
            <Button
              variant="quiet"
              size="compact"
              className="fold-keybind-reset"
              aria-label={`Reset ${item.label} shortcut`}
              onClick={() => {
                setRecording(false);
                onReset();
              }}
            >
              Reset
            </Button>
          )}
          <button
            type="button"
            className="fold-keybind-trigger"
            aria-labelledby={labelId}
            aria-describedby={error ? helpId : undefined}
            aria-pressed={recording}
            aria-invalid={error ? true : undefined}
            onClick={() => setRecording((current) => !current)}
            onBlur={() => setRecording(false)}
            onKeyDown={onKeyDown}
          >
            {recording ? (
              <span className="fold-keybind-prompt">
                <i className="fold-keybind-dot" aria-hidden="true" />
                Press keys…
              </span>
            ) : (
              <span className="fold-keybind-keys">
                {item.keys.map((key, index) => (
                  <Keycap key={`${key}-${index}`}>{key}</Keycap>
                ))}
              </span>
            )}
          </button>
        </div>
      </div>
      {error && (
        <small id={helpId} className="fold-keybind-error" role="alert">
          {error}
        </small>
      )}
    </div>
  );
}
