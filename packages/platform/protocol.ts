export const MAX_BYTES = 1024; // JSON payload, excluding LF
export const nativePermissions = [
  "accessibility",
  "capture",
  "microphone",
  "input",
] as const;
export type NativePermission = (typeof nativePermissions)[number];
export type Operation = NativePermission | "focus";
export type PermissionStatus = "granted" | "denied" | "unknown";
export type FocusStatus = "available" | "unavailable";

type Request = {
  version: 1;
  epoch: number;
  revision: number;
  operation: Operation;
};
type Reply = Request & { status: PermissionStatus | FocusStatus };

export function encode(request: Request) {
  const line = Buffer.from(JSON.stringify(request) + "\n");
  if (line.length > MAX_BYTES + 1) throw new Error("Frame too large");
  return line;
}

function parse(bytes: Uint8Array): Reply {
  const v = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  if (
    v?.version !== 1 ||
    Object.keys(v).length !== 5 ||
    !Number.isSafeInteger(v.epoch) ||
    v.epoch < 0 ||
    !Number.isSafeInteger(v.revision) ||
    v.revision < 1 ||
    !(v.operation === "focus"
      ? ["available", "unavailable"].includes(v.status)
      : nativePermissions.includes(v.operation) &&
        ["granted", "denied", "unknown"].includes(v.status))
  )
    throw new Error("Invalid platform reply");
  return v;
}

// Bound retained bytes even if the worker never terminates its first line.
export class ReplyReader {
  #line = Buffer.alloc(MAX_BYTES);
  #used = 0;

  push(chunk: Buffer, accept: (reply: Reply) => void) {
    let start = 0;
    while (start < chunk.length) {
      const lf = chunk.indexOf(10, start);
      const end = lf < 0 ? chunk.length : lf;
      if (this.#used + end - start > MAX_BYTES)
        throw new Error("Frame too large");
      this.#used += chunk.copy(this.#line, this.#used, start, end);
      if (lf < 0) return;
      const reply = parse(this.#line.subarray(0, this.#used));
      this.#used = 0;
      accept(reply);
      start = end + 1;
    }
  }
}
