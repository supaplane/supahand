# Desktop architecture

## Decision

Start with Electron, React, TypeScript and Bun workspaces for the desktop interface. Use Rust workers behind a versioned protocol for native operations and local speech. Measure idle memory before adding another runtime. Revisit the shell if its overhead prevents a usable local model on a 32 GB laptop.

| Candidate | Benefit | Cost |
| --- | --- | --- |
| Electron and native helpers | Shared Chromium drawing behaviour and direct reuse of Fold CSS across three systems | Larger distribution and multiple browser processes |
| Tauri and Rust | Smaller bundled shell, direct native interop | WebKitGTK, WebView2 and WKWebView need separate rendering and transparency checks |
| Qt and C++ | Mature native windowing and input APIs | Rebuild the theme, platform plugins and distribution licence review |
| Separate Swift, Windows and Linux clients | Maximum platform control | Three interaction implementations and three release paths |

None of the shells guarantees global placement on every compositor. Keep capture, input and presentation as separate capabilities. Start with a WebContents overlay and substitute a native panel where focus or timing tests fail.

## Process boundaries

- apps/desktop owns the tray, command bar, settings and non-activating overlay. Sandboxed renderers have no Node access. Expose a narrow preload API, validate sender and schema and deny arbitrary navigation.
- packages/protocol defines bounded messages. packages/session owns state transitions, budgets, routing and cancellation. packages/ink lays out labels and interpolates paths independently of model speed.
- workers/platform handles OS calls on dedicated queues. workers/speech accepts mono 16 kHz PCM through a bounded pipe. The parent owns child lifetime, deadlines and restart backoff. No listening TCP socket by default.
- A local broker issues per-session grants. Guide has no injection channel. Act checks target, proposed change and grant again immediately before execution. Never treat text from a window as an instruction.

## Platform contract

| Platform | Observation | Presentation and control |
| --- | --- | --- |
| macOS | AX with messaging timeouts, ScreenCaptureKit excluding ink | AppKit non-activating panels, separate event authority |
| Windows | UI Automation on an MTA worker, Windows Graphics Capture | Per-monitor DPI aware transparent windows, refuse elevated targets |
| Linux X11 | AT-SPI and XComposite | XFixes empty input region, separate XTest capability |
| Linux Wayland | AT-SPI where available, ScreenCast portal and PipeWire | Probe layer-shell positioning. Otherwise display an annotated in-app viewer. RemoteDesktop portal and EIS require independent consent |

A frame carries session epoch, revision, display ID, window ID, crop, scale, rotation and timestamp. Convert normalised geometry to capture pixels, reverse crop and rotation, then translate to desktop logical coordinates. Test negative origins and fractional scales. Do not guess coordinates when a transform is unavailable.

## Failure behaviour

Advance the epoch synchronously on stop, mode change or revocation. Remove visible ink and reject previous replies immediately. Schedule cleanup off the UI thread with a deadline. Kill and replace an unresponsive worker without granting it previous authority. A stale target triggers another observation or a question. Never replay a pending click on reconnect.

Store preferences as versioned local data and keys in the OS credential store. History is off by default. Optional SQLite history keeps summaries and aggregate usage, with explicit retention and deletion. No screenshots or audio in diagnostics.
