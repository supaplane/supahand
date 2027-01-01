# Fold design system

Guide and the [component catalogue](../design/catalogue.tsx) use the same React controls, theme tokens and SVG ink renderer. The catalogue runs locally with a synthetic sketch. It never opens the microphone, reads another window or contacts a provider.

## Try the controls

After `bun install --frozen-lockfile`, run `bun run design` and open [design/index.html](../design/index.html) in a current browser. Rebuild after editing. Press the theme button to switch between paper and charcoal. Toggle the circle, arrow, label and sample path over the bridge. Edit the label and press Enter to apply it. Submitting an empty label exercises the error state. Escape clears the ink.

Run `bun run proof:design` on a graphical desktop to exercise the catalogue in Electron. The check measures resolved text and border contrast in both themes, switches a nested system theme, emulates reduced motion and forced colours, and saves screenshots under `.tmp/`. Run `bun run proof` for the actual Guide window, including the compact layout and click-through checks.

## Use Fold in a renderer

Import from [design/index.tsx](../design/index.tsx). The entry point loads [tokens](../design/fold.css) followed by [control styles](../design/components.css). Keep application layout in the consuming screen. The renderer uses local font stacks with system fallbacks. It bundles no font files.

```tsx
import { Button, Field } from "../../design";

<Field
  id="command"
  label="Type a command"
  hint="Try switching to light mode."
  action={<Button variant="primary" icon="mic" aria-label="Voice command" />}
/>
```

| Component | Contract |
| --- | --- |
| `Button` | Defaults to a secondary, non-submit button. Use `primary`, `quiet` or `danger` for other roles. `busy` disables the action and preserves its label. Use `aria-pressed` for toggles. |
| `Field` | Requires a unique id and visible label. A supplied error replaces the hint, sets the invalid state and announces the message. |
| `Status` | Pairs visible text with a neutral, live, success or error dot. Use an enclosing live region for changes that need announcing. |
| `Keycap` | Shows a shortcut. The host owns the key handler. |
| `Icon`, `Hands`, `Wordmark`, `AppTile`, `ProviderLogo` | Decorative SVGs inherit colour (`currentColor`). `AppTile` keeps the paper-on-charcoal silhouette. `ProviderLogo` renders monochrome `@lobehub/icons-static-svg` (MIT, LobeHub) provider marks beside visible names. |
| `Select` | Accessible listbox dropdown with optional provider logos, grouped sections, metadata badges, hint and error states. Supports keyboard navigation (`ArrowUp`, `ArrowDown`, `Home`, `End`, `Enter`, `Escape`). |
| `Switch` | Accessible `role="switch"` toggle with label, optional description and 44 px minimum target height. |
| `KeybindRow` | Click-to-record keyboard shortcut control with `Keycap` display, conflict alerts (`role="alert"`), `Esc` cancel and single-click reset to default. |
| `SettingsMenu`, `SettingsSection`, `SettingsRow`, `PlanRow` | Tabbed desktop settings layout covering offline-ready default models, opt-in live video streams, honest provider login plans vs OS keychain API keys, editable keybinds and Guide preferences. |
| `ThemeButton` | Switches the document between explicit light and dark themes. A separate subtree can follow the system with `data-theme="system"`. |
| [`Ink`](../packages/ink/index.tsx) | The SVG ignores pointer input. Guide uses measured CSS pixels. The catalogue supplies a view box to scale ink and the sketch together. |

Set `data-theme="dark"` or `data-theme="light"` on the root or on a local preview. Dark is the default. Use semantic properties such as `--fold-bg-panel`, `--fold-text-primary` and `--fold-border-focus` in product styles. Choose `--fold-font-ui` for controls and `--fold-font-mono` for annotations and keys. Desktop workbench controls use a 32 px visual face (`--fold-control-height`) and 28 px compact inline face (`--fold-control-compact-height`); coarse pointers and the floating Guide bar keep 44 px hit targets (`--fold-target-touch`). Text needs 4.5:1 contrast, control boundaries and focus need 3:1. Use the motion tokens so reduced motion can remove transitions.

## Scope

The specifications below describe the visual language and planned interactions. Guide currently draws temporary marks in the practice window. The path in the catalogue uses fixed points. Manual pressure input, external window tracking, additional modes and gestures are future work. The timing values below are design targets.

## First use

