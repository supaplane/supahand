# Supahand

Ask a question about the window in front of you. Supahand should draw the answer over the application, leave your keyboard and mouse alone and clear the ink when you press Escape.

## Speak or type a command

Install Bun 1.3.14 and Node.js 22 or later. Run `bun install --frozen-lockfile` and `bun start`. Guide opens as a 320 × 48 floating bar. Typing needs no account, microphone, model or network connection.

- Type `help` or open **Guide options → Commands**. Type `Switch to light mode` and press Enter or the send arrow. Other commands include `dark mode`, `mute clap`, `unmute clap`, `voice settings`, `open settings` and `minimise Guide`.
- Click the mic to set up voice. Choose **Download** to install the 672 MB local model. Pause and resume in **Voice settings**. The app checks all four files before use. You can remove the model from the same panel.
- With voice ready, tap the mic to start and again to stop. Alternatively hold Ctrl+Shift+Space with Guide focused and release to submit. Voice uses the system microphone, stops at 15 seconds and transcribes locally after recording. Press Escape to cancel. Unknown commands stay in the field for correction. Press Up in an empty field to recall the last command.
- Drag the dotted grip to move Guide. Tap the hands or use Cmd+K on macOS or Ctrl+K elsewhere to fold it to 60 × 48. The clap sound preference is stored locally.

Guide recognises a limited set of local commands. It cannot control other apps or answer open-ended questions yet. Type `practice` to open a synthetic note for testing the ink tools. The practice panel is optional. Escape clears it.

### Local speech

Voice uses [NVIDIA Parakeet TDT 0.6B v3](https://huggingface.co/nvidia/parakeet-tdt-0.6b-v3) under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), exported to ONNX and quantised to int8 by the [sherpa-onnx project](https://huggingface.co/csukuangfj/sherpa-onnx-nemo-parakeet-tdt-0.6b-v3-int8/tree/1b9656b62082e659d631466eedad15e7fa75b2e0). The model is downloaded separately. Supahand uses these files unchanged. Only the model downloader needs network access. The recogniser runs in a separate process and unloads after a minute of inactivity. Audio and command history are kept in memory only.

On macOS 26 and later, Guide uses native Liquid Glass when the optional binding is available. Other systems use an opaque surface. Reduce Transparency and increased contrast keep the controls on a solid background.

Run `bun run check`, `bun test` and `bun run build` for the CI checks. On a graphical desktop, `bun run proof` exercises the synthetic window and saves both themes under `.tmp/`. The renderer acknowledges a frame after two animation callbacks. This checks rendering in the practice window only.

For an optional offline voice check, run `node scripts/proof-voice.mjs <parakeet-v3-directory> <synthetic-clip.f32>` after building. Supply the directory containing the revision folder and a synthetic “Switch to light mode” clip in mono 16 kHz little-endian float32 format. The check simulates microphone input and window focus. It exercises the real recorder, offline recogniser and command handler without opening a physical microphone.

## Website

The static website lives in `site/` and is published with GitHub Pages through `.github/workflows/pages.yml`.

- Landing page: [supaplane.github.io/supahand](https://supaplane.github.io/supahand/)
- Docs: [supaplane.github.io/supahand/docs](https://supaplane.github.io/supahand/docs/)
- Trust pages: [Privacy](https://supaplane.github.io/supahand/privacy/), [Terms](https://supaplane.github.io/supahand/terms/), [Security](https://supaplane.github.io/supahand/security/), [Accessibility](https://supaplane.github.io/supahand/accessibility/), [Credits & licences](https://supaplane.github.io/supahand/credits/)
- Preview locally: run `python3 -m http.server --directory site`
- Verify links, assets, Hands markup and Fold token sync: `node scripts/check-site.mjs`

The landing page shows a real Electron recording of the practice note in dark and light themes, cropped to its native window inside an illustrated macOS or Windows desktop with 100-200% zoom and pan. The desktop frame is a labelled illustration; the Guide window is the real recording. Supporting sections use captured app panels; the demo is not a website recreation of Guide. The site has no analytics cookies. Captures use synthetic notes as fixtures; no microphone or private screen data is included. The powered-by logo wall covers shipped models/tools and labels planned BYOK provider routing; marks are credited in [site/assets/logos/ATTRIBUTION.md](site/assets/logos/ATTRIBUTION.md) and on the Credits page. Scroll-linked transforms on large elements are intentionally omitted to keep scrolling at 60fps.

## Fold design system

Run `bun run design` and open [design/index.html](design/index.html) locally. Try the same buttons, command field, themes and ink renderer used by Guide. See the [component guide](docs/design.md) for the API and accessibility checks. Run `bun run proof:design` for the Electron checks and screenshots.

## Fold stories

Run `bun run storybook` and open http://127.0.0.1:6006. Use the toolbar to switch themes and the Controls panel to change button states. Run `bun run build:storybook` for a static copy under `.tmp/storybook/`. The desktop app runs independently.

After building the stories, run `bunx playwright install chromium` once and `node scripts/proof-storybook.mjs` to check both themes and capture the practice story.

## Planned experience

Move from local Guide commands to a selected window. Use accessibility controls first. If a question needs an image, show the selected region and destination before sharing. Act requires a separate grant.

## Build sequence

| Phase | Outcome | Issues |
| --- | --- | --- |
| Foundation | Offline desktop demo, protocol and ink | #1–#4 |
| Native observation | Isolated accessibility and capture on macOS, Windows, X11 and Wayland | #5–#9 |
| Speech and understanding | Verified model packs, push-to-talk and local targeting | #10–#12 |
| Inference and trust | Local and hosted adapters, privacy boundaries and measurement | #13–#16 |
| Interaction and distribution | Conversation, pen, integrations, approved actions, workflows and packaging | #17–#22 |

See the [architecture](docs/architecture.md), [product brief](docs/product.md) and [task board](https://github.com/supaplane/supahand/issues).

See the [Fold design](docs/design.md) and [validation plan](docs/validation.md).

See [calendar versions and the release process](docs/releases.md).
