import { useMemo, useSyncExternalStore } from "react";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { Button, Wordmark, Field, Keycap, Status } from "./index";
import {
  Ink,
  LayeredInkStore,
  WalkthroughController,
  type ObservationFrame,
} from "../packages/ink";
import { ManualInkToolbar, WalkthroughControls } from "../packages/ink/toolbar";

const meta = {
  title: "Fold/Guide",
  component: Button,
  args: {
    children: "Draw",
    variant: "primary",
    icon: "draw",
    busy: false,
    disabled: false,
  },
  argTypes: {
    variant: {
      control: "select",
      options: ["primary", "secondary", "quiet", "danger"],
    },
  },
} satisfies Meta<typeof Button>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Action: Story = {};
export const Busy: Story = { args: { busy: true, children: "Drawing…" } };
export const Command: Story = {
  render: (args) => (
    <Field
      id="command"
      label="Guide command"
      defaultValue="Circle Save"
      hint={
        <>
          Press <Keycap>Enter</Keycap> to draw.
        </>
      }
      action={<Button {...args} />}
    />
  ),
};
export const InvalidCommand: Story = {
  render: () => (
    <Field
      id="invalid"
      label="Guide command"
      defaultValue="Circle"
      error="Choose Save or Search."
    />
  ),
};
export const Practice: Story = {
  render: () => (
    <div style={{ display: "grid", gap: 24 }}>
      <Wordmark />
      <div style={{ position: "relative", height: 120 }}>
        <div style={{ position: "absolute", left: 24, top: 16 }}>
          <Button icon="save">Save</Button>
        </div>
        <Ink
          marks={[
            { kind: "ring", id: "ring", x: 10, y: 5, width: 130, height: 68 },
            {
              kind: "arrow",
              id: "arrow",
              points: [
                { x: 188, y: 96 },
                { x: 99, y: 100 },
                { x: 82, y: 76 },
              ],
            },
            { kind: "label", id: "label", x: 228, y: 96, text: "Save" },
          ]}
        />
      </div>
      <Status tone="success">Circled Save</Status>
    </div>
  ),
};

const syntheticWalkthroughFrame: ObservationFrame = {
  revision: 1,
  viewport: { x: 0, y: 0, width: 420, height: 140 },
  controls: [
    {
      windowId: "practice",
      controlId: "search-btn",
      role: "button",
      label: "Search",
      bounds: { x: 24, y: 24, width: 112, height: 44 },
    },
    {
      windowId: "practice",
      controlId: "save-btn",
      role: "button",
      label: "Save",
      bounds: { x: 224, y: 24, width: 104, height: 44 },
    },
  ],
};

function ManualInkAndWalkthroughDemo() {
  const { store, walkthrough } = useMemo(() => {
    const layered = new LayeredInkStore();
    layered.setTool("pen");
    layered.setColour("paper");
    layered.beginStroke({ x: 32, y: 102, pressure: 0.5 }, { now: 100 });
    layered.extendStroke({ x: 96, y: 94, pressure: 0.6 });
    layered.extendStroke({ x: 162, y: 106, pressure: 0.45 });
    layered.finishStroke({ dryImmediately: true });
    layered.setColour("settled");
    layered.stampStep({ x: 184, y: 98 }, { now: 200 });
    layered.setColour("signal");
    layered.addCaption({ x: 300, y: 108 }, "User note", { now: 300 });

    const guide = new WalkthroughController({
      id: "save-flow",
      title: "Save practice note",
      steps: [
        {
          id: "find",
          title: "Check Search first",
          caption: "Find your note",
          anchor: {
            windowId: "practice",
            controlId: "search-btn",
            signature: { role: "button", label: "Search" },
          },
        },
        {
          id: "save",
          title: "Save changes",
          caption: "Confirm save",
          anchor: {
            windowId: "practice",
            controlId: "save-btn",
            signature: { role: "button", label: "Save" },
          },
        },
      ],
    });
    const initial = guide.updateObservation(syntheticWalkthroughFrame);
    layered.setAssistantMarks(initial.visibleMarks);
    return { store: layered, walkthrough: guide };
  }, []);

  const inkSnapshot = useSyncExternalStore(
    (listener) => store.subscribe(listener),
    () => store.getSnapshot(),
    () => store.getSnapshot(),
  );
  const walkthroughSnapshot = useSyncExternalStore(
    (listener) => walkthrough.subscribe(listener),
    () => walkthrough.getSnapshot(),
    () => walkthrough.getSnapshot(),
  );

  function syncStep(next: ReturnType<WalkthroughController["next"]>) {
    store.setAssistantMarks(next.visibleMarks);
  }

  return (
    <div style={{ display: "grid", gap: 16 }}>
      <ManualInkToolbar
        snapshot={inkSnapshot}
        onSelectTool={(tool) => store.setTool(tool)}
        onSelectColour={(colour) => store.setColour(colour)}
        onUndoUser={() => store.undoUser()}
        onClearUser={() => store.clearUser()}
        onUndoAssistant={() => store.undoAssistant()}
        onClearAssistant={() => store.clearAssistant()}
      />
      <div style={{ position: "relative", height: 140 }}>
        <div style={{ position: "absolute", left: 24, top: 24 }}>
          <Button icon="search">Search</Button>
        </div>
        <div style={{ position: "absolute", left: 224, top: 24 }}>
          <Button icon="save">Save</Button>
        </div>
        <Ink
          marks={inkSnapshot.assistantMarks}
          userMarks={inkSnapshot.userMarks}
          activeStroke={inkSnapshot.activeStroke}
        />
      </div>
      <WalkthroughControls
        snapshot={walkthroughSnapshot}
        onPrevious={() => syncStep(walkthrough.previous())}
        onNext={() => syncStep(walkthrough.next())}
        onReset={() => syncStep(walkthrough.reset())}
      />
    </div>
  );
}

export const ManualInkAndWalkthrough: Story = {
  render: () => <ManualInkAndWalkthroughDemo />,
};
