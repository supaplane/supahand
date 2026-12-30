import assert from "node:assert/strict";
import { chromium } from "playwright";
const b = await chromium.launch({ channel: process.env.BROWSER_CHANNEL });
try {
  const p = await b.newPage({ viewport: { width: 540, height: 350 } });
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
    })) {
      await p.goto(
        "http://fixture.local/iframe.html?viewMode=story&id=fold-guide--" +
          story +
          "&globals=theme:" +
          theme,
      );
      const root = p.locator("#storybook-root [data-theme=" + theme + "]");
      await root.locator(selector).first().waitFor();
      if (story === "practice")
        await root.screenshot({ path: ".tmp/" + theme + "-story.png" });
      assert.deepEqual(errors, [], theme + " " + story + " raised a page error");
      console.log(theme, story);
    }
} finally {
  await b.close();
}