Start with a 320 × 48 draggable bar. Focus **Type a command**. Show the microphone as the primary action until the user types, then switch to the send arrow. Empty Enter does nothing. Keep the 60 × 48 folded state, the hands and the local Cmd+K or Ctrl+K shortcut.

The mic opens setup when the model is missing. Once ready, it starts a bounded recording with a visible stop control. Show listening and transcription in place of the placeholder so the bar stays 48 px tall. Escape cancels. Both paths use the same command parser. Let people correct unknown speech in place and recall the last command with Up. Offer the ink exercise only on an explicit practice command.

## Glass and control states

On macOS 26 or later the main process attaches one native glass view behind Guide using the optional `electron-liquid-glass` binding. The native handle stays out of the renderer. A charcoal or paper tint keeps text legible over the desktop. With reduced transparency, increased contrast, unsupported platforms or a missing binding, use a solid Fold surface. The component catalogue keeps its ordinary background.

The microphone and send button share a 32 px face in a 44 px target. A focused field gains an underline. The options dots turn into a close icon, and the sound switch slides between its two positions. The status symbol follows the drawing request, the frame acknowledgement, success and errors. These transitions use the 120–180 ms Fold timings and never delay the command, ink or cancellation. Reduced motion switches states immediately.

## Voice

Supahand copy is plain, warm, and short. It sounds like a person at the desk, not a product announcement.

- Say what the hand just did, in the past tense, with the object named: "Moved three notes to the tray", "Ink saved to this page".
- Prefer verbs a hand actually performs: *point, grab, hold, drag, draw, circle, cross out, set down, let go.*
- One sentence per state. No hype, no exclamation marks, no "excited to announce".
- Errors name the thing and the next step: "That stroke didn't save. Your ink is still on screen — try again."
- Empty states invite one action, not a tour: "Nothing here yet. Draw on it, or drop something in."
- Labels are sentence case and literal: `Draw`, `Grab`, `Clear ink`, not `Ink Studio` or `Magic Canvas`.

Avoid hand puns in UI chrome. The metaphor carries itself; the words stay literal so the surface stays usable when someone is tired or in a hurry.

## Marks

Use the [Hands component](../design/index.tsx) everywhere the Supahand symbol appears. Two open palms overlap diagonally. The front palm sits lower and to the right, separated by a narrow cut-out. Keep both thumbs visible at small sizes.

| Use | Treatment |
| --- | --- |
| Guide bar and wordmark | Use a 32 px monochrome mark in paper white on dark surfaces and ink on light surfaces. Give the button at least 44 px of space. |
| App tile | Keep the overlapping silhouette and paper facets on a charcoal background. |
| Large illustrations | Use the same silhouette, a soft shadow and paper shades. |

Keep the wordmark and idle logo still. Tapping the Guide logo makes the two palms clap around their wrists. The cut-out follows the front palm through contact. Anchor the logo under the pointer as the window folds, subject to the display bounds.

The clap takes 220 ms. Schedule a quiet local sound at contact halfway through, allowing for reported audio output latency. Rapid taps can toggle the bar without stacking claps. Reduced motion removes the movement and impact lines. The **Clap sound** setting is separate and persists locally. Launch, hovering and keyboard shortcuts stay silent.

Put status beside the mark. The wordmark reads “Supahand” in sentence case.

## Palette

The Fold palette is paper and charcoal. Amber is a functional UI accent, not a brand colour. Hex values live in [`fold.css`](../design/fold.css); this page is the meaning.

### Neutrals

| Token | Hex | Use |
| --- | --- | --- |
| `ink` | `#0A0A0A` | Mono mark, text on light, default ink on light |
| `charcoal-950` | `#121212` | App background |
| `charcoal-900` | `#1A1A1A` | Panels, sidebar |
| `charcoal-800` | `#242424` | Elevated cards, app icon tile |
| `charcoal-700` | `#333333` | Borders, dividers |
| `fog` | `#A8A29E` | Muted text, inactive |

### Paper

| Token | Hex | Use |
| --- | --- | --- |
| `paper-100` | `#F5F0E8` | Primary paper (mark face, light-mode background, default ink on dark) |
| `paper-200` | `#E8E0D4` | Fold shade mid, canvas tint |
| `paper-300` | `#D4C9B8` | Fold shade deep |
| `paper-white` | `#FAFAF8` | Pure highlight, stills |

### Accents (functional only)

