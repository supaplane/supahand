import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import type { LiveState } from "./live";
import { LiveIndicator } from "./LiveIndicator";

const noop = () => {};
const render = (state: Partial<LiveState>) =>
  renderToStaticMarkup(
    <LiveIndicator
      state={{
        phase: "live",
        consent: "granted",
        indicator: "sharing",
        muted: false,
        level: 0.5,
        destination: "Synthetic service",
        ...state,
      }}
      accept={noop}
      decline={noop}
      setMuted={noop}
      disconnect={noop}
    />,
  );

describe("LiveIndicator", () => {
  test("renders nothing when off and asks before sharing", () => {
    const off = { phase: "off", indicator: "hidden" } as const;
    expect(render({ ...off, consent: "none" })).toBe("");
    const prompt = render({ ...off, consent: "requested" });
    expect(prompt).toContain("Share live audio with Synthetic service?");
    expect(prompt).toContain("Start sharing");
    expect(prompt).toContain("Not now");
    expect(render({ ...off, error: "Microphone disconnected." })).toContain(
      'role="alert"',
    );
  });

  test("shows sharing, level, mute and disconnect", () => {
    const html = render({});
    expect(html).toContain("Sharing live audio with Synthetic service");
    expect(html).toContain('aria-label="Microphone input level"');
    expect(html).toContain('value="0.5"');
    expect(html).toContain('aria-pressed="false"');
    expect(html).toContain("Disconnect");
  });

  test("stays visible while muted, paused or connecting", () => {
    const muted = render({ muted: true, indicator: "muted" });
    expect(muted).toContain("Muted. Nothing is being sent");
    expect(muted).toContain('aria-pressed="true"');
    expect(render({ indicator: "paused" })).toContain("Paused.");
    expect(render({ phase: "connecting", indicator: "connecting" })).toContain(
      "Connecting to",
    );
  });

  test("uses only declared Fold tokens and no literal colours", () => {
    const read = (path: string) =>
      readFileSync(new URL(path, import.meta.url), "utf8");
    const css = read("./live-indicator.css");
    const fold = read("../../design/fold.css");
    for (const [, name] of css.matchAll(/var\((--[\w-]+)/g))
      expect(fold).toContain(`${name}:`);
    expect(css).not.toMatch(/#[\da-f]{3,8}\b|(?:rgb|hsl)a?\(/i);
  });
});
