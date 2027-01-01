import { useState } from "react";
import type { Meta, StoryObj } from "@storybook/react-vite";
import {
  AppTile,
  Button,
  defaultVideoModels,
  defaultVisionModels,
  Field,
  Keycap,
  ProviderLogo,
  providerIds,
  providerLogos,
  Select,
  SettingsMenu,
  Status,
  Switch,
  Wordmark,
} from "./index";
import { Ink } from "../packages/ink";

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

export const Logos: Story = {
  render: () => (
    <div style={{ display: "grid", gap: 24 }}>
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 20,
          flexWrap: "wrap",
        }}
      >
        <AppTile size={56} />
        <Wordmark />
      </div>
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fill, minmax(128px, 1fr))",
          gap: 12,
        }}
      >
        {providerIds.map((id) => (
          <div
            key={id}
            style={{
              display: "grid",
              gap: 8,
              padding: 12,
              borderRadius: "var(--fold-radius-md)",
              border: "1px solid var(--fold-border-hairline)",
              background: "var(--fold-bg-panel)",
            }}
          >
            <ProviderLogo provider={id} size="md" />
            <span style={{ fontSize: "var(--fold-font-size-label)" }}>
              {providerLogos[id].name}
            </span>
          </div>
        ))}
      </div>
    </div>
  ),
};

export const Dropdown: Story = {
  render: () => {
    const [vision, setVision] = useState("qwen3-vl-2b-ollama");
    const [video, setVideo] = useState("gemini-live");
    return (
      <div
        style={{
          display: "grid",
          gap: 20,
          maxWidth: 460,
          paddingBottom: 310,
        }}
      >
        <Select
          id="story-vision"
          label="Vision model"
          options={defaultVisionModels}
          value={vision}
          onChange={setVision}
          hint="On-device models run locally without uploading crops."
        />
        <Select
          id="story-video"
          label="Video and live stream model"
          options={defaultVideoModels}
          value={video}
          onChange={setVideo}
          hint="Live video stays off until started."
        />
      </div>
    );
  },
};

export const SwitchControl: Story = {
  render: () => {
    const [localOnly, setLocalOnly] = useState(false);
    return (
      <div style={{ maxWidth: 460 }}>
        <Switch
          id="story-local"
          label="Local-only mode"
          description="Keep screen captures and audio on this device."
          checked={localOnly}
          onChange={setLocalOnly}
        />
      </div>
    );
  },
};

export const Settings: Story = {
  render: () => (
    <div style={{ maxWidth: 820 }}>
      <SettingsMenu idPrefix="story-settings" initialTab="models" />
    </div>
  ),
};

export const SettingsPlans: Story = {
  render: () => (
    <div style={{ maxWidth: 820 }}>
      <SettingsMenu idPrefix="story-plans" initialTab="plans" />
    </div>
  ),
};

export const SettingsKeybinds: Story = {
  render: () => (
    <div style={{ maxWidth: 820 }}>
      <SettingsMenu idPrefix="story-keybinds" initialTab="keybinds" />
    </div>
  ),
};

export const SettingsGuide: Story = {
  render: () => (
    <div style={{ maxWidth: 820 }}>
      <SettingsMenu idPrefix="story-guide" initialTab="guide" />
    </div>
  ),
};
