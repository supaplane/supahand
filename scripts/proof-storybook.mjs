import assert from "node:assert/strict";
import { chromium } from "playwright";
const b = await chromium.launch({ channel: process.env.BROWSER_CHANNEL });
try {
  const p = await b.newPage({ viewport: { width: 900, height: 760 } });
  p.setDefaultTimeout(5000);
  const errors = [];
  p.on("pageerror", (error) => errors.push(error.message));
  await p.route("**/*", (r) => {
    const u = new URL(r.request().url());
    return u.host === "fixture.local"
      ? r.fulfill({ path: ".tmp/storybook" + u.pathname })
      : r.abort();
  });
  for (const theme of ["dark", "light"])
    for (const [story, selector] of Object.entries({
      action: "button",
      busy: "button:disabled",
      command: "#command",
      "invalid-command": "[role=alert]",
      practice: "svg ellipse",
      logos: ".fold-app-tile",
      dropdown: "#story-vision",
      "switch-control": "#story-local",
      settings: "#story-settings-video-model",
      "settings-plans": "#story-plans-auth-mode",
      "settings-keybinds": ".fold-keybind-trigger",
      "settings-guide": "#story-guide-theme",
    })) {
      await p.goto(
        "http://fixture.local/iframe.html?viewMode=story&id=fold-guide--" +
          story +
          "&globals=theme:" +
          theme,
      );
      const root = p.locator("#storybook-root [data-theme=" + theme + "]");
      await root.locator(selector).first().waitFor();
      if (
        story === "practice" ||
        story === "logos" ||
        story === "settings" ||
        story === "settings-plans" ||
        story === "settings-keybinds" ||
        story === "settings-guide"
      )
        await root.screenshot({
          path: ".tmp/" + theme + "-" + story + "-story.png",
        });
      if (story === "dropdown") {
        await root.locator("#story-video").click();
        await root.locator("#story-video-listbox").waitFor();
        await root.screenshot({
          path: ".tmp/" + theme + "-dropdown-story.png",
        });
      }
      assert.deepEqual(
        errors,
        [],
        theme + " " + story + " raised a page error",
      );
      console.log(theme, story);
    }
} finally {
  await b.close();
}
