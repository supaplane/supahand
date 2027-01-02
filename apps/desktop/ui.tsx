import { useCallback, useLayoutEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { GuideSession, type ControlTarget } from "../../packages/session";
import type { Mark } from "../../packages/protocol";
import { Ink } from "../../packages/ink";
import { Button } from "../../design";
import { GuideBar, type GuideStatus } from "./GuideBar";
import "./ui.css";

const commands =
  /^(circle|box|highlight|label|arrow|step|path|show) (save|search)$/i;
type Turn =
  | { kind: "command"; command: string; expires: number }
  | {
      kind: "marks";
      turnKey?: string;
      marks: Mark[];
      summary: string;
      expires: number;
    };

const guide = new GuideSession();

const defaultControls: ControlTarget[] = [
  {
    id: "search",
    name: "Search",
    role: "button",
    aliases: ["find", "search notes"],
    bounds: { x: 24, y: 20, width: 82, height: 44 },
  },
  {
    id: "save",
    name: "Save",
    role: "button",
    aliases: ["save note", "save notes"],
    bounds: { x: 214, y: 20, width: 82, height: 44 },
  },
];

function draw(command: string, surface: HTMLElement): Mark[] {
  const [kind, name] = command.toLowerCase().split(" ");
  const base = surface.getBoundingClientRect();
  const target = surface.querySelector("#" + name)!.getBoundingClientRect();
  const x = target.left - base.left + target.width / 2,
    y = target.top - base.top + target.height / 2;
  const direction = name === "save" ? -1 : 1;
  const label: Mark = {
    id: "caption",
    kind: "label",
    text: name === "save" ? "Save" : "Search",
    x: base.width / 2,
    y: y + 58,
  };
  const curve: Mark = {
    id: "curve",
    kind: kind === "path" ? "path" : "arrow",
    points: [
      { x: base.width / 2 - direction * 42, y: y + 58 },
      { x: x + direction * 12, y: y + 62 },
      { x, y: y + 35 },
    ],
  };
  const outline: Mark = {
    id: "outline",
    kind: kind === "box" ? "box" : "ring",
    x: x - target.width / 2 - 9,
    y: y - 30,
    width: target.width + 18,
    height: 60,
  };
  switch (kind) {
    case "step":
      return [{ id: "step", kind: "step", x, y: y + 62, number: 1 }];
    case "label":
      return [{ ...label, x, y: y + 62 }];
    case "highlight":
      return [
        {
          id: "highlight",
          kind: "highlighter",
          points: [
            { x: x - target.width / 2, y },
            { x: x + target.width / 2, y },
          ],
        },
      ];
    case "box":
      return [outline];
    case "path":
    case "arrow":
      return [curve, label];
    default:
      return [outline, curve, label];
  }
}

function describe(command: string) {
  const [kind, name] = command.toLowerCase().split(" ");
  const target = name === "save" ? "Save" : "Search";
  switch (kind) {
    case "arrow":
      return "The arrow points to " + target + ".";
    case "box":
      return "Boxed " + target + ".";
    case "highlight":
      return "Highlighted " + target + ".";
    case "step":
      return "Marked " + target + " as step 1.";
    case "label":
      return "Labelled " + target + ".";
    case "path":
      return "Drew a path to " + target + ".";
    default:
      return "Click " + target + " through the circle.";
  }
}

function App() {
  const [presented, setPresented] = useState<string>();
  const [marks, setMarks] = useState<Mark[]>([]);
  const [status, setStatus] = useState<GuideStatus>({
    phase: "idle",
    text: "",
  });
  const [fixture, setFixture] = useState("Practice");
  const watchdog = useRef<number>(0);
  const surface = useRef<HTMLElement>(null);
  const [history, setHistory] = useState<Turn[]>([]);
  const turn = history.at(-1);

  const clear = useCallback(() => {
    setPresented(undefined);
    guide.cancel();
    setMarks([]);
    setHistory([]);
    setStatus({ phase: "idle", text: "Ink cleared." });
  }, []);

  useLayoutEffect(() => {
    guide.cancel();
    setMarks([]);
    if (!turn) return;
    const epoch = guide.epoch,
      revision = guide.revision + 1;
    setPresented(undefined);
    setStatus({ phase: "drawing", text: "Drawing…" });
    const expiry = setTimeout(clear, Math.max(0, turn.expires - Date.now()));
    const batch =
      turn.kind === "command"
        ? draw(turn.command, surface.current!)
        : turn.marks;
    if (
      guide.deliver({
        version: 1,
        type: "draw",
        epoch,
        revision,
        marks: batch,
      })
    )
      setMarks(batch);
    else {
      setStatus({ phase: "error", text: "Could not draw. Try again." });
      return () => clearTimeout(expiry);
    }
    watchdog.current = window.setTimeout(() => {
      if (epoch === guide.epoch) {
        guide.cancel();
        setMarks([]);
        setStatus({ phase: "error", text: "Ink unavailable. Try again." });
      }
    }, 2000);
    return () => {
      clearTimeout(expiry);
      clearTimeout(watchdog.current);
    };
  }, [turn, clear]);

  useLayoutEffect(() => {
    if (!marks.length || !turn) return;
    const epoch = guide.epoch,
      revision = guide.revision;
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => {
        if (
          guide.deliver({
            version: 1,
            type: "ack",
            epoch,
            revision,
            ids: marks.map((m) => m.id),
          })
        ) {
          clearTimeout(watchdog.current);
          const tag = turn.kind === "command" ? turn.command : turn.summary;
          setPresented(tag);
          setStatus({
            phase: "marked",
            text:
              turn.kind === "command" ? describe(turn.command) : turn.summary,
          });
        }
      });
    });
    return () => cancelAnimationFrame(frame);
  }, [marks, turn]);

  function undo() {
    const previous = history
      .slice(0, -1)
      .filter((item) => item.expires > Date.now());
    if (previous.length) setHistory(previous);
    else clear();
  }

  // Collapse streaming mark updates for the same turnKey into a single Undo entry.
  const presentMarks = useCallback(
    (incoming: Mark[], summary: string, turnKey?: string) => {
      if (!incoming.length) return;
      setFixture("Practice");
      const next: Turn = {
        kind: "marks",
        turnKey,
        marks: incoming,
        summary,
        expires: Date.now() + 30000,
      };
      setHistory((prev) => {
        const last = prev.at(-1);
        if (
          turnKey &&
          last &&
          last.kind === "marks" &&
          last.turnKey === turnKey
        ) {
          return [...prev.slice(0, -1), next];
        }
        return [...prev.slice(-19), next];
      });
    },
    [],
  );

  function submit(value: string) {
    if (/^clear$/i.test(value)) clear();
    else if (/^undo$/i.test(value)) undo();
    else if (commands.test(value)) {
      setFixture("Practice");
      setHistory((prev) => [
        ...prev.slice(-19),
        { kind: "command", command: value, expires: Date.now() + 30000 },
      ]);
    } else {
      return false;
    }
    return true;
  }

  return (
    <main data-phase={status.phase}>
      <GuideBar
        active={Boolean(turn)}
        canUndo={history.length > 1}
        status={status}
        controls={defaultControls}
        submit={submit}
        presentMarks={presentMarks}
        undo={undo}
        clear={clear}
      />
      {turn && (
        <section ref={surface} aria-label="Offline practice note">
          <nav aria-label="Practice controls">
            <Button
              icon="search"
              id="search"
              onClick={() => {
                setFixture("Search opened");
                if (presented?.toLowerCase().endsWith(" search"))
                  setStatus({ phase: "success", text: "Search is open." });
              }}
            >
              Search
            </Button>
            <span aria-live="polite">
              <span key={fixture}>{fixture}</span>
            </span>
            <Button
              icon="save"
              id="save"
              onClick={() => {
                setFixture("Notes saved");
                if (presented?.toLowerCase().endsWith(" save"))
                  setStatus({
                    phase: "success",
                    text: "Saved. Try Arrow Search.",
                  });
              }}
            >
              Save
            </Button>
          </nav>
          <Ink marks={marks} />
        </section>
      )}
    </main>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
