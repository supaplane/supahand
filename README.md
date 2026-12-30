# Supahand

Ask a question about the window in front of you. Supahand should draw the answer over the application, leave your keyboard and mouse alone and clear the ink when you press Escape.

## Run the offline practice window

Install Bun 1.3.14 and Node.js 22 or later. Run `bun install --frozen-lockfile` and `bun start`. Initial setup downloads dependencies and the desktop runtime. Guide runs locally without permissions.

Press Enter or choose **Draw** on first launch. Guide circles Save in the practice note. Click Save through the ink, then try `Arrow Search`. Escape cancels and clears the ink. No account or model is required.

- Select the overlapping hands to minimise Guide. Select them again to reopen it. The shortcut is Cmd+K on macOS or Ctrl+K on Windows and Linux while the app has focus.
- Open **Guide options** for examples, a theme switch and **Replay introduction**. Choose **Skip** to go straight to typing. Only the introduction preference is saved.
- Try circle, show, box, arrow, path, highlight, label or step with Save or Search. Undo restores the previous unexpired command. Ink lasts 30 seconds and clears on resize.

Run `bun run check`, `bun test` and `bun run build` for the CI checks. On a graphical desktop, `bun run proof` exercises the synthetic window and saves both themes under `.tmp/`. The renderer acknowledges a frame after two animation callbacks. This checks rendering in the practice window only.

## Fold design system

Run `bun run design` and open [design/index.html](design/index.html) locally. Try the same buttons, command field, themes and ink renderer used by Guide. See the [component guide](docs/design.md) for the API and accessibility checks. Run `bun run proof:design` for the Electron checks and screenshots.

## Planned experience

Move to a selected window when ready. Download Parakeet for local speech, hold a shortcut to talk and release to submit. Use local controls first. If a question needs an image, show the selected region and destination before sharing. Act requires a separate grant.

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
