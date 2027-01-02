# Conversational guidance

Spoken replies, local stop, barge-in, turn correction, echo control and opt-in
live audio for a Guide session. The package only draws and speaks.

## Wiring

Route every cancellation through `ConversationController`, and share its
`session` with the renderer.

| Event                       | Call                                                     |
| --------------------------- | -------------------------------------------------------- |
| Typed request               | `submit(text)`                                           |
| "No, the other one"         | `correct(text)`                                          |
| Escape or Stop              | `stop()`                                                 |
| Push-to-talk down and up    | `pushToTalkStart()`, `pushToTalkEnd(ticket, transcript)` |
| Barge-in button or shortcut | `bargeIn()`                                              |
| Renderer acknowledgement    | `acknowledge(message)`                                   |
| Clear or mode change        | `reset()`                                                |
| Grant withdrawn             | `revoke()`                                               |

The host supplies a `Planner`, an `InkSurface` and, optionally, a
`SpeechOutput`. Live sharing also needs a `LiveAudioSource` (microphone grant)
and a `LiveTransport` (network grant). Render `LiveIndicator` wherever Guide is
visible, including when the command bar is folded.

## Echo control

Microphone audio is withheld from the live stream while a reply plays and for
300 ms afterwards, so voice alone does not interrupt a reply. A source may
report echo cancellation only when it is verified against the reply's playback
path. Explicit barge-in and stop always work.

## Coverage

Tests use the synthetic adapters in `mock.ts`. No native speech output,
microphone capture, echo canceller or network transport is included, and the
desktop app does not use this package yet.