| Token | Hex (dark) | Hex (light) | Use |
| --- | --- | --- | --- |
| `signal` | `#E8B33D` | `#8C6110` | Primary buttons, focus ring, live-ink active colour, "live" status |
| `fly` | `#3D9B6E` | `#3D9B6E` | Success, set down, saved |
| `crash` | `#C45C5C` | `#C45C5C` | Errors only |

On `signal`, label text is `ink` in dark mode and `paper-white` in light mode.

Rules:

- Logo and brand chrome stay paper + charcoal.
- Amber (`signal`) is for UI signal: at most one primary button per view, focus rings, the active ink tip, the active tab crease, and live/recording states. Never repeat `primary` buttons across list rows or put a 4-sided `signal` border on resting selected items.
- Errors use `crash` on UI chrome only. Never paint the hand red.
- No cyan sky gradients, metallic silver, chrome, or sci-fi glow anywhere in brand or product chrome.

## Typography

Geometric sans for product UI. Mono for logs, code, and ink annotations rendered as text.

| Role | Family | Weight |
| --- | --- | --- |
| Product UI | Inter | 400 / 500 / 600 |
| Wordmark | Inter | 600, −1% tracking |
| Logs / code / timestamps | JetBrains Mono | 400 / 500 |

Handwritten input is the user's ink, rendered as strokes (see Live ink). Supahand never fakes handwriting with a script font in UI chrome.

## Live ink

Live ink is Supahand's core interaction: a stroke appears under the pointer as it moves, with no perceptible lag, and stays exactly where it was left until someone moves or clears it.

### Ink model

- **One layer, above content, below chrome.** Ink lives on a transparent canvas that covers the work surface. It never edits the document beneath it. Export, copy, and clear act on the ink layer alone.
- **Strokes, not pixels.** Every stroke is stored as an ordered point sequence with pressure and timestamp, so it can be replayed, re-flowed on resize, selected as one object, and exported as vector paths.
- **Anchored, not floating.** Each stroke anchors to the surface coordinate beneath its first point. When the surface scrolls, ink scrolls with it. Ink anchored to a selection moves with that selection.
- **Wet, then dry.** A stroke is *wet* while the pointer is down and for 180 ms after lift: it renders at full saturation with a soft edge. It then *dries* to its resting state — same colour, matte edge, slightly reduced width. Drying is a state cue, never a colour change.

### Ink colours

| Ink | Dark surface | Light surface | Meaning |
| --- | --- | --- | --- |
| Paper ink (default) | `paper-100` `#F5F0E8` | `ink` `#0A0A0A` | Ordinary drawing, pointing annotations |
| Signal ink | `signal` `#E8B33D` | `#8C6110` | The one thing to look at; at most one signal stroke group per view |
| Settled ink | `fly` `#3D9B6E` | `fly` `#3D9B6E` | Confirmed, done, set down |
| Strike ink | `crash` `#C45C5C` | `crash` `#C45C5C` | Crossing out only; never freehand decoration |

Colour is meaning, not decoration. If everything is signal, nothing is.

### Stroke rendering

- **Width follows pressure.** Pen pressure maps to 1–6 px at 1× scale; mouse and trackpad, which report no pressure, use velocity: fast movement thins to 1.5 px, slow deliberate movement settles at 3 px.
- **Smoothing without lying.** Points are fitted with a light curve so the line feels like a pen, but corners the user clearly made stay corners. Never auto-straighten, auto-close, or snap ink to shapes without an explicit action.
- **Latency budget.** Pointer capture to pixels on screen stays under one frame (16 ms at 60 Hz). If the budget is missed, drop smoothing first, never drop points.
- **Tip.** Round cap and join everywhere. The active tip shows as a 6 px ring in `signal` with an `ink` centre dot while ink mode is armed and the pointer hovers.

## Desktop interaction

Supahand is a desktop-first workbench. The hand works through four modes; everything else is chrome around them.

### Modes

| Mode | Pointer | Hand posture | What it does |
| --- | --- | --- | --- |
| Rest | Arrow | Open, relaxed | Ordinary desktop use. Ink layer is visible but inert. |
| Point | Finger extended | Pointing | Tap to focus, press-and-hold 300 ms to peek, drag to move the view. Leaves no ink. |
| Grab | Closed hand | Gripping | Drag any object or selection. The object lifts 2 px with a soft shadow; release sets it down with the Settle motion. |
| Ink | Pen tip ring | Holding a pen | Draw live ink (see above). `Esc` or pen lift + mode key returns to Rest. |

