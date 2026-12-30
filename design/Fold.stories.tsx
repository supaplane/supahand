import type { Meta, StoryObj } from "@storybook/react-vite";
import { Button, Wordmark, Field, Keycap, Status } from "./index";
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
