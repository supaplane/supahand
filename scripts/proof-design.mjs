import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { resolve } from "node:path";
import { _electron } from "playwright";

// Resolve nested themes and colour mixes in Chromium itself.
async function contrast(page) {
  const colours = await page.evaluate(() => {
    const swatch = document.createElement("span");
    document.body.append(swatch);
    const ctx = document.createElement("canvas").getContext("2d");
    const result = {};
    for (const name of [
      "bg-app",
      "bg-panel",
      "bg-elevated",
      "bg-inset",
      "bg-selected",
      "bg-error",
      "bg-hover",
      "text-primary",
      "text-secondary",
      "text-muted",
      "text-subtle",
      "text-success",
      "text-error",
      "border-control",
      "border-focus",
      "accent",
      "accent-hover",
      "text-on-accent",
    ]) {
      swatch.style.color = "var(--fold-" + name + ")";
      ctx.fillStyle = getComputedStyle(swatch).color;
      ctx.fillRect(0, 0, 1, 1);
      result[name] = [...ctx.getImageData(0, 0, 1, 1).data].slice(0, 3);
    }
    swatch.remove();
    return result;
  });
  function luminance(name) {
    const [r, g, b] = colours[name].map((channel) => {
      const c = channel / 255;
      return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  }
  function check(a, b, minimum) {
    const x = luminance(a),
      y = luminance(b);
    const ratio = (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
    assert.ok(ratio >= minimum, `${a} against ${b} is ${ratio.toFixed(2)}:1`);
  }
  for (const bg of Object.keys(colours).filter((name) =>
    name.startsWith("bg-"),
  )) {
    for (const text of [
      "primary",
      "secondary",
      "muted",
      "subtle",
      "success",
      "error",
    ])
      check("text-" + text, bg, 4.5);
    check("border-focus", bg, 3);
    check("border-control", bg, 3);
  }
  for (const accent of ["accent", "accent-hover"])
    check("text-on-accent", accent, 4.5);
}

await mkdir(".tmp", { recursive: true });
const app = await _electron.launch({ args: ["apps/desktop/main.cjs"] });
try {
  const page = await app.firstWindow();
  page.setDefaultTimeout(5000);
  const failures = [];
  page.on("pageerror", (error) => failures.push(error.message));
  await page.locator("#command").waitFor();
  await app.evaluate(async ({ BrowserWindow }, file) => {
    const window = BrowserWindow.getAllWindows()[0];
    window.setContentSize(1080, 820);
    await window.loadFile(file);
  }, resolve("design/index.html"));
  const button = (name) => page.getByRole("button", { name, exact: true });
  await button("Circle").waitFor();
  await page.emulateMedia({ reducedMotion: "reduce" });
  for (const theme of ["dark", "light"]) {
    if (theme === "light") await button("Light theme").click();
    assert.equal(await page.locator("html").getAttribute("data-theme"), theme);
    await contrast(page);
    await page.screenshot({
      path: ".tmp/fold-" + theme + ".png",
      fullPage: true,
      scale: "css",
    });
  }
  await button("Circle").focus();
  await page.keyboard.press("Space");
  assert.equal(await page.locator('[data-mark-kind="ring"]').count(), 0);
  await button("Show all").click();
  assert.equal(await page.locator("[data-mark-kind]").count(), 4);
  assert.ok(await button("Saving").isDisabled());
  const input = page.getByLabel("Annotation");
  await input.fill("");
  await input.press("Enter");
  await page.getByRole("alert").waitFor();
  assert.equal(await input.getAttribute("aria-invalid"), "true");
  await input.fill("Creek");
  await input.press("Enter");
  await page.locator("svg text").filter({ hasText: "Creek" }).waitFor();
  await input.press("Escape");
  assert.equal(await page.locator("[data-mark-kind]").count(), 0);
  const videoTrigger = page.locator("#catalogue-video-model");
  await videoTrigger.focus();
  await page.keyboard.press("ArrowDown");
  const listbox = page.locator("#catalogue-video-model-listbox");
  await listbox.waitFor();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  assert.equal(await listbox.count(), 0);
  assert.match(await videoTrigger.innerText(), /Gemini Live/);
  const localSwitch = page.locator("#catalogue-settings-local-only");
  assert.equal(await localSwitch.getAttribute("aria-checked"), "true");
  await localSwitch.click();
  assert.equal(await localSwitch.getAttribute("aria-checked"), "false");
  await page.getByRole("tab", { name: /Plans & logins/ }).click();
  await page.locator("#catalogue-settings-auth-mode").waitFor();
  await page.keyboard.press("ArrowRight");
  const keybindBtn = page.locator(".fold-keybind-trigger").first();
  await keybindBtn.waitFor();
  await keybindBtn.click();
  assert.equal(await keybindBtn.getAttribute("aria-pressed"), "true");
  await page.keyboard.press("Alt+Shift+P");
  assert.match(await keybindBtn.innerText(), /Alt/);
  await page.getByRole("button", { name: "Reset all" }).click();
  await page.getByRole("tab", { name: /Guide/ }).click();
  await page.locator("#catalogue-settings-clap-sound").waitFor();
  await page.getByRole("tab", { name: /Models/ }).click();
  await localSwitch.click();
  await button("Show all").click();
  await page.keyboard.press("Tab");
  assert.equal(
    await button("Clear ink Esc").evaluate(
      (el) => getComputedStyle(el).transitionDuration.split(",")[0],
    ),
    "0s",
  );
  await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
  const sample = page.locator("figure");
  const background = () =>
    sample.evaluate((el) => getComputedStyle(el).backgroundColor);
  const light = await background();
  await sample.evaluate((el) => {
    el.dataset.theme = "system";
  });
  assert.notEqual(await background(), light);
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  assert.equal(await background(), light);
  await sample.evaluate((el) => {
    delete el.dataset.theme;
  });
  await page.emulateMedia({ forcedColors: "active", reducedMotion: "reduce" });
  await button("Circle").focus();
  assert.equal(
    await button("Circle").evaluate((el) => getComputedStyle(el).outlineStyle),
    "solid",
  );
  assert.ok(
    await page.evaluate(() => matchMedia("(forced-colors: active)").matches),
  );
  assert.deepEqual(failures, []);
  console.log(
    "Fold passed both themes, contrast, keyboard, ink, validation, reduced motion and forced colours",
  );
} finally {
  await app.close();
}