Mode rules:

- One mode at a time. The mode indicator sits in the top bar and at the pointer; both always agree.
- Mode switches are keyboard-first: `V` Rest, `P` Point, `G` Grab, `I` Ink, `E` Erase. Every mode also has a toolbar control with the same label.
- Switching modes mid-stroke finishes the stroke (dries it immediately) rather than discarding it.
- Erase is a mode, not a delete key: dragging through ink removes whole strokes it touches. `Cmd/Ctrl+Z` restores them, in reverse order, one stroke per step.

### Gesture language

| Gesture | Meaning | Feedback |
| --- | --- | --- |
| Circle a thing | Select it and open its actions | Stroke dries, the circled object gets a `signal` outline |
| Cross out | Remove / reject | Strike ink (see colours), then the object fades in 160 ms |
| Underline once | Emphasise; link ink to the underlined object | Ink anchors to that object |
| Lasso (closed free loop) | Group-select everything fully inside | Contents get `bg-selected`; ink stays as the boundary until deselect |
| Flick off an edge | Dismiss / set aside | Object follows the flick with the Land motion, then rests off-canvas |
| Long press (500 ms) | Hold in place while the other hand (second pointer / key) acts | Held object pulses once at 70% opacity, never spins |

Gestures are recognised from dried-or-drying strokes only, never from UI clicks, so ordinary drawing beside an object never triggers it. Every gesture has a non-gesture equivalent (toolbar, menu, or keyboard) with the same label and result.

### Surfaces and corners

| Surface | Tokens | Treatment |
| --- | --- | --- |
| Work canvas (ink surface) | `bg-app` | Base surface. Ink renders above it. |
| Navigation and inspection | `bg-panel`, `border-hairline` | Separate adjacent panes with a 1 px divider. Ink never crosses a pane boundary; a stroke that reaches an edge stops there. |
| Composer and elevated surface | `bg-elevated`, `radius-lg` | 12 px radius around the composer group. Ink mode is suspended while typing. |
| Inputs and code blocks | `bg-inset`, `border-control`, `radius-md` | Boundaries stay visible in both themes. Ink can annotate beside, never inside, a text field. |
| Dialogs and drawers | `bg-panel`, `bg-overlay` | Dim the workbench underneath. The ink layer dims with it and accepts no new strokes until dismissal. |
| Controls | `radius-sm`, `control-height` | 6 px radius, 32 px desktop face (28 px compact inline); 44 px hit target on coarse pointers and the Guide bar. |

At 1280 px and above the workbench has a 288 px navigation rail, a flexible canvas, and a 360–430 px inspection pane. Below 1280 px, navigation and inspection open as drawers over the canvas and the canvas stays visible. Below 768 px, use 16–24 px gutters and keep controls at least 44 px tall. Panes scroll independently; anchored ink scrolls with its pane.

### Pointer, focus, and feedback

- Use `bg-hover` for pointer feedback. The current surface and selection get the persistent `bg-selected` fill.
- Use `border-focus` with the 2 px `stroke-focus` for keyboard focus. Hover, selection, and focus can appear together and must remain distinguishable without colour alone (fill, outline, and underline respectively).
- Render 16 px interface glyphs in the surrounding control's text colour. The hand mark keeps its own colours.
- Placeholders use `text-subtle` and reach 4.5:1 contrast in each theme.
- Validation uses `bg-error` and `text-error`, with the field label and message kept together.
- While a mode is armed, the pointer shows posture + tip; it never hides. No custom pointer may reduce the pointer below 16 px effective size.

### Motion

Motion is small and paper-like. The hand's motion is reaching, lifting, and setting down — nothing spins.

| Motion | Spec | Duration / token |
| --- | --- | --- |
| Control hover / mode switch | Shared control timing, `ease-out` | 120 ms, `--fold-motion-control` |
| Reach (mode arm) | Pointer posture cross-fades, tip ring scales 0.9 → 1.0 | 120 ms |
| Lift (grab start) | Object rises 2 px, shadow softens in | 140 ms |
| Settle (release / set down) | Object eases down, shadow tightens, 1° tilt returns to level | 180 ms, `--fold-motion-settle` |
| Land (flick / drop success) | Object travels its arc, then settles | 220 ms |
| Dry (stroke lift) | Wet edge firms up; width relaxes to resting width | 180 ms |
| Clear ink | Strokes fade in stroke order, last-drawn first | 160 ms per stroke, capped at 400 ms total |

