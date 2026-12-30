# Supahand

Ask a question about the window in front of you. Supahand should draw the answer over the application, leave your keyboard and mouse alone and clear the ink when you press Escape.

This repository contains the design and implementation backlog. No installable build is available yet.

## First experience

Open Guide and type "Circle Save and draw a red arrow to Search". Start with a practice window, without an account, microphone or screen access. The first milestone is a visible, correctly placed mark. A successful model response alone does not count.

Move to a selected window when ready. Download Parakeet for local speech, hold a shortcut to talk and release to submit. Use local controls first. If a question needs an image, show the selected region and destination before sharing. Act requires a separate grant.

## Build sequence

| Phase | Outcome | Issues |
| --- | --- | --- |
| Foundation | Offline desktop demo, protocol and ink | #1–#4 |
| Native observation | Isolated accessibility and capture on macOS, Windows, X11 and Wayland | #5–#9 |
| Speech and understanding | Verified model packs, push-to-talk and local targeting | #10–#12 |
| Inference and trust | Local and hosted adapters, privacy boundaries and measurement | #13–#16 |
| Interaction and distribution | Conversation, pen, integrations, approved actions, workflows and packaging | #17–#22 |

See the [architecture](docs/architecture.md), [product brief](docs/product.md) and [task board](https://github.com/echohello-dev/supahand/issues).

See the [Fold design](docs/design.md) and [validation plan](docs/validation.md).

See [calendar versions and the release process](docs/releases.md).
