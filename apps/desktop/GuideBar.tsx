import { useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  Button,
  Field,
  Hands,
  Keycap,
  Status,
  ThemeButton,
} from "../../design";

const example = "Circle Save";
const introKey = "supahand.practice.intro";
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
  status: string;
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
  const [intro, setIntro] = useState(firstVisit);
  const [value, setValue] = useState(intro ? example : "");
  const [error, setError] = useState("");
  const [small, setSmall] = useState(false);
  const field = useRef<HTMLInputElement>(null);
  const compact = useRef<HTMLButtonElement>(null);
  const options = useRef<HTMLDivElement>(null);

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

  useEffect(() => {
    function handleKey(event: KeyboardEvent) {
      if (event.isComposing || event.repeat) return;
      if (event.key === "Escape") {
        options.current?.hidePopover();
        setError("");
        clear();
      } else if (
        (event.metaKey || event.ctrlKey) &&
        event.key.toLowerCase() === "k"
      ) {
        event.preventDefault();
        options.current?.hidePopover();
        setSmall((current) => !current);
      }
    }
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [clear]);

  function run(command: string) {
    options.current?.hidePopover();
    const accepted = submit(command.trim());
    setError(accepted ? "" : "Try “Circle Save” or “Arrow Search”.");
    if (accepted) setValue("");
    field.current?.focus();
    if (!accepted) field.current?.select();
  }

  function showIntro() {
    options.current?.hidePopover();
    clear();
    setIntro(true);
    setError("");
    setValue(example);
    field.current?.focus();
  }

  const help = intro && !active;
  return (
    <header className="guide" aria-label="Supahand Guide">
      {small ? (
        <Button
          className="compact"
          ref={compact}
          aria-label="Open Guide"
          aria-keyshortcuts="Control+k Meta+k"
          onClick={() => setSmall(false)}
        >
          <Hands /> Supahand {presented && <Status tone="live">Ink on</Status>}
        </Button>
      ) : (
        <form
          className="bar"
          onSubmit={(e) => {
            e.preventDefault();
            run(value);
          }}
        >
          <Button
            variant="quiet"
            className="symbol"
            title="Minimise Guide"
            aria-label="Minimise Guide"
            aria-keyshortcuts="Control+k Meta+k"
            onClick={() => setSmall(true)}
          >
            <Hands />
          </Button>
          <Field
            ref={field}
            label="Guide command"
            id="command"
            value={value}
            maxLength={64}
            spellCheck={false}
            autoComplete="off"
            placeholder="Try Circle Save or Arrow Search"
            onChange={(e) => {
              setValue(e.target.value);
              setError("");
            }}
            aria-describedby={help ? "intro" : undefined}
            error={error}
            action={
              <Button
                type="submit"
                variant="primary"
                icon="draw"
                disabled={!value.trim()}
              >
                Draw
              </Button>
            }
          />
          <Button
            className="options-button"
            popoverTarget="guide-options"
            aria-label="Guide options"
            title="Guide options"
            variant="quiet"
            icon="options"
          />
          <div
            ref={options}
            id="guide-options"
            popover="auto"
            aria-label="Guide options"
          >
            <strong>Try a command</strong>
            {["Circle Save", "Arrow Search", "Box Save", "Label Search"].map(
              (command) => (
                <Button
                  key={command}
                  variant="quiet"
                  onClick={() => run(command)}
                >
                  {command}
                </Button>
              ),
            )}
            <hr />
            <ThemeButton />
            <Button variant="quiet" onClick={showIntro}>
              Replay introduction
            </Button>
          </div>
        </form>
      )}
      <div className="feedback">
        {help && !small && !error && (
          <div id="intro">
            <span>
              {value === example ? (
                <>
                  Press <Keycap>Enter</Keycap> to circle Save in the practice
                  note.
                </>
              ) : (
                "Try a command on the practice note."
              )}
            </span>
            <Button
              variant="quiet"
              onClick={() => {
                finishIntro();
                setValue("");
                field.current?.focus();
              }}
            >
              Skip
            </Button>
          </div>
        )}
        <output
          className={
            (help && !small) || (error && !small) ? "hidden-label" : ""
          }
        >
          {status}
        </output>
        {active && (
          <>
            {!small && !error && canUndo && (
              <Button variant="quiet" icon="undo" onClick={undo}>
                Undo
              </Button>
            )}
            <Button
              variant="quiet"
              onClick={() => {
                setError("");
                clear();
              }}
            >
              Clear ink <Keycap>Esc</Keycap>
            </Button>
          </>
        )}
      </div>
    </header>
  );
}
