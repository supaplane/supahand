import { useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  Button,
  clapHands,
  Field,
  Hands,
  Icon,
  ThemeButton,
} from "../../design";
import { playClap } from "./clap";

const examples = [
  ["Circle Save", "ring"],
  ["Arrow Search", "arrow"],
  ["Box Save", "box"],
  ["Label Search", "label"],
] as const;
const example = examples[0][0];
const phaseIcons = {
  idle: "ring",
  drawing: "draw",
  marked: "ring",
  success: "tick",
  error: "warning",
} as const;
export type GuideStatus = { phase: keyof typeof phaseIcons; text: string };
const introKey = "supahand.practice.intro";
const soundKey = "supahand.clap.muted";
function soundEnabled() {
  try {
    return localStorage.getItem(soundKey) !== "yes";
  } catch {
    return true;
  }
}

function firstVisit() {
  try {
    return localStorage.getItem(introKey) !== "done";
  } catch {
    return true;
  }
}

type GuideBarProps = {
  active: boolean;
  canUndo: boolean;
  presented: string | undefined;
  status: GuideStatus;
  submit: (command: string) => boolean;
  clear: () => void;
  undo: () => void;
};

export function GuideBar({
  active,
  canUndo,
  presented,
  status,
  submit,
  clear,
  undo,
}: GuideBarProps) {
  const [sound, setSound] = useState(soundEnabled);
  const [intro, setIntro] = useState(firstVisit);
  const [value, setValue] = useState("");
  const [error, setError] = useState("");
  const [small, setSmall] = useState(false);
  const [options, setOptions] = useState(false);
  const field = useRef<HTMLInputElement>(null);
  const compact = useRef<HTMLButtonElement>(null);

  function finishIntro() {
    setIntro(false);
    try {
      localStorage.setItem(introKey, "done");
    } catch {
      /* The session still works without persistent storage. */
    }
  }

  useEffect(() => {
    if (presented && intro) finishIntro();
  }, [presented, intro]);

  useLayoutEffect(() => {
    if (small) compact.current?.focus();
    else field.current?.focus();
  }, [small]);

  function toggleSize() {
    setOptions(false);
    setSmall((current) => !current);
  }

  useEffect(() => {
    function handleKey(event: KeyboardEvent) {
      if (event.isComposing || event.repeat) return;
      if (event.key === "Escape") {
        setOptions(false);
        setError("");
        clear();
        field.current?.focus();
      } else if (
        (event.metaKey || event.ctrlKey) &&
        event.key.toLowerCase() === "k"
      ) {
        event.preventDefault();
        toggleSize();
      }
    }
    const dismiss = () => setOptions(false);
    window.addEventListener("keydown", handleKey);
    window.addEventListener("blur", dismiss);
    return () => {
      window.removeEventListener("keydown", handleKey);
      window.removeEventListener("blur", dismiss);
    };
  }, [clear]);

  function run(command: string) {
    setOptions(false);
    const accepted = submit(command.trim());
    setError(accepted ? "" : "Try “Circle Save” or “Arrow Search”.");
    if (accepted) setValue("");
    field.current?.focus();
    if (!accepted) field.current?.select();
  }

  function toggleIntro() {
    setOptions(false);
    clear();
    setError("");
    if (intro) finishIntro();
    else setIntro(true);
    setValue("");
    field.current?.focus();
  }

  const first = intro && !active && !value;
  const toggleLabel = small ? "Open Guide" : "Minimise Guide";
  return (
    <header className="guide" aria-label="Supahand Guide">
      <form
        className={small ? "mini" : "bar"}
        onSubmit={(event) => {
          event.preventDefault();
          run(first ? example : value);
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
            <Field
              ref={field}
              label="Guide command"
              id="command"
              value={value}
              maxLength={64}
              spellCheck={false}
              autoComplete="off"
              placeholder={first ? example : "Try Circle Save"}
              onChange={(event) => {
                setValue(event.target.value);
                setError("");
                setOptions(false);
              }}
              onClick={() => setOptions(false)}
              aria-describedby={first ? "intro" : undefined}
              error={error}
              action={
                <Button
                  type="submit"
                  variant="primary"
                  title={
                    first
                      ? "Circle Save in the offline practice note (Enter)"
                      : "Draw (Enter)"
                  }
                  disabled={!first && !value.trim()}
                >
                  <span key={first ? "try" : "draw"}>
                    {first ? "Try it" : "Draw"}
                  </span>
                  <Icon name="enter" />
                </Button>
              }
            />
            <Button
              className="options-button"
              aria-expanded={options}
              aria-controls="guide-options"
              aria-label="Guide options"
              title="Guide options"
              variant="quiet"
              onClick={() => setOptions(!options)}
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
      {first && (
        <span id="intro" className="hidden-label">
          Press Enter to circle Save in an offline practice note.
        </span>
      )}
      <div id="guide-options" hidden={!options}>
        {examples.map(([command, icon]) => (
          <Button
            icon={icon}
            key={command}
            variant="quiet"
            onClick={() => run(command)}
          >
            {command}
          </Button>
        ))}
        <ThemeButton />
        <Button
          variant="quiet"
          icon={sound ? "sound" : "muted"}
          aria-pressed={sound}
          onClick={() => {
            setSound(!sound);
            try {
              localStorage.setItem(soundKey, sound ? "yes" : "no");
            } catch {
              /* Keep the preference for this session. */
            }
          }}
        >
          Clap sound
          <span aria-hidden="true" className="switch" />
        </Button>
        <Button variant="quiet" icon="retry" onClick={toggleIntro}>
          {intro ? "Skip" : "Replay introduction"}
        </Button>
        <Button variant="quiet" icon="quit" onClick={() => window.close()}>
          Quit Supahand
        </Button>
      </div>
      <div className="feedback" hidden={small || !active || options}>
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
            setError("");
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
