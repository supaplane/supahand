# macOS observation and overlay

Read controls from one chosen window, capture it without ink and place marks over it. This package is the TypeScript side. The Swift helper lives in [workers/macos-helper](../../workers/macos-helper). The desktop app does not use either yet.

```ts
const panels = new OverlayPanels((options) => new BrowserWindow(options));
panels.sync(screen.getAllDisplays()); // Repeat on every display event.

const observer = new MacObserver({
  run: spawnHelper(helperPath),
  session, // GuideSession
  ownWindowIds: () => [...panels.windowIds(), commandBarId],
  clearInk: () => panels.clear(),
  onPermissionLost: ({ message, settingsURL }) => showHelp(message, settingsURL),
});

const result = await observer.controls(windowId);
if (result.ok) {
  const mark = placeOnOverlay(result.value.controls[0].bounds, panels.surfaces());
  // Draw in mark.displayId, wait for the renderer to acknowledge, then show it.
}
```

## Behaviour

- **Helper:** each request starts one process, which replies on stdout and exits. It holds no grant or observation between requests, opens no socket and has no operation that sends input.
- **Accessibility:** every message sets its own timeout of at most 150 ms, within 400 ms for the whole window. A hung app returns `target-unresponsive`. The helper asks for names, roles and geometry, never field values. Names can still contain private text, so treat them as observations.
- **Capture:** the filter includes only the chosen window. Supahand's own windows are refused as targets and can't enter the image. A window that moves during capture returns `target-moved`. Images stay in memory.
- **Deadlines:** capture stops at 500 ms. The parent kills any helper at 1,000 ms, clears ink, advances the epoch and backs off from 1 to 30 seconds.
- **Access:** nothing is probed on launch. `probe()` never prompts. `requestAccess(grant)` shows one prompt and belongs behind a button. Call `watch()` while ink is visible. Losing either grant clears ink, advances the epoch and supplies a message with a System Settings link.
- **Coordinates:** everything uses desktop points from the top left of the primary display, so other displays can be negative. Scale applies only to capture pixels. `placeOnOverlay` returns null when no overlay covers the target.

Two windows of one app with identical frames return `ambiguous-window`, because macOS has no public link between an accessibility window and a capture window.

## Check it

`bun test` covers coordinates, exclusion, access and recovery with synthetic data on every platform. On a Mac with the Swift toolchain it also compiles the helper and runs its logic checks. It opens no window and never prompts.

`bun run verify:macos` briefly shows synthetic windows. It checks the AppKit and Electron panels through the window server without sending input. Reading another process, suspending it and capturing pixels run only if the terminal already has Accessibility and Screen Recording access. Otherwise those tests are reported as skipped.
