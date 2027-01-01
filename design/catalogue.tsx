import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  AppTile,
  Button,
  defaultVideoModels,
  defaultVisionModels,
  Field,
  Hands,
  Keycap,
  ProviderLogo,
  providerIds,
  providerLogos,
  Select,
  SettingsMenu,
  Status,
  Switch,
  ThemeButton,
  Wordmark,
} from "./index";
import { Sketch } from "./Sketch";
import { Ink } from "../packages/ink";
import type { Mark } from "../packages/protocol";
import "./catalogue.css";

const marks = {
  ring: { id: "bridge", kind: "ring", x: 84, y: 60, width: 152, height: 72 },
  arrow: {
    id: "pointer",
    kind: "arrow",
    points: [
      { x: 232, y: 23 },
      { x: 203, y: 19 },
      { x: 171, y: 54 },
    ],
  },
  label: { id: "name", kind: "label", x: 272, y: 23, text: "Bridge" },
  draw: {
    id: "trail",
    kind: "path",
    points: [
      { x: 14, y: 144 },
      { x: 37, y: 138 },
      { x: 21, y: 154 },
      { x: 53, y: 144 },
      { x: 67, y: 145 },
      { x: 79, y: 143 },
    ],
  },
} satisfies Record<string, Mark>;
type Tool = keyof typeof marks;
const labels: Record<Tool, string> = {
  ring: "Circle",
  arrow: "Arrow",
  label: "Label",
  draw: "Path",
};
const tools = Object.keys(labels) as Tool[];
const roles = [
  ["Paper", "paper-100"],
  ["Charcoal", "charcoal-900"],
  ["Signal", "accent"],
  ["Saved", "state-landed"],
  ["Error", "state-error"],
];

