import { useState, useEffect, useLayoutEffect, useRef } from "react";
import { createRoot } from "react-dom/client";
import { GuideSession } from "../../packages/session";
import type { Mark } from "../../packages/protocol";
import { Ink } from "../../packages/ink";
import { Button, Status } from "../../design";
import { GuideBar } from "./GuideBar";
import { Sketch } from "../../design/Sketch";
import "./ui.css";

const commands =
  /^(circle|box|highlight|label|arrow|step|path|show) (save|search)$/i;
type Turn = { command: string; expires: number };
const guide = new GuideSession();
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
    x: x + direction * 186,
    y: y + 80,
  };
  const curve: Mark = {
    id: "curve",
    kind: kind === "path" ? "path" : "arrow",
    points: [
      { x: x + direction * 144, y: y + 80 },
      { x: x + direction * 30, y: y + 96 },
      { x, y: y + 42 },
    ],
  };
  const outline: Mark = {
    id: "outline",
    kind: kind === "box" ? "box" : "ring",
    x: x - target.width / 2 - 12,
    y: y - 33,
    width: target.width + 24,
    height: 66,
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
  const [status, setStatus] = useState("");
  const [fixture, setFixture] = useState("Practice notes");
  const watchdog = useRef<number>(0);
  const surface = useRef<HTMLElement>(null);
  const [history, setHistory] = useState<Turn[]>([]);
  const turn = history.at(-1);
  function clear() {
    setPresented(undefined);
    guide.cancel();
    setMarks([]);
    setHistory([]);
    setStatus("Ink cleared.");
  }
  useEffect(() => {
    function resize() {
      if (turn) clear();
    }
    window.addEventListener("resize", resize);
    return () => window.removeEventListener("resize", resize);
  }, [turn]);
  useLayoutEffect(() => {
    guide.cancel();
    setMarks([]);
    if (!turn) return;
    const epoch = guide.epoch,
      revision = guide.revision + 1;
    setPresented(undefined);
    setStatus("Drawing…");
    const expiry = setTimeout(clear, Math.max(0, turn.expires - Date.now()));
    const job = requestAnimationFrame(() => {
      if (epoch !== guide.epoch) return;
      const batch = draw(turn.command, surface.current!);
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
      else setStatus("Could not draw. Try again.");
    });
    watchdog.current = window.setTimeout(() => {
      if (epoch === guide.epoch) {
        guide.cancel();
        setMarks([]);
        setStatus("Ink unavailable. Try again.");
      }
    }, 2000);
    return () => {
      cancelAnimationFrame(job);
      clearTimeout(expiry);
      clearTimeout(watchdog.current);
    };
  }, [turn]);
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
          setPresented(turn.command);
          setStatus(describe(turn.command));
        }
      });
    });
    return () => cancelAnimationFrame(frame);
  }, [marks]);
  function undo() {
    const previous = history
      .slice(0, -1)
      .filter((item) => item.expires > Date.now());
    if (previous.length) setHistory(previous);
    else clear();
  }
  function submit(value: string) {
    if (/^clear$/i.test(value)) clear();
    else if (/^undo$/i.test(value)) undo();
    else if (!commands.test(value)) return false;
    else
      setHistory([
        ...history.slice(-19),
        { command: value, expires: Date.now() + 30000 },
      ]);
    return true;
  }
  return (
    <main>
      <GuideBar
        active={Boolean(turn)}
        canUndo={history.length > 1}
        presented={presented}
        status={status}
        submit={submit}
        undo={undo}
        clear={clear}
      />
      <section ref={surface} aria-label="Practice window">
        <nav aria-label="Practice controls">
          <Button
            icon="search"
            id="search"
            onClick={() => {
              setFixture("Search opened");
              if (presented?.toLowerCase().endsWith(" search"))
                setStatus("Search is open.");
            }}
          >
            Search
          </Button>
          <span aria-live="polite">{fixture}</span>
          <Button
            icon="save"
            id="save"
            onClick={() => {
              setFixture("Notes saved");
              if (presented?.toLowerCase() === "circle save")
                setStatus("Saved. Try Arrow Search.");
            }}
          >
            Save
          </Button>
        </nav>
        <article>
          <div>
            <small>Field notes &nbsp; / &nbsp; 01</small>
            <h1>Morning walk</h1>
            <p>Follow the creek to the old footbridge.</p>
            <p>Look for wattle along the path.</p>
          </div>
          <Sketch />
        </article>
        <Ink marks={marks} />
      </section>
      <footer>
        <Status tone="success">Offline</Status>
        <span>Only this practice note is visible to Guide.</span>
      </footer>
    </main>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
