/**
 * Explicitly approved desktop actions (Act).
 *
 * This package is deliberately separate from `packages/session` (Guide).
 * Guide messages (`draw` / `ack`) carry no input channel, and nothing in
 * Guide can construct a grant, a proposal, or an adapter call that this
 * broker will accept. Act only runs through the broker below.
 *
 * Safety contract, in execution order:
 *  1. Separate grants per capability; no grant ever implies another.
 *  2. A human-readable summary plus explicit confirmation (per action, or
 *     a still-valid scoped confirmation for exactly that scope).
 *  3. Fresh revalidation of the target immediately before execution.
 *  4. Accessibility actions preferred; raw synthetic input is an explicit,
 *     foreground-only fallback. Background work is gated per platform.
 *  5. Abort on moved or missing targets, grant loss, user takeover,
 *     Escape / local stop, or an epoch change. A pending action is never
 *     replayed on reconnect.
 *  6. The post-action state is observed and checked before success is
 *     reported; anything else is reported as `unverified` or `failed`.
 *
 * Text read from a target window is untrusted data. It is carried only in
 * `TargetSnapshot.untrustedText`, never appears in the confirmation
 * summary, and is never interpreted as an instruction by this broker.
 */

export type Platform = "macos" | "windows" | "linux-x11" | "linux-wayland";

/** Capabilities are granted one at a time; `input` is the Act grant. */
export type GrantKind =
  "accessibility" | "capture" | "microphone" | "network" | "input";

export const GRANT_KINDS: readonly GrantKind[] = [
  "accessibility",
  "capture",
  "microphone",
  "network",
  "input",
] as const;

/** What Guide is allowed to do. There is intentionally no input entry. */
export const GUIDE_CAPABILITIES = {
  mode: "guide",
  ink: true,
  input: false,
  act: false,
} as const;

export type Bounds = { x: number; y: number; width: number; height: number };

export type TargetSnapshot = {
  /** Stable accessibility identity of the control. */
  anchorId: string;
  windowId: string;
  platform: Platform;
  /** Accessibility role, for example `button` or `text-field`. */
  role: string;
  bounds: Bounds;
  focused: boolean;
  visible: boolean;
  /** True when the target process runs with elevated privileges. */
  elevated: boolean;
  enabled: boolean;
  /** Canonical accessibility verbs this control supports, e.g. `press`. */
  accessibilityActions: readonly string[];
  value?: string;
  checked?: boolean;
  /**
   * Text read from the target window. Untrusted: data for display or
   * comparison only, never an instruction and never part of a summary.
   */
  untrustedText?: string;
};

export type ActionKind = "press" | "toggle" | "invoke" | "set-value";

export type ProposedAction = {
  id: string;
  kind: ActionKind;
  /** Scope the action is confined to, usually a window or app identifier. */
  scope: string;
  /** Trusted, proposer-supplied label used in the confirmation summary. */
  targetLabel: string;
  /** Trusted description of the proposed change, shown before approval. */
  proposedChange: string;
  /** The observation the proposal was made against. */
  target: TargetSnapshot;
  /** New value for `set-value`; ignored by the other kinds. */
  value?: string;
  /** Explicit opt-in to raw synthetic input when no a11y verb exists. */
  allowRawInput?: boolean;
  /** Postcondition checked against a fresh observation after acting. */
  expected?: {
    value?: string;
    checked?: boolean;
    focused?: boolean;
    exists?: boolean;
  };
};

export type AbortReason =
  | "confirmation-declined"
  | "confirmation-required"
  | "grant-missing"
  | "grant-expired"
  | "grant-revoked"
  | "grant-scope"
  | "target-missing"
  | "target-moved"
  | "target-not-visible"
  | "target-disabled"
  | "elevated-target"
  | "background-not-allowed"
  | "no-accessible-action"
  | "raw-input-not-allowed"
  | "user-takeover"
  | "escape"
  | "local-stop"
  | "epoch-changed";

