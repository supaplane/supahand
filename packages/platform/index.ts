import { spawn, type ChildProcessByStdio } from "node:child_process";
import type { Readable, Writable } from "node:stream";
import { GuideSession } from "../session";
import {
  encode,
  nativePermissions,
  ReplyReader,
  type Operation,
  type NativePermission,
  type PermissionStatus,
  type FocusStatus,
} from "./protocol";

type Worker = ChildProcessByStdio<Writable, Readable, null>;
type Pending = {
  epoch: number;
  revision: number;
  deadline: number;
  timer: ReturnType<typeof setTimeout>;
  resolve: (status: PermissionStatus | FocusStatus) => void;
  reject: (error: Error) => void;
};

type Permission = NativePermission | "network";
type Mode = "guide" | "act";
const restartDelays = [25, 50, 100, 200, 400];

// The trusted parent supplies a packaged executable. Never expose this
// constructor or the consent methods through a renderer bridge.
export class PlatformSupervisor extends GuideSession {
  #worker?: Worker;
  #pending = new Map<Operation, Pending>();
  #serial = 0;
  #retry?: ReturnType<typeof setTimeout>;
  #retries = 0;
  #closed = false;
  #mode: Mode = "guide";
  #grants = new Set<"accessibility" | "network">();

  constructor(
    private readonly executable: string,
    private readonly args: readonly string[] = [],
  ) {
    super();
  }

  get mode() {
    return this.#mode;
  }
  get restarting() {
    return this.#retry !== undefined;
  }

  setMode(mode: Mode) {
    if (mode === this.#mode) return;
    this.#mode = mode;
    this.cancel();
  }

  // Escape, stop and revocation all use the same synchronous boundary.
  override cancel() {
    clearTimeout(this.#retry);
    this.#retry = undefined;
    return this.#invalidate("Cancelled");
  }

  close() {
    if (this.#closed) return;
    this.#closed = true;
    this.cancel();
  }

  grant(permission: "accessibility" | "network", epoch: number) {
    if (
      this.#closed ||
      this.restarting ||
      epoch !== this.epoch ||
      (permission !== "accessibility" && permission !== "network")
    )
      return false;
    this.#grants.add(permission);
    return true;
  }

  async probe(permission: Permission): Promise<PermissionStatus> {
    if (this.#closed) throw new Error("Closed");
    // Network sharing is broker consent. No DNS, connection or upload.
    if (permission === "network")
      return this.#grants.has("network") ? "granted" : "denied";
    if (!nativePermissions.includes(permission))
      throw new Error("Unknown permission");
    return this.#call(permission) as Promise<PermissionStatus>;
  }

  async focus(): Promise<FocusStatus> {
    if (!this.#grants.has("accessibility")) throw new Error("Consent required");
    return this.#call("focus") as Promise<FocusStatus>;
  }

  #call(operation: Operation) {
    if (this.restarting || this.#pending.has(operation))
      throw new Error("Busy");
    const ms = operation === "focus" ? 150 : 400;
    const deadline = performance.now() + ms;
    const worker = this.#worker ?? this.#start();
    if (!worker) throw new Error("Worker failed");
    const epoch = this.epoch;
    const revision = ++this.#serial;
    const line = encode({ version: 1, epoch, revision, operation });
    return new Promise<PermissionStatus | FocusStatus>((resolve, reject) => {
      const timer = setTimeout(
        () => this.#fail(worker, "Timeout"),
        Math.max(0, deadline - performance.now()),
      );
      this.#pending.set(operation, {
        epoch,
        revision,
        deadline,
        timer,
        resolve,
        reject,
      });
      // At most one small write per operation can be outstanding.
      try {
        worker.stdin.write(line);
      } catch {
        this.#fail(worker, "Worker failed");
      }
    });
  }

  #start(): Worker | undefined {
    let worker: Worker;
    try {
      worker = spawn(this.executable, this.args, {
        stdio: ["pipe", "pipe", "ignore"],
        windowsHide: true,
        env:
          process.platform === "win32"
            ? { SystemRoot: process.env.SystemRoot }
            : {},
      });
    } catch {
      this.#fail(undefined, "Worker failed");
      return;
    }
    this.#worker = worker;
    const failed = () => this.#fail(worker, "Worker failed");
    worker.once("error", failed);
    worker.once("exit", failed);
    worker.stdin.on("error", failed);
    worker.stdout.on("error", failed);
    worker.stdout.once("end", failed);
    const reader = new ReplyReader();
    worker.stdout.on("data", (chunk: Buffer) => {
      if (worker !== this.#worker) return;
      try {
        reader.push(chunk, (reply) => {
          if (worker !== this.#worker || reply.epoch !== this.epoch) return;
          const call = this.#pending.get(reply.operation);
          if (
            !call ||
            reply.epoch !== call.epoch ||
            reply.revision !== call.revision
          )
            return;
          if (performance.now() >= call.deadline)
            return this.#fail(worker, "Timeout");
          this.#pending.delete(reply.operation);
          clearTimeout(call.timer);
          this.#retries = 0;
          if (
            reply.operation === "accessibility" &&
            reply.status !== "granted" &&
            this.#grants.has("accessibility")
          )
            this.cancel();
          call.resolve(reply.status);
        });
      } catch {
        this.#fail(worker, "Invalid frame");
      }
    });
    return worker;
  }

  #invalidate(reason: string) {
    const epoch = super.cancel();
    this.#grants.clear();
    const worker = this.#worker;
    this.#worker = undefined;
    for (const call of this.#pending.values()) {
      clearTimeout(call.timer);
      call.reject(new Error(reason));
    }
    this.#pending.clear();
    if (worker) {
      worker.stdin.destroy();
      worker.stdout.destroy();
      if (worker.pid !== undefined) worker.kill("SIGKILL");
    }
    return epoch;
  }

  #fail(worker: Worker | undefined, reason: string) {
    if (worker !== this.#worker) return;
    this.#invalidate(reason);
    // A replacement gets no grants or replay. Bound retries on a missing binary.
    const delay = restartDelays[this.#retries];
    if (delay === undefined) return;
    this.#retries++;
    this.#retry = setTimeout(() => {
      this.#retry = undefined;
      this.#start();
    }, delay);
  }
}
