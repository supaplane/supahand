import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import {
  AppTile,
  Button,
  defaultAuthModes,
  defaultKeybinds,
  defaultPlans,
  defaultSpeechModels,
  defaultVideoModels,
  defaultVisionModels,
  KeybindRow,
  ProviderLogo,
  providerIds,
  providerLogos,
  Segmented,
  Select,
  SettingsMenu,
  Switch,
} from "./index";

describe("Fold logos, dropdowns, keybinds and settings", () => {
  test("provider logos use LobeHub SVGs and render monochrome paths", () => {
    expect(providerIds.length).toBeGreaterThanOrEqual(12);
    const lobehubIds = providerIds.filter(
      (id) => providerLogos[id].source === "lobehub",
    );
    expect(lobehubIds.length).toBeGreaterThanOrEqual(11);
    for (const id of providerIds) {
      const html = renderToStaticMarkup(
        <ProviderLogo provider={id} decorative={false} />,
      );
      expect(html).toContain(`data-provider="${id}"`);
      expect(html).toContain(`aria-label="${providerLogos[id].name}"`);
      expect(html).toContain("<path");
    }
    const tile = renderToStaticMarkup(<AppTile />);
    expect(tile).toContain("fold-app-tile");
    expect(tile).toContain("Supahand app icon");
  });

  test("model and plan presets reference valid providers and safe offline defaults", () => {
    for (const list of [
      defaultVisionModels,
      defaultVideoModels,
      defaultSpeechModels,
      defaultAuthModes,
    ]) {
      expect(list.length).toBeGreaterThan(1);
      for (const option of list) {
        if (option.provider) {
          expect(providerLogos[option.provider]).toBeDefined();
        }
      }
    }
    for (const plan of defaultPlans) {
      expect(providerLogos[plan.provider]).toBeDefined();
    }
    expect(defaultVideoModels[0].value).toBe("snapshots-only");
    expect(defaultPlans.find((p) => p.id === "ollama")?.connected).toBe(true);
    expect(defaultPlans.find((p) => p.id === "claude")?.authKind).toBe("key");
    expect(defaultPlans.find((p) => p.id === "gemini")?.authKind).toBe("key");
    expect(defaultPlans.find((p) => p.id === "openrouter")?.authKind).toBe(
      "pkce",
    );
  });

  test("Select renders accessible combobox trigger, provider logo and hint or error", () => {
    const html = renderToStaticMarkup(
      <Select
        id="video-pick"
        label="Video model"
        options={defaultVideoModels}
        value="gemini-live"
        onChange={() => {}}
        hint="Live sharing stays off until started."
      />,
    );
    expect(html).toContain('aria-haspopup="listbox"');
    expect(html).toContain('aria-expanded="false"');
    expect(html).toContain("Gemini Live");
    expect(html).toContain('data-provider="gemini"');
    expect(html).toContain("Live sharing stays off until started.");

    const invalid = renderToStaticMarkup(
      <Select
        id="video-err"
        label="Video model"
        options={defaultVideoModels}
        value=""
        onChange={() => {}}
        error="Choose a video mode."
      />,
    );
    expect(invalid).toContain('aria-invalid="true"');
    expect(invalid).toContain('role="alert"');
  });

  test("KeybindRow renders keycaps, reset state and conflict alert", () => {
    const html = renderToStaticMarkup(
      <KeybindRow
        item={{
          ...defaultKeybinds[0],
          keys: ["Alt", "G"],
        }}
        error="Already used by Quick command."
        onChange={() => {}}
        onReset={() => {}}
      />,
    );
    expect(html).toContain("Toggle Guide bar");
    expect(html).toContain("<kbd");
    expect(html).toContain("Alt");
    expect(html).toContain("Reset");
    expect(html).toContain('role="alert"');
  });

  test("Switch and SettingsMenu render working defaults, plans and keybinds", () => {
    const sw = renderToStaticMarkup(
      <Switch
        id="local"
        label="Local-only mode"
        description="Block hosted requests."
        checked={true}
        onChange={() => {}}
      />,
    );
    expect(sw).toContain('role="switch"');
    expect(sw).toContain('aria-checked="true"');

    const modelsHtml = renderToStaticMarkup(
      <SettingsMenu initialTab="models" />,
    );
    expect(modelsHtml).toContain('role="tablist"');
    expect(modelsHtml).toContain('role="radiogroup"');
    expect(modelsHtml).toContain("Off — snapshots only");
    expect(modelsHtml).toContain("http://127.0.0.1:11434");
    expect(modelsHtml).toContain("Offline ready");

    const plansHtml = renderToStaticMarkup(<SettingsMenu initialTab="plans" />);
    expect(plansHtml).toContain("OAuth PKCE");
    expect(plansHtml).toContain("AI Studio API key");
    expect(plansHtml).toContain("Anthropic Claude");
    expect(plansHtml).not.toContain('data-variant="primary"');

    const keybindsHtml = renderToStaticMarkup(
      <SettingsMenu initialTab="keybinds" />,
    );
    expect(keybindsHtml).toContain("Keyboard shortcuts");
    expect(keybindsHtml).toContain("Toggle Guide bar");
    expect(keybindsHtml).toContain("Toggle live video stream");

    const compact = renderToStaticMarkup(
      <Button size="compact">Add key</Button>,
    );
    expect(compact).toContain('data-size="compact"');
    const seg = renderToStaticMarkup(
      <Segmented
        label="Appearance"
        options={[
          { value: "dark", label: "Charcoal" },
          { value: "light", label: "Paper" },
        ]}
        value="dark"
        onChange={() => {}}
      />,
    );
    expect(seg).toContain('role="radio"');
    expect(seg).toContain("Charcoal");
  });
});
