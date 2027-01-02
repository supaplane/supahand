import { afterEach, expect, test } from "bun:test";
import { join } from "node:path";
import { PlatformSupervisor } from "./index";
import { MAX_BYTES, ReplyReader, encode } from "./protocol";

const fixture = join(import.meta.dir, "../../workers/platform/fixture.cjs");
let session: PlatformSupervisor;
function start(scenario = "normal") {
  session = new PlatformSupervisor(process.execPath, [fixture, scenario]);
  return session;
}
afterEach(() => session?.close());

async function recovered(s: PlatformSupervisor) {
  const until = performance.now() + 2000;
  while (s.restarting && performance.now() < until) await Bun.sleep(5);
  expect(s.restarting).toBe(false);
  expect(await s.probe("accessibility")).toBe("granted");
}

test("launch and mode selection are lazy even without a helper installed", async () => {
  const s = (session = new PlatformSupervisor(join(import.meta.dir, "absent")));
  s.setMode("act");
  s.setMode("guide");
  await Bun.sleep(30);
  expect(s.epoch).toBe(2);
  expect(s.restarting).toBe(false);
  expect(await s.probe("network")).toBe("denied");
  await expect(s.focus()).rejects.toThrow("Consent required");
});

test("independent probes neither grant observation nor expose input", async () => {
  const s = start();
  expect(
    await Promise.all([
      s.probe("accessibility"),
      s.probe("capture"),
      s.probe("microphone"),
      s.probe("network"),
      s.probe("input"),
    ]),
  ).toEqual(["granted", "denied", "unknown", "denied", "denied"]);
  expect(s.grant("network", 0)).toBe(true);
  expect(await s.probe("network")).toBe("granted");
  await expect(s.focus()).rejects.toThrow("Consent required");
  for (const action of ["click", "focus", "requestPermission"]) {
    await expect(s.probe(action as never)).rejects.toThrow(
      "Unknown permission",
    );
  }
  expect(s.grant("input" as never, 0)).toBe(false);
  expect(s.deliver({ version: 1, type: "click", epoch: 0, revision: 1 })).toBe(
    false,
  );
  expect(s.grant("accessibility", 0)).toBe(true);
  expect(await s.focus()).toBe("available");
});

test("mode and Escape interrupt a blocked AX query without waiting for cleanup", async () => {
  const s = start("block");
  await s.probe("accessibility");
  s.grant("accessibility", 0);
  const blocked = s.focus();
  expect(await s.probe("input")).toBe("granted");
  const draw = {
    version: 1,
    type: "draw",
    epoch: 0,
    revision: 1,
    marks: [{ kind: "ring", id: "a", x: 1, y: 1, width: 10, height: 10 }],
  };
  expect(s.deliver(draw)).toBe(true);
  s.setMode("act");
  expect(s.mode).toBe("act");
  expect(s.epoch).toBe(1);
  expect(s.revision).toBe(0);
  expect(s.deliver({ ...draw, revision: 2 })).toBe(false);
  expect(s.cancel()).toBe(2); // Escape on the same turn
  await expect(blocked).rejects.toThrow("Cancelled");
  expect(s.grant("accessibility", 0)).toBe(false);
  await expect(s.focus()).rejects.toThrow("Consent required");
  expect(await s.probe("input")).toBe("denied");
  expect(s.grant("accessibility", 2)).toBe(true);
  expect(await s.focus()).toBe("available");
});

test("Escape alone cancels a silent call and disarms its timer", async () => {
  const s = start("silent");
  const pending = s.probe("accessibility");
  s.cancel();
  expect(s.epoch).toBe(1);
  await expect(pending).rejects.toThrow("Cancelled");
  await recovered(s);
  await Bun.sleep(420);
  expect(s.epoch).toBe(1);
});

test("a replacement ignores old epochs, wrong revisions and other operations", async () => {
  const s = start("stale");
  await s.probe("capture");
  s.cancel();
  await recovered(s);
});