function Catalogue() {
  const [active, setActive] = useState<Tool[]>(["ring", "arrow", "label"]);
  const [text, setText] = useState("Bridge");
  const [caption, setCaption] = useState(text);
  const [error, setError] = useState("");
  const [sampleVision, setSampleVision] = useState("qwen3-vl-2b-ollama");
  const [sampleVideo, setSampleVideo] = useState("snapshots-only");
  const [sampleLocal, setSampleLocal] = useState(true);
  function clear() {
    setActive([]);
    setError("");
  }
  useEffect(() => {
    function cancel(e: KeyboardEvent) {
      if (e.key === "Escape") clear();
    }
    window.addEventListener("keydown", cancel);
    return () => window.removeEventListener("keydown", cancel);
  }, []);
  function toggle(tool: Tool) {
    setActive((current) =>
      current.includes(tool)
        ? current.filter((t) => t !== tool)
        : [...current, tool],
    );
  }
  return (
    <main className="catalogue">
      <header>
        <Wordmark />
        <ThemeButton />
      </header>
      <section className="specimen">
        <div>
          <h1>Fold</h1>
          <p>Supahand’s desktop design system</p>
          <div className="tools" role="group" aria-label="Ink samples">
            {tools.map((tool) => (
              <Button
                key={tool}
                icon={tool}
                aria-pressed={active.includes(tool)}
                onClick={() => toggle(tool)}
              >
                {labels[tool]}
              </Button>
            ))}
          </div>
        </div>
        <figure>
          <div className="sample">
            <Sketch />
            <Ink
              viewBox="0 0 320 166"
              marks={active.map((key) =>
                key === "label"
                  ? { ...marks.label, text: caption }
                  : marks[key],
              )}
            />
          </div>
          <figcaption aria-live="polite">
            {active.length
              ? active
                  .map((t) =>
                    t === "label" ? "Label “" + caption + "”" : labels[t],
                  )
                  .join(" · ")
              : "Ink cleared"}
          </figcaption>
        </figure>
      </section>
      <section className="controls">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!text.trim()) {
              setError("Enter a label for the sketch.");
              return;
            }
            setCaption(text.trim());
            if (!active.includes("label")) toggle("label");
            setError("");
          }}
        >
          <h2>Label field</h2>
          <Field
            id="sample-label"
            label="Annotation"
            value={text}
            maxLength={7}
            hint="Use up to seven characters in this sample."
            error={error}
            onChange={(e) => {
              setText(e.target.value);
              setError("");
            }}
            action={
              <Button variant="primary" type="submit">
                Apply
              </Button>
            }
          />
        </form>
        <div>
          <h2>Actions and feedback</h2>
          <div className="actions">
            <Button
              onClick={() => setActive(tools)}
              disabled={active.length === tools.length}
            >
              Show all
            </Button>
            <Button variant="danger" onClick={clear} disabled={!active.length}>
              Clear ink <Keycap>Esc</Keycap>
            </Button>
            <Button busy>Saving</Button>
          </div>
          <div className="states">
            <Status>Idle</Status>
            <Status tone="live">Drawing</Status>
            <Status tone="success">Saved</Status>
            <Status tone="error">Failed</Status>
          </div>
        </div>
      </section>
      <section className="logos">
        <h2>Brand and provider logos</h2>
        <div className="brand-marks">
          <div className="mark-card">
            <AppTile size={56} />
            <div>
              <strong>App tile</strong>
              <code>&lt;AppTile /&gt;</code>
            </div>
          </div>
          <div className="mark-card">
            <Hands />
            <div>
              <strong>Mono mark</strong>
              <code>&lt;Hands /&gt;</code>
            </div>
          </div>
          <div className="mark-card">
            <Wordmark />
            <div>
              <strong>Wordmark</strong>
              <code>&lt;Wordmark /&gt;</code>
            </div>
          </div>
        </div>
        <div className="provider-grid" role="list" aria-label="Provider logos">
          {providerIds.map((id) => (
            <div key={id} className="provider-card" role="listitem">
              <ProviderLogo provider={id} size="md" />
              <strong>{providerLogos[id].name}</strong>
              <code>{id}</code>
            </div>
          ))}
        </div>
        <p className="logo-credit">
          Provider marks from <code>@lobehub/icons-static-svg</code> (MIT
          License, LobeHub).
        </p>
      </section>
      <section className="dropdowns">
        <h2>Dropdowns and switches</h2>
        <div className="controls">
          <Select
            id="catalogue-vision-model"
            label="Vision model"
            options={defaultVisionModels}
            value={sampleVision}
            onChange={setSampleVision}
            hint="Grouped by on-device and hosted runtimes with provider marks."
          />
          <Select
            id="catalogue-video-model"
            label="Video model"
            options={defaultVideoModels}
            value={sampleVideo}
            onChange={setSampleVideo}
            hint="Choose snapshots only or an opt-in live video stream."
          />
        </div>
        <div className="switch-sample">
          <Switch
            id="catalogue-local-only"
            label="Local-only routing"
            description="Block hosted vision and live video requests before any crop is captured."
            checked={sampleLocal}
            onChange={setSampleLocal}
          />
        </div>
      </section>
      <section className="settings-showcase">
        <h2>Settings menu</h2>
        <SettingsMenu
          idPrefix="catalogue-settings"
          onThemeChange={(next) => {
            document.documentElement.dataset.theme = next;
          }}
        />
      </section>
      <section className="palette">
        <h2>Colour roles</h2>
        <ul>
          {roles.map(([role, token]) => (
            <li key={role}>
              <span className={token} />
              <strong>{role}</strong>
              <code>--fold-{token}</code>
            </li>
          ))}
        </ul>
      </section>
      <section className="type">
        <h2>Typography</h2>
        <p>
          Inter <span>Interface, controls and body text</span>
        </p>
        <p>
          <code>JetBrains Mono</code>{" "}
          <span>Annotations and keyboard shortcuts</span>
        </p>
        <small>
          System fonts take over when these families are unavailable.
        </small>
      </section>
    </main>
  );
}
createRoot(document.getElementById("root")!).render(<Catalogue />);