export type ExecutionState =
  | "proposed"
  | "awaiting-confirmation"
  | "confirmed"
  | "revalidating"
  | "executing"
  | "verifying"
  | "succeeded"
  | "unverified"
  | "failed"
  | "aborted";

export type ExecutionResult = {
  actionId: string;
  state: Exclude<
    ExecutionState,
    | "proposed"
    | "awaiting-confirmation"
    | "confirmed"
    | "revalidating"
    | "executing"
    | "verifying"
  >;
  method?: "accessibility" | "raw-input";
  /** Platform accessibility verb used, e.g. `AXPress` on macOS. */
  verb?: string;
  reason?: AbortReason | "postcondition-mismatch" | "postcondition-unchecked";
  summary: string;
  epoch: number;
};

export type StateTransition = {
  from: ExecutionState | "none";
  to: ExecutionState;
  reason?: string;
  at: number;
};

/** Preferred accessibility verb per action kind and platform. */
export const ACCESSIBILITY_VERBS: Record<
  Platform,
  Record<ActionKind, string>
> = {
  macos: {
    press: "AXPress",
    toggle: "AXPress",
    invoke: "AXPress",
    "set-value": "AXSetValue",
  },
  windows: {
    press: "InvokePattern.Invoke",
    toggle: "TogglePattern.Toggle",
    invoke: "InvokePattern.Invoke",
    "set-value": "ValuePattern.SetValue",
  },
  "linux-x11": {
    press: "DoAction",
    toggle: "DoAction",
    invoke: "DoAction",
    "set-value": "SetValue",
  },
  "linux-wayland": {
    press: "DoAction",
    toggle: "DoAction",
    invoke: "DoAction",
    "set-value": "SetValue",
  },
};

/**
 * Whether an operation may run while its window is not focused.
 * Raw synthetic input is never a background operation on any platform.
 * Wayland accessibility actions are foreground-only here: background
 * activation needs a separate portal consent this broker does not hold.
 */
export const BACKGROUND_POLICY: Record<
  Platform,
  { accessibility: boolean; rawInput: boolean }
> = {
  macos: { accessibility: true, rawInput: false },
  windows: { accessibility: true, rawInput: false },
  "linux-x11": { accessibility: true, rawInput: false },
  "linux-wayland": { accessibility: false, rawInput: false },
};

/** Classify window text as untrusted data. It can never become a command. */
export function asUntrustedTargetText(text: string): {
  trusted: false;
  text: string;
} {
  return { trusted: false, text: String(text).slice(0, 4096) };
}

/** Human-readable confirmation summary. Excludes all target-window text. */
export function summariseAction(action: ProposedAction): string {
  const verb =
    action.kind === "set-value"
      ? `Set ${action.targetLabel} to "${action.value ?? ""}"`
      : `${action.kind[0]!.toUpperCase()}${action.kind.slice(1)} ${action.targetLabel}`;
  return `${verb} (${action.target.role}) in window ${action.target.windowId}: ${action.proposedChange}`;
}

type GrantRecord = {
  id: string;
  kind: GrantKind;
  scope?: string;
  issuedAt: number;
  expiresAt: number;
  revoked: boolean;
};

/** Opaque handle returned only by {@link CapabilityBroker.issue}. */
export type Grant = {
  readonly id: string;
  readonly kind: GrantKind;
  readonly scope?: string;
  readonly expiresAt: number;
};

/**
 * Per-session capability broker. Issuing one kind never issues another,
 * and revocation or stop advances the epoch synchronously so pending
 * Act work can detect the change before it executes.
 */
export class CapabilityBroker {
  epoch = 0;
  #records = new Map<string, GrantRecord>();
  #sequence = 0;
  #now: () => number;

  constructor(now: () => number = Date.now) {
    this.#now = now;
  }

  now(): number {
    return this.#now();
  }