test("deadline cancels the epoch, discards grants and restarts without replay", async () => {
  const s = start("block");
  await s.probe("accessibility");
  s.grant("accessibility", 0);
  s.grant("network", 0);
  const blocked = s.focus();
  await expect(s.focus()).rejects.toThrow("Busy");
  expect(await s.probe("input")).toBe("granted");
  await expect(blocked).rejects.toThrow("Timeout");
  expect(s.epoch).toBe(1);
  expect(s.restarting).toBe(true);
  await expect(s.probe("capture")).rejects.toThrow("Busy");
  expect(s.grant("accessibility", 1)).toBe(false);
  await recovered(s);
  expect(await s.probe("network")).toBe("denied");
  await expect(s.focus()).rejects.toThrow("Consent required");
  expect(s.grant("accessibility", 1)).toBe(true);
  expect(await s.focus()).toBe("available");
});

test("revocation invalidates pending authority", async () => {
  const s = start("revoke");
  s.grant("accessibility", 0);
  expect(await s.probe("accessibility")).toBe("denied");
  expect(s.epoch).toBe(1);
  await expect(s.focus()).rejects.toThrow("Consent required");
});

for (const scenario of ["crash", "malformed", "oversize", "extra"]) {
  test(`${scenario} fails closed and a fresh request succeeds`, async () => {
    const s = start(scenario);
    await expect(s.probe("capture")).rejects.toThrow(
      scenario === "crash" ? "Worker failed" : "Invalid frame",
    );
    expect(s.epoch).toBe(1);
    await recovered(s);
  });
}

test("close during backoff stops retries and rejects further calls", async () => {
  const s = start("crash");
  await expect(s.probe("microphone")).rejects.toThrow("Worker failed");
  s.close();
  expect(s.restarting).toBe(false);
  await expect(s.probe("capture")).rejects.toThrow("Closed");
});

test("byte framing handles split, exact-limit and coalesced lines", () => {
  const reader = new ReplyReader();
  const frame = JSON.stringify({
    version: 1,
    epoch: 1,
    revision: 1,
    operation: "input",
    status: "denied",
  });
  let count = 0;
  const received = () => {
    count++;
  };
  reader.push(Buffer.from(frame.padEnd(MAX_BYTES)), received);
  expect(count).toBe(0);
  reader.push(Buffer.from("\n" + frame + "\n" + frame.slice(0, 2)), received);
  reader.push(Buffer.from(frame.slice(2) + "\n"), received);
  expect(count).toBe(3);
  reader.push(Buffer.alloc(MAX_BYTES, 32), received);
  expect(() => reader.push(Buffer.from(" "), received)).toThrow();
  expect(() =>
    encode({
      version: 1,
      epoch: 0,
      revision: 1,
      operation: "x".repeat(MAX_BYTES) as never,
    }),
  ).toThrow();
});

test("rejects invalid UTF-8, unsafe counters, unknown statuses and action channels", () => {
  const frame = {
    version: 1,
    epoch: 0,
    revision: 1,
    operation: "capture",
    status: "granted",
  };
  for (const bad of [
    { version: 2 },
    { epoch: -1 },
    { revision: 0 },
    { revision: 2 ** 53 },
    { status: "available" },
    { operation: "click" },
  ]) {
    const bytes = Buffer.from(JSON.stringify({ ...frame, ...bad }) + "\n");
    expect(() => new ReplyReader().push(bytes, () => {})).toThrow();
  }
  expect(() =>
    new ReplyReader().push(Buffer.from([255, 10]), () => {}),
  ).toThrow();
});

test("repeated launch failures exhaust the bounded restart schedule", async () => {
  const s = (session = new PlatformSupervisor(join(import.meta.dir, "absent")));
  await expect(s.probe("input")).rejects.toThrow("Worker failed");
  const until = performance.now() + 3000;
  while (s.epoch < 6 && performance.now() < until) await Bun.sleep(10);
  expect(s.epoch).toBe(6);
  expect(s.restarting).toBe(false);
});

test("a timed out probe rejects all outstanding calls in one epoch", async () => {
  const s = start("silent");
  const results = await Promise.allSettled([
    s.probe("capture"),
    s.probe("microphone"),
  ]);
  for (const result of results) {
    expect(result.status).toBe("rejected");
    if (result.status === "rejected")
      expect(result.reason.message).toBe("Timeout");
  }
  expect(s.epoch).toBe(1);
  await recovered(s);
});
