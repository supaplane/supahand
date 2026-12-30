import type { Preview } from "@storybook/react-vite";
import "../design/fold.css";

export default {
  globalTypes: {
    theme: {
      toolbar: {
        icon: "paintbrush",
        items: ["dark", "light"],
        dynamicTitle: true,
      },
    },
  },
  initialGlobals: { theme: "dark" },
  decorators: [
    (Story, { globals }) => (
      <div
        data-theme={globals.theme}
        style={{
          padding: 32,
          color: "var(--fold-text-primary)",
          background: "var(--fold-bg-app)",
          fontFamily: "var(--fold-font-ui)",
        }}
      >
        <Story />
      </div>
    ),
  ],
} satisfies Preview;