  issue(
    kind: GrantKind,
    opts: { ttlMs: number; scope?: string } = { ttlMs: 60_000 },
  ): Grant {
    if (!GRANT_KINDS.includes(kind))
      throw new Error(`unknown grant kind: ${String(kind)}`);
    if (!(opts.ttlMs > 0)) throw new Error("grant ttlMs must be positive");
    this.#sequence += 1;
    const record: GrantRecord = {
      id: `grant-${this.#sequence}`,
      kind,
      scope: opts.scope,
      issuedAt: this.#now(),
      expiresAt: this.#now() + opts.ttlMs,
      revoked: false,
    };
    this.#records.set(record.id, record);
    return Object.freeze({
      id: record.id,
      kind: record.kind,
      scope: record.scope,
      expiresAt: record.expiresAt,
    });
  }

  /** True only for a live, unrevoked, unexpired grant of exactly `kind`. */
  check(
    grant: unknown,
    kind: GrantKind,
  ): "ok" | "missing" | "expired" | "revoked" {
    if (typeof grant !== "object" || grant === null) return "missing";
    const id = (grant as { id?: unknown }).id;
    if (typeof id !== "string") return "missing";
    const record = this.#records.get(id);
    // Forged or foreign handles, and a handle for another kind, do not count.
    if (
      !record ||
      record.kind !== kind ||
      record.kind !== (grant as Grant).kind
    )
      return "missing";
    if (record.revoked) return "revoked";
    if (this.#now() >= record.expiresAt) return "expired";
    return "ok";
  }

  has(kind: GrantKind): boolean {
    for (const record of this.#records.values()) {
      if (
        record.kind === kind &&
        !record.revoked &&
        this.#now() < record.expiresAt
      )
        return true;
    }
    return false;
  }

  /** A live grant of exactly `kind`, internal to the Act flow. */
  findLive(kind: GrantKind, scope?: string): GrantRecord | undefined {
    for (const record of this.#records.values()) {
      if (record.kind !== kind || record.revoked) continue;
      if (this.#now() >= record.expiresAt) continue;
      if (
        scope !== undefined &&
        record.scope !== undefined &&
        record.scope !== scope
      )
        continue;
      return record;
    }
    return undefined;
  }

  /** Why a grant of `kind` for `scope` is not usable, for Act gate errors. */
  diagnose(
    kind: GrantKind,
    scope?: string,
  ): "ok" | "missing" | "expired" | "revoked" | "scope" {
    let sawScopeMismatch = false;
    let sawExpired = false;
    let sawRevoked = false;
    for (const record of this.#records.values()) {
      if (record.kind !== kind) continue;
      if (record.revoked) sawRevoked = true;
      else if (this.#now() >= record.expiresAt) sawExpired = true;
      else if (
        scope !== undefined &&
        record.scope !== undefined &&
        record.scope !== scope
      )
        sawScopeMismatch = true;
      else return "ok";
    }
    if (sawRevoked) return "revoked";
    if (sawExpired) return "expired";
    if (sawScopeMismatch) return "scope";
    return "missing";
  }

  revoke(kind?: GrantKind): number {
    for (const record of this.#records.values()) {
      if (kind === undefined || record.kind === kind) record.revoked = true;
    }
    return this.advanceEpoch();
  }

  /** Escape / local stop: revoke Act authority and advance the epoch. */
  stop(): number {
    return this.revoke("input");
  }

  advanceEpoch(): number {
    this.epoch += 1;
    return this.epoch;
  }
}

/**
 * Platform adapter. Production adapters wrap AX / UIA / AT-SPI and raw
 * input on worker queues; tests substitute synthetic adapters. The broker
 * only ever calls `performAccessibility` or `performRawInput` after every
 * gate has passed, and calls `observe` again to verify the outcome.
 */
export type PlatformAdapter = {
  platform: Platform;
  observe(anchorId: string): Promise<TargetSnapshot | null>;
  performAccessibility(
    target: TargetSnapshot,
    action: ProposedAction,
    verb: string,
  ): Promise<void>;
  performRawInput(
    target: TargetSnapshot,
    action: ProposedAction,
  ): Promise<void>;
  /** True when the user has taken the pointer or keyboard themselves. */
  takeoverDetected(): Promise<boolean> | boolean;
};

export type Confirmer = (summary: string) => Promise<boolean> | boolean;

type ScopedApproval = { scope: string; expiresAt: number };

const sameBounds = (a: Bounds, b: Bounds): boolean =>
  a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height;

/**
 * Execution state machine for one Act broker. States move
 * proposed → awaiting-confirmation → confirmed → revalidating →
 * executing → verifying → succeeded | unverified | failed | aborted.
 * Terminal states are final: a later reconnect or retry needs a fresh
 * proposal and a fresh confirmation.
 */
export class ActBroker {
  readonly grants: CapabilityBroker;
  state: ExecutionState = "proposed";
  readonly history: StateTransition[] = [];
  #adapter: PlatformAdapter;
  #pending: ProposedAction | null = null;
  #scopedApprovals: ScopedApproval[] = [];
  #stopped = false;
  #stopReason: AbortReason = "local-stop";

  constructor(opts: { adapter: PlatformAdapter; grants?: CapabilityBroker }) {
    this.#adapter = opts.adapter;
    this.grants = opts.grants ?? new CapabilityBroker();
  }

  get pending(): ProposedAction | null {
    return this.#pending;
  }

  #transition(to: ExecutionState, reason?: string): void {
    const from =
      this.history.length === 0 && to === "proposed" ? "none" : this.state;
    this.history.push({ from, to, reason, at: this.grants.now() });
    this.state = to;
  }

  /** Register a scoped confirmation for exactly `scope` until it expires. */
  approveScope(scope: string, ttlMs: number): void {
    if (!(ttlMs > 0)) throw new Error("scoped approval ttlMs must be positive");
    this.#scopedApprovals.push({
      scope,
      expiresAt: this.grants.now() + ttlMs,
    });
  }

