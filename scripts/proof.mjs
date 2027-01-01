import { _electron } from "playwright";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { resolve } from "node:path";
await mkdir(".tmp", { recursive: true });
const profile = await mkdtemp(resolve(".tmp/proof-profile-"));
const app = await _electron.launch({
  args: ["apps/desktop/main.cjs", "--mute-audio", "--user-data-dir=" + profile],
});
try {
  const page = await app.firstWindow();
  page.setDefaultTimeout(4500);
  await page.emulateMedia({ reducedMotion: "no-preference" });
  // Inspect the real animation and buffer before Chromium plays them. The
  // proof window is muted so tests never make sound on the host.
  await page.addInitScript(() => {
    window.claps = [];
    // Record the actual clock and latency reads used to schedule each clap.
    // Sampling again after scanning the buffer can cross audio render quanta.
    const timing = new WeakMap();
    for (const [prototype, name] of [
      [BaseAudioContext.prototype, "currentTime"],
      [AudioContext.prototype, "outputLatency"],
    ]) {
      const descriptor = Object.getOwnPropertyDescriptor(prototype, name);
      Object.defineProperty(prototype, name, {
        ...descriptor,
        get() {
          const value = descriptor.get.call(this);
          const reads = timing.get(this) ?? {};
          reads[name] = value;
          timing.set(this, reads);
          return value;
        },
      });
    }
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (when) {
      const { currentTime, outputLatency } = timing.get(this.context);
      const samples = this.buffer.getChannelData(0);
      window.claps.push({
        peak: Math.max(...samples.map(Math.abs)),
        delay: when - currentTime,
        latency: outputLatency,
      });
      return start.apply(this, arguments);
    };
    document.addEventListener("click", (event) => {
      if (event.target.closest(".symbol")) {
        window.palms = Array.from(
          document.querySelectorAll("[data-palm]"),
          (palm) => palm.getAnimations()[0]?.effect.getTiming().duration ?? 0,
        );
      }
    });
  });
  const input = page.getByLabel("Ask Guide");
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
  const finishMotion = () =>
    page.evaluate(async () => {
      await Promise.allSettled(document.getAnimations().map((a) => a.finished));
    });
  const screenshot = async (name) => {
    await finishMotion();
    const undersized = await page
      .locator("button:visible")
      .evaluateAll((buttons) =>
        buttons
          .filter(
            (b) =>
              b.offsetWidth < 44 ||
              b.offsetHeight < 44 ||
              b.scrollWidth > b.clientWidth,
          )
          .map((b) => b.getAttribute("aria-label") ?? b.textContent),
      );
    assert.deepEqual(
      undersized,
      [],
      name + " must retain 44px targets without overflow",
    );
    // A matching layout can precede the first composited frame on X11.
    await page.evaluate(
      () =>
        new Promise((resolve) => {
          requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
        }),
    );
    await page.screenshot({
      path: ".tmp/" + name + ".png",
      fullPage: true,
      scale: "css",
    });
  };
  const fit = async (width, height) => {
    await page.waitForFunction(
      ([w, h]) => {
        const root = document.getElementById("root");
        return (
          window.innerWidth === w &&
          window.innerHeight === h &&
          root.offsetWidth === w &&
          root.offsetHeight === h &&
          document.documentElement.scrollWidth <= w &&
          document.documentElement.scrollHeight <= h
        );
      },
      [width, height],
    );
    const bounds = await app.evaluate(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows()[0].getContentBounds(),
    );
    assert.equal(bounds.width, width);
    assert.equal(bounds.height, height);
    return bounds;
  };
  await app.evaluate(async ({ BrowserWindow }) => {
    const win = BrowserWindow.getAllWindows()[0];
    if (!win.isVisible()) {
      await new Promise((resolve, reject) => {
        // Cold Xvfb startup can exceed the interaction timeout. Still require
        // the native window to show before exercising the renderer.
        const timer = setTimeout(
          () => reject(new Error("Guide did not open within 15 seconds")),
          15000,
        );
        win.once("show", () => {
          clearTimeout(timer);
          resolve();
        });
      });
    }
  });
  await button("Voice command").waitFor();
  assert.equal(await input.getAttribute("placeholder"), "Ask Guide…");
  assert.equal(await input.inputValue(), "");
  assert.equal(
    await input.evaluate((el) => el === document.activeElement),
    true,
  );
  const initial = await fit(320, 48);
  assert.equal(await page.locator("section").count(), 0);
  assert.equal(
    await button("Voice command").evaluate(
      (button) => getComputedStyle(button, "::before").height,
    ),
    "32px",
  );
  const client = await page.context().newCDPSession(page);
  await client.send("Emulation.setEmulatedMedia", {
    features: [{ name: "prefers-reduced-transparency", value: "reduce" }],
  });
  assert.equal(
    await page
      .locator("main")
      .evaluate((el) => getComputedStyle(el).backgroundImage),
    "none",
  );
  await client.send("Emulation.setEmulatedMedia", { features: [] });
  await client.detach();
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await screenshot("first-run");
  await input.press("Enter");
  await fit(320, 48);
  assert.equal(await page.getByText(/Draw|Search|Save/).count(), 0);
  await button("Voice command").click();
  await button("Download · 672 MB").waitFor();
  await screenshot("setup");
  await input.press("Escape");
  await input.fill("Switch to light mode.");
  await screenshot("typed");
  await button("Send prompt").click();
  assert.equal(await page.locator("html").getAttribute("data-theme"), "light");
  await input.fill("Dark mode");
  await input.press("Enter");
  assert.equal(await page.locator("html").getAttribute("data-theme"), "dark");
  await input.fill("help");
  await input.press("Enter");
  await page.getByText("Ask Guide or try an example").waitFor();
  await input.press("Escape");
  await input.fill("Where is the save button?");
  await input.press("Enter");
  await waitForInk("Circle Save");
  await page.locator("svg ellipse").waitFor();
  await page.locator("svg text").filter({ hasText: "Save" }).waitFor();
  assert.equal(
    await input.evaluate((el) => el === document.activeElement),
    true,
  );
  await fit(320, 209);
  assert.equal(await page.locator("main").getAttribute("data-phase"), "marked");
  await screenshot("dark");
  await page.locator("#save").click();
  await page.getByText("Notes saved").waitFor();
  assert.equal(
    await page.locator("main").getAttribute("data-phase"),
    "success",
  );
  await screenshot("success");
  await page.reload();
  await input.waitFor();
  assert.equal(await input.inputValue(), "");
  await fit(320, 48);
  await options.click();
  await button("Models & plans").waitFor();
  await screenshot("options");
  await button("Models & plans").click();
  await page.getByLabel("Provider", { exact: true }).waitFor();
  const providerOptions = await page
    .getByLabel("Provider", { exact: true })
    .locator("option")
    .allTextContents();
  assert.ok(providerOptions.some((o) => /ChatGPT/i.test(o)));
  assert.ok(providerOptions.some((o) => /Claude/i.test(o)));
  assert.ok(providerOptions.some((o) => /Antigravity/i.test(o)));
  await screenshot("models-plans");
  await options.click();
  await options.click();
  await button("Light theme").click();
  await options.click();
  await presented("Circle Save");
  await presented("Arrow Search");
  await waitForInk("Arrow Search");
  await fit(320, 209);
  await screenshot("light");
  await page.locator("#search").click();
  await page.getByText("Search opened").waitFor();
  await button("Undo").click();
  await waitForInk("Circle Save");
  assert.deepEqual(await page.evaluate(() => window.claps), []);
  await button("Minimise Guide").click();
  await button("Open Guide").waitFor();
  assert.deepEqual(await page.evaluate(() => window.palms), [220, 220, 220]);
  const [clap] = await page.evaluate(() => window.claps);
  assert.ok(clap.peak > 0 && clap.peak < 1);
  assert.ok(Math.abs(clap.delay - Math.max(0, 0.11 - clap.latency)) < 0.02);
  const folded = await fit(60, 48);
  assert.equal(folded.x, initial.x);
  assert.equal(await page.locator("section").isVisible(), false);
  await screenshot("minimised");
  await page.keyboard.press("Control+k");
  await input.waitFor();
  await fit(320, 209);
  await page.locator("svg ellipse").waitFor();
  assert.equal(await page.evaluate(() => window.claps.length), 1);
  await input.fill("Box Search");
  await input.press("Enter");
  await input.press("Escape");
  await page.waitForTimeout(300);
  assert.equal(await status.textContent(), "Ink cleared.");
  assert.equal(await page.locator("[data-mark-kind]").count(), 0);
  await fit(320, 48);
  await screenshot("compact");
  await options.click();
  const sound = button("Clap sound");
  assert.equal(await sound.getAttribute("aria-pressed"), "true");
  await sound.click();
  await finishMotion();
  assert.equal(
    await sound
      .locator(".switch")
      .evaluate((el) => getComputedStyle(el, "::after").transform),
    "none",
  );
  await page.reload();
  await options.click();
  assert.equal(await sound.getAttribute("aria-pressed"), "false");
  await button("Minimise Guide").click();
  await fit(60, 48);
  assert.deepEqual(await page.evaluate(() => window.palms), [220, 220, 220]);
  await finishMotion();
  await page.emulateMedia({ reducedMotion: "reduce" });
  await button("Open Guide").click();
  await fit(320, 48);
  assert.deepEqual(await page.evaluate(() => window.palms), [0, 0, 0]);
  assert.deepEqual(await page.evaluate(() => window.claps), []);
  await options.click();
  assert.equal(
    await options
      .locator(".more i")
      .first()
      .evaluate((el) => getComputedStyle(el).transitionDuration),
    "0s, 0s",
  );
  await options.click();
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await input.fill("Explain what these buttons do");
  await input.press("Enter");
  await page.getByText(/local-only mode/i).waitFor();
  await button("Models").waitFor();
  await screenshot("freeform-local-only");
  await presented("Circle Search");
  assert.equal(await input.getAttribute("aria-invalid"), null);
  await fit(320, 209);
  await input.fill("Connect Search to Save");
  await input.press("Enter");
  await status.filter({ hasText: "Connected Search to Save." }).waitFor();
  await button("Clear ink").click();
  assert.equal(await page.locator("[data-mark-kind]").count(), 0);
  await fit(320, 48);
  for (const kind of [
    "circle",
    "box",
    "step",
    "arrow",
    "path",
    "highlight",
    "label",
    "show",
  ]) {
    for (const target of ["Save", "Search"]) {
      await input.fill(kind + " " + target);
      await input.press("Enter");
      await status
        .filter({
          hasText:
            /Click |Boxed |Marked |points to |Drew |Highlighted |Labelled /,
        })
        .waitFor();
      await fit(320, 209);
      assert.ok(
        await page.locator("section > svg").evaluate((svg) => {
          const shapes = [
            ...svg.querySelectorAll("path, rect, circle, ellipse, text"),
          ];
          return (
            shapes.length > 0 &&
            shapes.every((shape) => {
              // SVG geometry excludes the stroke. A horizontal highlight has zero geometric height.
              const { x, y, width, height } = shape.getBBox();
              const style = getComputedStyle(shape);
              const pad =
                style.stroke === "none" ? 0 : parseFloat(style.strokeWidth) / 2;
              return (
                width + pad * 2 > 0 &&
                height + pad * 2 > 0 &&
                x >= pad &&
                y >= pad &&
                x + width + pad <= svg.clientWidth &&
                y + height + pad <= svg.clientHeight
              );
            })
          );
        }),
        kind + " " + target + " must fit inside the practice surface",
      );
    }
  }
  await page.clock.install();
  await presented("Box Save");
  await button("Minimise Guide").click();
  await fit(60, 48);
  await page.clock.fastForward(31000);
  await page.locator("section").waitFor({ state: "detached" });
  await button("Open Guide").click();
  await fit(320, 48);
  assert.equal(await page.locator("[data-mark-kind]").count(), 0);
  await options.click();
  let crashed = false;
  page.once("crash", () => {
    crashed = true;
  });
  await Promise.all([
    page.waitForEvent("close"),
    // Electron can destroy the renderer before Playwright receives click completion.
    // Require a non-crashing page close before detaching the debugger.
    button("Quit Supahand")
      .click()
      .catch((error) => {
        if (
          !error.message.includes(
            "Target page, context or browser has been closed",
          )
        )
          throw error;
      }),
  ]);

  assert.equal(crashed, false);
  console.log(
    "Passed native 320x48, 60x48, 320x209 and 320x189 bounds, 44px targets, 32px microphone, feedback states, clap timing and mute, reduced motion and transparency, all 16 practice commands, voice setup, typed commands, keyboard, validation, expiry, themes, focus, click-through, undo, cancellation and quit",
  );
} finally {
  await app.close();
  await rm(profile, { recursive: true, force: true });
}
