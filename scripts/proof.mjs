import { _electron } from "playwright";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { resolve } from "node:path";
await mkdir(".tmp", { recursive: true });
const profile = await mkdtemp(resolve(".tmp/proof-profile-"));
const app = await _electron.launch({
  args: ["apps/desktop/main.cjs", "--user-data-dir=" + profile],
});
try {
  const page = await app.firstWindow();
  page.setDefaultTimeout(4500);
  const input = page.getByLabel("Guide command");
  const button = (name) => page.getByRole("button", { name, exact: true });
  const options = button("Guide options");
  const status = page.locator("output");
  const waitForInk = async (command) => {
    const messages = {
      "Circle Save": "Click Save through the circle.",
      "Circle Search": "Click Search through the circle.",
      "Arrow Search": "The arrow points to Search.",
      "Box Save": "Boxed Save.",
    };
    assert.ok(messages[command]);
    await status.filter({ hasText: messages[command] }).waitFor();
  };
  const presented = async (command) => {
    await input.fill(command);
    await input.press("Enter");
    await waitForInk(command);
  };
  const screenshot = (name) =>
    page.screenshot({ path: ".tmp/" + name + ".png", scale: "css" });
  await button("Skip").waitFor();
  assert.equal(await input.inputValue(), "Circle Save");
  assert.equal(
    await input.evaluate((el) => el === document.activeElement),
    true,
  );
  await screenshot("first-run");
  await input.press("Enter");
  await waitForInk("Circle Save");
  await page.locator("svg ellipse").waitFor();
  await page.locator("svg text").filter({ hasText: "Save" }).waitFor();
  assert.equal(
    await input.evaluate((el) => el === document.activeElement),
    true,
  );
  await screenshot("dark");
  await page.locator("#save").click();
  await page.getByText("Notes saved").waitFor();
  await page.reload();
  await input.waitFor();
  assert.equal(await input.inputValue(), "");
  assert.equal(await button("Skip").count(), 0);
  await options.click();
  await button("Replay introduction").click();
  await button("Skip").click();
  assert.equal(await input.inputValue(), "");
  await page.reload();
  await input.waitFor();
  assert.equal(await button("Skip").count(), 0);
  await options.click();
  await button("Replay introduction").click();
  await button("Draw").click();
  await waitForInk("Circle Save");
  await options.click();
  await screenshot("options");
  await button("Light theme").click();
  await button("Arrow Search").click();
  await waitForInk("Arrow Search");
  await screenshot("light");
  await page.locator("#search").click();
  await page.getByText("Search opened").waitFor();
  await button("Undo").click();
  await waitForInk("Circle Save");
  await button("Minimise Guide").click();
  await button("Open Guide").waitFor();
  assert.equal(await page.locator("svg ellipse").count(), 1);
  await screenshot("minimised");
  await page.keyboard.press("Control+k");
  await input.waitFor();
  await input.fill("Box Search");
  await input.press("Enter");
  await input.press("Escape");
  await page.waitForTimeout(300);
  assert.equal(await status.textContent(), "Ink cleared.");
  assert.equal(await page.locator("[data-mark-kind]").count(), 0);
  await app.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()[0].setSize(660, 610),
  );
  await page.waitForFunction(() => window.innerWidth <= 660);
  await input.fill("Invalid");
  await input.press("Enter");
  await page.getByRole("alert").waitFor();
  assert.equal(await input.getAttribute("aria-invalid"), "true");
  await presented("Circle Search");
  assert.equal(await input.getAttribute("aria-invalid"), null);
  assert.ok(
    await page.evaluate(() => {
      const page = document.documentElement;
      return (
        page.scrollWidth <= page.clientWidth &&
        page.scrollHeight <= page.clientHeight
      );
    }),
    "The smallest Guide window must contain the full keyboard controls",
  );
  await screenshot("compact");
  await input.fill("something else");
  await input.press("Enter");
  await page.getByRole("alert").waitFor();
  await button("Clear ink Esc").click();
  assert.equal(await page.locator("[data-mark-kind]").count(), 0);
  await page.clock.install();
  await presented("Box Save");
  await page.clock.fastForward(31000);
  await status.filter({ hasText: "Ink cleared." }).waitFor();
  assert.equal(await page.locator("[data-mark-kind]").count(), 0);
  console.log(
    "Passed first use, return, replay, skip, keyboard, minimisation, compact layout, validation, expiry, themes, focus, click-through, replacement, undo and cancellation",
  );
} finally {
  await app.close();
  await rm(profile, { recursive: true, force: true });
}
