import { spawn } from "node:child_process";

export type Grant = "accessibility" | "screen-recording";
export type Request =
  | { op: "permissions" | "displays" }
  | { op: "request"; grant: Grant }
  | { op: "windows"; exclude: number[] }
  | { op: "controls"; windowId: number; exclude: number[] }
  | {
      op: "capture";
      windowId: number;
      exclude: number[];
      crop?: { x: number; y: number; width: number; height: number };
    };
export type Reply =
  { ok: true; result: unknown } | { ok: false; error: string };
export type Run = (request: Request, signal: AbortSignal) => Promise<Reply>;

/** The helper bounds its own work at 400 to 500 ms. This catches a wedged helper. */
export const HARD_KILL_MS = 1_000;
const MAX_REPLY = 48 * 1024 * 1024;

const parse = (text: string): Reply => {
  try {
    const value = JSON.parse(text);
    if (value?.ok === true && "result" in value)
      return { ok: true, result: value.result };
    if (value?.ok === false && typeof value.error === "string")
      return { ok: false, error: value.error.slice(0, 64) };
  } catch {
    // Report a partial or foreign reply below.
  }
  return { ok: false, error: "invalid-reply" };
};

/**
 * Start one helper per request. A fresh process reads the current grants, holds
 * no authority afterwards and can be killed without losing other work.
 */
export const spawnHelper =
  (path: string, deadline = HARD_KILL_MS): Run =>
  (request, signal) =>
    new Promise((resolve) => {
      if (signal.aborted) return resolve({ ok: false, error: "cancelled" });
      const child = spawn(path, [], {
        env: {},
        stdio: ["pipe", "pipe", "ignore"],
      });
      const chunks: Buffer[] = [];
      let size = 0;
      const finish = (reply: Reply) => {
        clearTimeout(timer);
        signal.removeEventListener("abort", cancel);
        child.kill("SIGKILL");
        resolve(reply);
      };
      const cancel = () => finish({ ok: false, error: "cancelled" });
      const timer = setTimeout(
        () => finish({ ok: false, error: "helper-timeout" }),
        deadline,
      );
      signal.addEventListener("abort", cancel, { once: true });
      child.once("error", () =>
        finish({ ok: false, error: "helper-unavailable" }),
      );
      child.stdout.on("data", (chunk: Buffer) => {
        size += chunk.length;
        if (size > MAX_REPLY) finish({ ok: false, error: "invalid-reply" });
        else chunks.push(chunk);
      });
      child.once("close", () =>
        finish(parse(Buffer.concat(chunks).toString("utf8"))),
      );
      child.stdin.on("error", () => {}); // The close handler reports an early exit.
      child.stdin.end(JSON.stringify(request));
    });
