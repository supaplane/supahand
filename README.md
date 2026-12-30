# Supahand

Ask a question about the window in front of you. Supahand should draw the answer over the application, leave your keyboard and mouse alone and clear the ink when you press Escape.

## Run the offline practice window

Install Bun 1.3.14 and Node.js 22 or later. Run `bun install --frozen-lockfile` and `bun start`. Initial setup downloads dependencies and the desktop runtime. Guide runs locally without permissions.

Guide opens as a 320 × 48 floating bar above your other windows. Drag the dotted grip to move it. Press Enter or choose **Try it** to circle Save in a small offline practice panel. Click Save through the ink, then type `Arrow Search`. Press Escape to clear the ink and return to the bar. No account or model is required.

- Select the overlapping hands to shrink Guide to a 60 × 48 button. Select them again to restore the bar and any unexpired ink. The shortcut is Cmd+K on macOS or Ctrl+K on Windows and Linux while the app has focus.
- Type straight away or open **Guide options** for examples, themes, **Skip** or **Replay introduction**, and **Quit Supahand**. The hands clap when tapped. Toggle **Clap sound** in the same menu to mute them. Only the introduction and sound preferences are saved locally.
- Try circle, show, box, arrow, path, highlight, label or step with Save or Search. Undo restores the previous unexpired command. Ink expires after 30 seconds, even when the bar is folded.

On macOS 26 and later, Guide uses native Liquid Glass when the optional binding is available. Other systems use an opaque surface. Reduce Transparency and increased contrast keep the controls on a solid background.

Run `bun run check`, `bun test` and `bun run build` for the CI checks. On a graphical desktop, `bun run proof` exercises the synthetic window and saves both themes under `.tmp/`. The renderer acknowledges a frame after two animation callbacks. This checks rendering in the practice window only.

## Fold design system

Run `bun run design` and open [design/index.html](design/index.html) locally. Try the same buttons, command field, themes and ink renderer used by Guide. See the [component guide](docs/design.md) for the API and accessibility checks. Run `bun run proof:design` for the Electron checks and screenshots.

## Fold stories

Run `bun run storybook` and open http://127.0.0.1:6006. Use the toolbar to switch themes and the Controls panel to change button states. Run `bun run build:storybook` for a static copy under `.tmp/storybook/`. The desktop app runs independently.

After building the stories, run `bunx playwright install chromium` once and `node scripts/proof-storybook.mjs` to check both themes and capture the practice story.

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
