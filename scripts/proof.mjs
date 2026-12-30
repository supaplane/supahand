import { _electron } from "playwright";
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
await mkdir(".tmp", { recursive: true });
const app = await _electron.launch({ args: ["apps/desktop/main.cjs"] });
try {
  const page = await app.firstWindow();
  page.setDefaultTimeout(4000);
  const input = page.locator("#command");
  const status = page.locator("output");
  const presented = async (command) => {
    await input.fill(command);
    await input.press("Enter");
    await page.getByText("Presented · " + command, { exact: true }).waitFor();
  };
  await presented("Circle Save");
  await page.locator("svg ellipse").waitFor();
  await page.locator("svg text").filter({ hasText: "Save" }).waitFor();
  assert.equal(
    await input.evaluate((el) => el === document.activeElement),
    true,
  );
  await page.screenshot({ path: ".tmp/dark.png" });
  await page.locator("#save").click();
  await page.getByText("Notes saved").waitFor();
  await page.getByText("Light theme").click();
  await presented("Arrow Search");
  await page.screenshot({ path: ".tmp/light.png" });
  await page.locator("#search").click();
  await page.getByText("Search opened").waitFor();
  await page.getByText("Undo", { exact: true }).click();
  await page.getByText("Presented · Circle Save").waitFor();
  await input.press("Enter");
  await input.press("Escape");
  await page.waitForTimeout(300);
  assert.equal(await status.textContent(), "Ink cleared.");
  assert.equal(await page.locator("svg text").count(), 0);
  await page.clock.install();
  await presented("Box Save");
  await page.clock.fastForward(31000);
  await page.getByText("Ink cleared.").waitFor();
  assert.equal(await page.locator("svg rect").count(), 0);
  console.log(
    "Passed expiry, themes, focus, Save, Search, replacement, undo and pending cancellation",
  );
} finally {
  await app.close();
}
