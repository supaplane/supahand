# Approved desktop actions (Act)

`packages/actions` owns the Act capability broker and execution state
machine. It is deliberately separate from `packages/session`: Guide has
no input channel, and no Guide message, grant, or session object can
reach an adapter call in this package.

## Flow

1. The local broker issues separate, expiring grants for accessibility,
   capture, microphone, network, and input. One kind never implies
   another, and a forged or foreign grant handle is rejected.
2. A proposed action carries a trusted summary (target label, proposed
   change, window). Text read from the target window is untrusted data:
   it is excluded from the summary and is never treated as an instruction.
3. Execution needs explicit per-action confirmation, or a live scoped
   approval for exactly that scope, plus live accessibility and input
   grants before and after confirmation.
4. The target is re-observed immediately before execution. Identity,
   bounds, visibility, enabled state, elevation, platform background
   policy, and user takeover are all rechecked; any failure aborts
   without touching the adapter's perform methods.
5. Accessibility verbs are preferred (`AXPress` on macOS,
   `InvokePattern` / `TogglePattern` / `ValuePattern` on Windows,
   `DoAction` on Linux). Raw synthetic input is an explicit,
   foreground-only fallback and is never allowed in the background.
   Linux Wayland accessibility actions are foreground-only in this
   policy; background activation needs a separate portal consent.
6. `Escape`, local stop, grant revocation or expiry, and any epoch
   change abort pending work. Reconnecting never replays a pending
   action; a retry needs a fresh proposal and confirmation.
7. After acting, the target is observed again and the expected
   postcondition is checked. Only a match reports `succeeded`; a
   missing postcondition reports `unverified`, and a mismatch reports
   `failed`.

## Coverage

- Simulated (CI): the synthetic adapters and fixtures in
  `index.test.ts` prove every gate above on macOS, Windows, Linux X11,
  and Linux Wayland policy tables, including 200 randomised abort
  offsets. Run `bun test` and `bun run check`.
- Native (not yet demonstrated): no real AX, UIA, AT-SPI, XTest, or
  portal adapter ships in this package yet, and no platform's native
  coverage is claimed. Per `docs/validation.md`, real-OS evidence on
  physical hardware remains a release-candidate gate.
