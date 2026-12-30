// Opt in with a verified pack directory and a synthetic "Switch to light mode"
// clip (mono 16 kHz f32le). No network, microphone or saved user profile.
import { _electron } from "playwright";
import { mkdir, mkdtemp, readFile, rm, symlink } from "node:fs/promises";
import { join, resolve } from "node:path";
import assert from "node:assert/strict";

const [root, fixture] = process.argv.slice(2);
assert(
  root && fixture,
  "Pass the parakeet-v3 directory and a synthetic .f32 clip",
);
const bytes = await readFile(fixture);
assert(
  bytes.length % 4 === 0 && bytes.length > 0 && bytes.length <= 16000 * 4 * 10,
);
const pcm = new Float32Array(bytes.buffer, bytes.byteOffset, bytes.length / 4);
await mkdir(".tmp", { recursive: true });
const profile = await mkdtemp(resolve(".tmp/voice-proof-"));
let app;
try {
  await mkdir(join(profile, "voice"));
  await symlink(
    resolve(root),
    join(profile, "voice", "parakeet-v3"),
    process.platform === "win32" ? "junction" : "dir",
  );
  app = await _electron.launch({
    args: [
      "apps/desktop/main.cjs",
      "--mute-audio",
      "--use-fake-device-for-media-stream",
      "--user-data-dir=" + profile,
    ],
  });
  const page = await app.firstWindow();
  page.setDefaultTimeout(20000);
  const button = (name) => page.getByRole("button", { name, exact: true });
  const mic = button("Voice command"),
    stop = button("Stop listening");
  const theme = () => page.locator("html").getAttribute("data-theme");
  const shot = (name) =>
    page.screenshot({ path: ".tmp/" + name + ".png", scale: "device" });
  await page.locator('[data-pack="ready"]').waitFor();
  await page.evaluate((samples) => {
    const pcm = Float32Array.from(samples);
    window.fake = "speech";
    navigator.mediaDevices.getUserMedia = async (constraints) => {
      if (constraints.video !== false) throw Error("Unexpected video");
      if (window.fake === "deny")
        throw new DOMException("Test denial", "NotAllowedError");
      const ctx = new AudioContext({ sampleRate: 16000 });
      await ctx.resume();
      const node = ctx.createBufferSource();
      const buffer = ctx.createBuffer(1, pcm.length, 16000);
      if (window.fake === "speech") buffer.copyToChannel(pcm, 0);
      node.buffer = buffer;
      const dest = ctx.createMediaStreamDestination();
      node.connect(dest);
      node.start(ctx.currentTime + 0.1);
      window.track = dest.stream.getAudioTracks()[0];
      return dest.stream;
    };
  }, Array.from(pcm));
  // Exercise both native focus states without taking focus from another app.
  const focus = (state) =>
    app.evaluate(({ BrowserWindow }, value) => {
      BrowserWindow.getAllWindows()[0].isFocused = () => value;
    }, state);
  await focus(false);
  await mic.click();
  await page.getByText("Voice is unavailable. Try typing.").waitFor();
  assert.equal(await page.evaluate(() => !!window.track), false);
  await focus(true);
  await page.keyboard.press("Escape");
  await mic.click();
  await stop.waitFor();
  await page.waitForTimeout(pcm.length / 16 + 250);
  assert.equal(await page.evaluate(() => window.innerHeight), 48);
  await page.mouse.move(1, 1);
  await shot("mic-live");
  await stop.click();
  await mic.waitFor();
  assert.equal(await theme(), "light");
  await page.keyboard.press("ArrowUp");
  assert.match(
    await page.locator("#command").inputValue(),
    /^switch to light mode\.?$/i,
  );
  await shot("mic-result");
  await page.keyboard.press("Escape");
  await button("Guide options").click();
  await button("Dark theme").click();
  await button("Guide options").click();
  assert.equal(await theme(), "dark");
  for (const key of ["Control", "Shift", "Space"])
    await page.keyboard.down(key);
  await stop.waitFor();
  await page.waitForTimeout(pcm.length / 16 + 250);
  for (const key of ["Space", "Control", "Shift"]) await page.keyboard.up(key);
  await mic.waitFor();
  assert.equal(await theme(), "light");
  await mic.click();
  await stop.waitFor();
  await page.keyboard.press("Escape");
  await mic.waitFor();
  assert.equal(await page.evaluate(() => window.track.readyState), "ended");
  await page.evaluate(() => (window.fake = "silence"));
  await mic.click();
  await stop.waitFor();
  await page.waitForTimeout(550);
  await stop.click();
  await page.getByText("No speech heard. Try again.").waitFor();
  await page.evaluate(() => (window.fake = "deny"));
  await mic.click();
  await page.getByText(/Allow microphone/).waitFor();
  console.log(
    "Passed synthetic tap, hold, Parakeet command, recall, focus gate, cancellation, silence and denial.",
  );
} finally {
  await app?.close();
  await rm(profile, { recursive: true, force: true });
}