Easing is `cubic-bezier(0.22, 1, 0.36, 1)` throughout. `prefers-reduced-motion` removes lift, land, and dry animation (states change instantly) and freezes all decorative motion. Real-time ink drawing is never animated away — it is the user's own movement.

## Light and dark

The system inverts cleanly.

- **Dark (default).** `charcoal-*` background, `paper-*` mark, text, and default ink.
- **Light.** `paper-100` background, `ink` mark and default ink, `charcoal-900` text.

Guide redraws temporary marks in the current theme. For saved freehand ink, retain the original colour when changing themes. Use the current theme for new strokes.

## Components

Components are minimal and rely on token, hand, and ink primitives.

### Mode bar

- Shows Rest, Point, Grab, Ink, Erase in that order, each with glyph, label, and shortcut.
- The armed mode uses `bg-selected` plus a `signal` underline. Exactly one is armed.
- A live-ink indicator (small wet-ink dot in `signal`) appears only while a stroke is wet.

### Ink chip

- Shows ink state for a selection: stroke count and state (`Wet`, `Dry`, `Saved`, `Error`) as text on `bg-elevated`, with a decorative dot in the matching `state-*` colour.
- Keep the label visible so state is clear without colour. Never recolour existing ink to show state.

### Button

- **Primary.** `accent` with `text-on-accent` — starting a session, saving ink.
- **Secondary.** `bg-elevated` with `border-control` — cancelling, clearing ink (with confirmation when ink is unsaved).
- **Danger.** `text-error` label and border; hover uses `bg-error`.
- Preserve the action label while busy. Disabled controls use `bg-disabled` and `text-disabled`.

### Dropdowns, switches and segmented controls

- `Select` pairs a 32 px trigger with a floating listbox (`bg-elevated`, `shadow-floating`, 6 px option radius inside a 10 px menu). Options display a monochrome `ProviderLogo`, description, mono metadata and a `tick` check on selection (no 4-sided `signal` border at rest).
- `Switch` uses `role="switch"` with a compact 30 × 17 px monochrome track (`text-primary` active fill) so resting switches never compete with `signal` focus or live states.
- `Segmented` offers an inline 28 px control (`bg-inset` tray) for two- or three-way choices such as posture (`Local only` / `Hybrid`) and appearance (`Charcoal` / `Paper` / `System`).

### Settings sheet

- `SettingsMenu` is structured as a flat Folded Spec Sheet rather than a boxed sidebar modal: a 44 px header strip with a live posture readout, a 34 px numbered folder-edge index (`01 Models` · `02 Plans & keys` · `03 Keybinds` · `04 Guide`) marked by a 2 px `signal` bottom crease, and a two-column 1 px hairline ledger using `SettingsRow`.
- Provider marks come from `@lobehub/icons-static-svg` (MIT License, LobeHub) and stay monochrome (`currentColor`) across both themes and forced colours.
- Provider rows use `28 px` secondary/quiet actions (zero repeated `primary` buttons). Keybind triggers stay borderless at rest and illuminate with `signal` only while recording.
- **Local-only mode** is active by default so first-run controls never fail on missing cloud keys; switching to **Hybrid** unlocks hosted vision and live video choices and announces the change in a live status region.

### Empty state

- Use the idle hand mark at 28–32 px in product chrome. Marketing may use the cream still.
- Title in `paper-100` (dark) or `ink` (light), body in `fog`, one primary CTA in `signal`.
- One mark, one message, one action. No illustration spam.

## Forbidden patterns

- Recolouring the hand to mean a state, a mode, or an identity.
- Painting the hand or the mark red for errors; `crash` lives on chips and strike ink only.
- Fake handwriting fonts in UI chrome.
- Auto-beautifying, straightening, or shape-snapping a user's stroke without an explicit action.
- Ink that edits the document beneath it, or ink crossing pane, dialog, or text-field boundaries.
- Spinning logos, shimmer on the mark, pulsing pointers, or gesture feedback that moves on its own.
- Drop shadows under the brand mark in product chrome (shadows belong to lifted objects and premium stills).
- Tailwind palette defaults. Use the tokens in [`fold.css`](../design/fold.css), exported as CSS custom properties and theme keys.
