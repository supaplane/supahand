import { isRect, type Frame, type Rect } from "./geometry";
import type { Grant, Request, Run } from "./helper";

export type Access = "granted" | "denied" | "unknown";
export type Permissions = Record<Grant, Access>;
export type DesktopWindow = {
  id: number;
  pid: number;
  app: string;
  bounds: Rect;
  layer: number;
};
export type Control = {
  role: string;
  label: string;
  enabled: boolean;
  bounds: Rect;
};
export type Controls = {
  epoch: number;
  windowId: number;
  pid: number;
  bounds: Rect;
  controls: Control[];
  truncated: boolean;
};
export type Capture = { frame: Frame; png: Uint8Array };
export type Result<T> =
  { ok: true; value: T } | { ok: false; error: string; help?: PermissionHelp };

export type PermissionHelp = {
  grant: Grant;
  message: string;
  settingsURL: string;
};

const settings = "x-apple.systempreferences:com.apple.preference.security";
const help: Record<Grant, PermissionHelp> = {
  accessibility: {
    grant: "accessibility",
    message:
      "Supahand can't read controls. Allow Supahand under Privacy & Security → Accessibility, then ask again.",
    settingsURL: `${settings}?Privacy_Accessibility`,
  },
  "screen-recording": {
    grant: "screen-recording",
    message:
      "Supahand can't see the selected window. Allow Supahand under Privacy & Security → Screen & System Audio Recording, then ask again.",
    settingsURL: `${settings}?Privacy_ScreenCapture`,
  },
};

type Session = { readonly epoch: number; cancel(): number };
type Fields = Record<string, unknown>;

const isFields = (value: unknown): value is Fields =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const isCount = (value: unknown): value is number =>
  Number.isSafeInteger(value) && (value as number) >= 0;
const isWindow = (value: unknown): value is DesktopWindow =>
  isFields(value) &&
  isCount(value.id) &&
  isCount(value.pid) &&
  typeof value.app === "string" &&
  isRect(value.bounds) &&
  Number.isSafeInteger(value.layer);
const isControl = (value: unknown): value is Control =>
  isFields(value) &&
  typeof value.role === "string" &&
  typeof value.label === "string" &&
  typeof value.enabled === "boolean" &&
  isRect(value.bounds);

/**
 * Observe one chosen window through the helper. Construction does no work, so
 * launching Supahand never probes or prompts. Nothing here can send input.
 */
