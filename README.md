# Supahand

Ask a question about the window in front of you. Supahand draws the answer over the application, leaves your keyboard and mouse alone and clears the ink when you press Escape.

[Landing page](https://supaplane.github.io/supahand/) · [Docs](https://supaplane.github.io/supahand/docs/) · [Source](https://github.com/supaplane/supahand) · [Issues](https://github.com/supaplane/supahand/issues)

<p align="center">
  <img src="site/assets/practice.gif" width="800" alt="Illustrative animated reconstruction of Guide drawing a ring, arrow and Save label for Circle Save, then clearing the ink.">
</p>

<p align="center">
  <img src="site/assets/app-preview-dark.png" width="360" alt="Actual Electron proof capture of the offline practice window in dark theme.">
</p>

## Run the offline practice window

Install Bun 1.3.14 and Node.js 22 or later. From the repository root, run `bun install --frozen-lockfile` and `bun start`. Initial setup downloads dependencies and the desktop runtime. Guide runs locally without permissions.

> **Preview branch:** until Guide lands on `main`, the runnable practice window lives on `feat/fold-system`.

Guide opens as a 360 × 54 floating bar above your other windows. Drag the dotted grip to move it. Press Enter or choose **Try it** to circle Save in a small offline practice panel. Click Save through the ink, then type `Arrow Search`. Press Escape to clear the ink and return to the bar. No account or model is required.

- Select the overlapping hands to shrink Guide to a 66 × 54 button. Select them again to restore the bar and any unexpired ink. The shortcut is Cmd+K on macOS or Ctrl+K on Windows and Linux while the app has focus.
- Type straight away or open **Guide options** for examples, themes, **Skip** or **Replay introduction**, and **Quit Supahand**. Only the introduction preference is saved.
- Try circle, show, box, arrow, path, highlight, label or step with Save or Search. Undo restores the previous unexpired command. Ink expires after 30 seconds, even when the bar is folded.

## Landing page and docs

The static landing page and documentation site live in [`site/`](site/). They use the Fold tokens from [`design/fold.css`](design/fold.css) and are published with GitHub Pages through [`.github/workflows/pages.yml`](.github/workflows/pages.yml).

- Landing page: [supaplane.github.io/supahand](https://supaplane.github.io/supahand/)
- Docs: [supaplane.github.io/supahand/docs](https://supaplane.github.io/supahand/docs/)
- Trust pages: [Privacy](https://supaplane.github.io/supahand/privacy/), [Terms](https://supaplane.github.io/supahand/terms/), [Security](https://supaplane.github.io/supahand/security/), [Accessibility](https://supaplane.github.io/supahand/accessibility/), [Credits & licences](https://supaplane.github.io/supahand/credits/)
- Preview locally: open `site/index.html` or run `python3 -m http.server --directory site`
- Verify local links, assets and Fold token sync: `node scripts/check-site.mjs`

The site uses one shared overlapping-hands mark across every page, an interactive illustrative practice scene, a looping GIF with a pause control and reduced-motion still fallback, and no analytics cookies. The landing GIF, light/dark stills and social card are illustrative renders of the practice interaction, not Electron captures. `site/assets/app-preview-dark.png` and `site/assets/app-preview-light.png` are actual Electron proof captures of the synthetic practice window. No microphone, screen recording or accessibility permission is used to produce them.

## Fold design system

Run `bun run design` and open [design/index.html](design/index.html) locally. Try the same buttons, command field, themes and ink renderer used by Guide. See the [component guide](docs/design.md) for the API and accessibility checks. Run `bun run proof:design` for the Electron checks and screenshots.

## Checks

Run `bun run check`, `bun test` and `bun run build` for the CI checks. On a graphical desktop, `bun run proof` exercises the synthetic window and saves both themes under `.tmp/`. The renderer acknowledges a frame after two animation callbacks. This checks rendering in the practice window only.

Run `node scripts/check-site.mjs` after editing the landing page or docs site.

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