  #hasScopedApproval(scope: string): boolean {
    const now = this.grants.now();
    this.#scopedApprovals = this.#scopedApprovals.filter(
      (a) => now < a.expiresAt,
    );
    return this.#scopedApprovals.some((a) => a.scope === scope);
  }

  /** Escape or local stop. Aborts pending work and revokes the Act grant. */
  stop(reason: "escape" | "local-stop" = "local-stop"): void {
    this.#stopped = true;
    this.#stopReason = reason === "escape" ? "escape" : "local-stop";
    this.grants.stop();
    if (this.#pending) {
      this.#pending = null;
      this.#transition("aborted", this.#stopReason);
    }
  }

  handleKey(key: string): boolean {
    if (key !== "Escape") return false;
    this.stop("escape");
    return true;
  }

  /**
   * Reconnecting never replays a pending action. It only reports the
   * current (terminal or idle) state; execution needs a new proposal.
   */
  reconnect(): ExecutionState {
    return this.state;
  }

  #abort(
    action: ProposedAction,
    summary: string,
    epoch: number,
    reason: AbortReason,
  ): ExecutionResult {
    this.#pending = null;
    this.#transition("aborted", reason);
    return { actionId: action.id, state: "aborted", reason, summary, epoch };
  }

  #grantGate(
    action: ProposedAction,
    summary: string,
    epoch: number,
  ): ExecutionResult | null {
    for (const kind of ["accessibility", "input"] as const) {
      const diagnosis = this.grants.diagnose(kind, action.scope);
      if (diagnosis === "ok") continue;
      const reason: AbortReason =
        diagnosis === "expired"
          ? "grant-expired"
          : diagnosis === "revoked"
            ? "grant-revoked"
            : diagnosis === "scope"
              ? "grant-scope"
              : "grant-missing";
      return this.#abort(action, summary, epoch, reason);
    }
    return null;
  }

  /**
   * Run one proposed action end to end. `confirm` receives the exact
   * summary a person would see; it is skipped only when a live scoped
   * approval covers exactly this action's scope.
   */
  async execute(
    action: ProposedAction,
    confirm?: Confirmer,
  ): Promise<ExecutionResult> {
    if (
      this.state !== "proposed" &&
      this.state !== "succeeded" &&
      this.state !== "unverified" &&
      this.state !== "failed" &&
      this.state !== "aborted"
    ) {
      throw new Error(`cannot execute while state is ${this.state}`);
    }
    this.#stopped = false;
    const epoch = this.grants.epoch;
    const summary = summariseAction(action);
    this.#pending = action;
    this.#transition("proposed");

    const grantFailure = this.#grantGate(action, summary, epoch);
    if (grantFailure) return grantFailure;

    // Confirmation: per action, or a live approval for exactly this scope.
    this.#transition("awaiting-confirmation");
    if (!this.#hasScopedApproval(action.scope)) {
      if (!confirm) {
        return this.#abort(action, summary, epoch, "confirmation-required");
      }
      const approved = await confirm(summary);
      if (this.#stopped) {
        return this.#abort(action, summary, epoch, this.#stopReason);
      }
      if (!approved) {
        return this.#abort(action, summary, epoch, "confirmation-declined");
      }
    }
    if (this.#stopped) {
      return this.#abort(action, summary, epoch, this.#stopReason);
    }
    // Grant loss is reported precisely; revocation also advances the
    // epoch, so this gate runs before the bare epoch comparison.
    const postConfirmGrantFailure = this.#grantGate(action, summary, epoch);
    if (postConfirmGrantFailure) return postConfirmGrantFailure;
    if (this.grants.epoch !== epoch) {
      return this.#abort(action, summary, epoch, "epoch-changed");
    }
    this.#transition("confirmed");

    // Revalidate against a fresh observation, never the proposal snapshot.
    this.#transition("revalidating");
    let fresh: TargetSnapshot | null;
    try {
      fresh = await this.#adapter.observe(action.target.anchorId);
    } catch {
      fresh = null;
    }
    if (this.#stopped || this.grants.epoch !== epoch) {
      return this.#abort(
        action,
        summary,
        epoch,
        this.#stopped ? this.#stopReason : "epoch-changed",
      );
    }
    if (!fresh) return this.#abort(action, summary, epoch, "target-missing");
    if (
      fresh.anchorId !== action.target.anchorId ||
      fresh.windowId !== action.target.windowId
    ) {
      return this.#abort(action, summary, epoch, "target-moved");
    }
    if (!sameBounds(fresh.bounds, action.target.bounds)) {
      return this.#abort(action, summary, epoch, "target-moved");
    }
    if (!fresh.visible)
      return this.#abort(action, summary, epoch, "target-not-visible");
    if (!fresh.enabled)
      return this.#abort(action, summary, epoch, "target-disabled");
    if (fresh.elevated)
      return this.#abort(action, summary, epoch, "elevated-target");

    if (await this.#adapter.takeoverDetected()) {
      return this.#abort(action, summary, epoch, "user-takeover");
    }
    const preExecGrantFailure = this.#grantGate(action, summary, epoch);
    if (preExecGrantFailure) return preExecGrantFailure;

    // Prefer an accessibility verb; raw input is an explicit fallback.
    const verb = ACCESSIBILITY_VERBS[fresh.platform][action.kind];
    const supportsA11y = fresh.accessibilityActions.includes(action.kind);
    const background = !fresh.focused;
    let method: "accessibility" | "raw-input";
    if (supportsA11y) {
      if (background && !BACKGROUND_POLICY[fresh.platform].accessibility) {
        return this.#abort(action, summary, epoch, "background-not-allowed");
      }
      method = "accessibility";
    } else if (action.allowRawInput) {
      if (background) {
        return this.#abort(action, summary, epoch, "background-not-allowed");
      }
      method = "raw-input";
    } else if (
      fresh.accessibilityActions.length === 0 &&
      !action.allowRawInput
    ) {
      return this.#abort(action, summary, epoch, "no-accessible-action");
    } else {
      return this.#abort(action, summary, epoch, "raw-input-not-allowed");
    }

    this.#transition("executing");
    // Final gate in the same turn of the crank as the adapter call: no
    // await between this check and dispatch, so a stop cannot slip past.
    if (this.#stopped || this.grants.epoch !== epoch) {
      return this.#abort(
        action,
        summary,
        epoch,
        this.#stopped ? this.#stopReason : "epoch-changed",
      );
    }
    if (method === "accessibility") {
      await this.#adapter.performAccessibility(fresh, action, verb);
    } else {
      await this.#adapter.performRawInput(fresh, action);
    }
    if (this.#stopped || this.grants.epoch !== epoch) {
      // The adapter may already have acted, so this is not a success.
      this.#pending = null;
      this.#transition(
        "aborted",
        this.#stopped ? this.#stopReason : "epoch-changed",
      );
      return {
        actionId: action.id,
        state: "aborted",
        reason: this.#stopped ? this.#stopReason : "epoch-changed",
        method,
        verb: method === "accessibility" ? verb : undefined,
        summary,
        epoch,
      };
    }

    // Verify the real outcome before claiming success.
    this.#transition("verifying");
    this.#pending = null;
    const expected = action.expected;
    if (!expected) {
      this.#transition("unverified", "postcondition-unchecked");
      return {
        actionId: action.id,
        state: "unverified",
        reason: "postcondition-unchecked",
        method,
        verb: method === "accessibility" ? verb : undefined,
        summary,
        epoch,
      };
    }
    let after: TargetSnapshot | null;
    try {
      after = await this.#adapter.observe(action.target.anchorId);
    } catch {
      after = null;
    }
    if (!after) {
      if (expected.exists === false) {
        this.#transition("succeeded");
        return {
          actionId: action.id,
          state: "succeeded",
          method,
          verb: method === "accessibility" ? verb : undefined,
          summary,
          epoch,
        };
      }
      this.#transition("unverified", "postcondition-unchecked");
      return {
        actionId: action.id,
        state: "unverified",
        reason: "postcondition-unchecked",
        method,
        verb: method === "accessibility" ? verb : undefined,
        summary,
        epoch,
      };
    }
    const matches =
      (expected.value === undefined || after.value === expected.value) &&
      (expected.checked === undefined || after.checked === expected.checked) &&
      (expected.focused === undefined || after.focused === expected.focused) &&
      (expected.exists === undefined || expected.exists === true);
    if (!matches) {
      this.#transition("failed", "postcondition-mismatch");
      return {
        actionId: action.id,
        state: "failed",
        reason: "postcondition-mismatch",
        method,
        verb: method === "accessibility" ? verb : undefined,
        summary,
        epoch,
      };
    }
    this.#transition("succeeded");
    return {
      actionId: action.id,
      state: "succeeded",
      method,
      verb: method === "accessibility" ? verb : undefined,
      summary,
      epoch,
    };
  }
}

/**
 * Guide-mode entry point guard. Guide sessions only ever produce `draw`
 * and `ack` protocol messages; anything presented here as an Act request
 * from Guide is refused before a grant or adapter is consulted.
 */
export function refuseGuideActRequest(message: unknown): never {
  const type =
    typeof message === "object" && message !== null
      ? String((message as { type?: unknown }).type ?? "unknown")
      : typeof message;
  throw new Error(
    `Guide mode has no input channel; refusing Act request: ${type}`,
  );
}