export class MacObserver {
  #access: Permissions = {
    accessibility: "unknown",
    "screen-recording": "unknown",
  };
  #running = new Set<AbortController>();
  #revision = 0;
  #kills = 0;
  #retryAt = 0;

  constructor(
    private readonly options: {
      run: Run;
      session: Session;
      /** Current overlay and command bar windows, read before every request. */
      ownWindowIds: () => number[];
      /** Remove visible ink synchronously. */
      clearInk: () => void;
      onPermissionLost?: (help: PermissionHelp) => void;
      now?: () => number;
    },
  ) {}

  get access(): Permissions {
    return { ...this.#access };
  }

  /** Advance the epoch, remove ink and kill helpers before returning. */
  cancel(): void {
    this.options.session.cancel();
    this.options.clearInk();
    for (const controller of this.#running) controller.abort();
    this.#running.clear();
  }

  /** Read both grants without prompting. */
  probe(): Promise<Result<Permissions>> {
    return this.#permissions({ op: "permissions" });
  }

  /** Show one system prompt. Call only after someone chooses this grant. */
  requestAccess(grant: Grant): Promise<Result<Permissions>> {
    return this.#permissions({ op: "request", grant });
  }

  /** Probe while ink is visible so revocation clears it. Returns a stop function. */
  watch(interval = 2_000): () => void {
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    const next = () => {
      timer = setTimeout(async () => {
        await this.probe();
        if (!stopped) next();
      }, interval);
    };
    next();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }

  /** Front to back, without Supahand's own windows. Needs no grant. */
  async windows(): Promise<Result<DesktopWindow[]>> {
    const exclude = this.options.ownWindowIds();
    return this.#ask({ op: "windows", exclude }, (value) =>
      Array.isArray(value) && value.every(isWindow)
        ? value.filter(({ id }) => !exclude.includes(id))
        : null,
    );
  }

  async controls(windowId: number): Promise<Result<Controls>> {
    const exclude = this.options.ownWindowIds();
    if (exclude.includes(windowId)) return { ok: false, error: "own-window" };
    const { epoch } = this.options.session;
    return this.#ask(
      { op: "controls", windowId, exclude },
      (value) =>
        isFields(value) &&
        value.windowId === windowId &&
        isCount(value.pid) &&
        isRect(value.bounds) &&
        typeof value.truncated === "boolean" &&
        Array.isArray(value.controls) &&
        value.controls.every(isControl)
          ? {
              epoch,
              windowId,
              pid: value.pid,
              bounds: value.bounds,
              controls: value.controls,
              truncated: value.truncated,
            }
          : null,
      "accessibility",
    );
  }

  /** Capture a window or a desktop region inside it. The image stays in memory. */
  async capture(windowId: number, crop?: Rect): Promise<Result<Capture>> {
    const exclude = this.options.ownWindowIds();
    if (exclude.includes(windowId)) return { ok: false, error: "own-window" };
    if (crop && !isRect(crop)) return { ok: false, error: "invalid-crop" };
    const { epoch } = this.options.session;
    const revision = ++this.#revision;
    return this.#ask(
      { op: "capture", windowId, exclude, ...(crop && { crop }) },
      (value) => {
        if (
          !isFields(value) ||
          value.windowId !== windowId ||
          !isCount(value.displayId) ||
          !isRect(value.crop) ||
          typeof value.scale !== "number" ||
          !(value.scale > 0) ||
          value.rotation !== 0 ||
          !isCount(value.pixelWidth) ||
          !isCount(value.pixelHeight) ||
          Math.abs(value.pixelWidth - value.crop.width * value.scale) > 1 ||
          Math.abs(value.pixelHeight - value.crop.height * value.scale) > 1 ||
          typeof value.timestamp !== "number" ||
          typeof value.png !== "string"
        )
          return null;
        return {
          frame: {
            epoch,
            revision,
            displayId: value.displayId,
            windowId,
            crop: value.crop,
            scale: value.scale,
            rotation: 0,
            pixelWidth: value.pixelWidth,
            pixelHeight: value.pixelHeight,
            timestamp: value.timestamp,
          },
          png: Uint8Array.from(Buffer.from(value.png, "base64")),
        };
      },
      "screen-recording",
    );
  }

  #permissions(request: Request): Promise<Result<Permissions>> {
    return this.#ask(request, (value) => {
      if (
        !isFields(value) ||
        typeof value.accessibility !== "boolean" ||
        typeof value.screenRecording !== "boolean"
      )
        return null;
      this.#note("accessibility", value.accessibility);
      this.#note("screen-recording", value.screenRecording);
      return this.access;
    });
  }

  #note(grant: Grant, granted: boolean): void {
    const lost = !granted && this.#access[grant] === "granted";
    this.#access[grant] = granted ? "granted" : "denied";
    if (!lost) return;
    this.cancel();
    this.options.onPermissionLost?.(help[grant]);
  }

  async #ask<T>(
    request: Request,
    read: (value: unknown) => T | null,
    grant?: Grant,
  ): Promise<Result<T>> {
    const { session, run, now = Date.now } = this.options;
    if (now() < this.#retryAt) return { ok: false, error: "helper-restarting" };
    const { epoch } = session;
    const controller = new AbortController();
    this.#running.add(controller);
    const reply = await run(request, controller.signal);
    this.#running.delete(controller);
    // Stop, mode change or revocation happened first. Discard even a good reply.
    if (session.epoch !== epoch) return { ok: false, error: "superseded" };

    if (reply.ok) {
      this.#kills = 0;
      const value = read(reply.result);
      if (value === null) return { ok: false, error: "invalid-reply" };
      if (grant) this.#note(grant, true);
      return { ok: true, value };
    }
    if (reply.error === "helper-timeout") {
      // Keep nothing the killed helper reported. Back off 1, 2, 4 up to 30 s.
      this.#retryAt = now() + Math.min(30_000, 1_000 * 2 ** this.#kills++);
      this.#access = {
        accessibility: "unknown",
        "screen-recording": "unknown",
      };
      this.cancel();
    }
    if (grant && reply.error === `${grant}-denied`) {
      this.#note(grant, false);
      return { ok: false, error: reply.error, help: help[grant] };
    }
    return { ok: false, error: reply.error };
  }
}
