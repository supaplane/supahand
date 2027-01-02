# Platform helper

Use `PlatformSupervisor` from `packages/platform` in the trusted parent with an
absolute path to the packaged `supahand-platform` executable. Construction is
lazy. Route Escape, stop and consent revocation to `cancel()`, mode selection
to `setMode()` and shutdown to `close()`. Use the supervisor as the
`GuideSession` so drawing and observation share one epoch. Neither mode has an
input operation. Keep executable selection and `grant()` out of the renderer.

Each UTF-8 JSON line is at most 1,024 bytes plus LF. For example, a request and
its corresponding synthetic reply are

```jsonl
{"version":1,"epoch":0,"revision":1,"operation":"capture"}
{"version":1,"epoch":0,"revision":1,"operation":"capture","status":"denied"}
```

Worker revisions identify calls independently of draw revisions. The parent
allows one pending call per operation. Replies can arrive in any order.
A timeout, process failure or invalid frame cancels all pending calls, clears
grants and kills the child. Automatic retries wait 25, 50, 100, 200 and 400 ms.
After that, a new request can start the helper. Nothing is replayed.

- `probe()` checks `accessibility`, `capture`, `microphone` and `input` separately
  with a 400 ms deadline. Only macOS currently implements these native checks.
  A missing grant reports `denied` and unsupported platforms return `unknown`.
  The helper has no API for requesting permission.
- `probe("network")` reads the broker's local sharing decision for this epoch.
  It defaults to denied. It never initiates traffic or tests reachability.
- `focus()` checks for a focused accessibility element within 150 ms. It
  requires explicit `grant("accessibility", epoch)` from the broker even if
  the OS preflight succeeded. Only availability crosses the pipe.

## Verification

Run `bun test packages/platform` for synthetic subprocess tests without Rust
or native access. Run `cargo test` in `workers/platform/rust` to test the
protocol and executable with empty or invalid input.

For an explicit, read-only macOS preflight from the repository root, run
the following with Node and Bun installed. The check discards individual
permission values and does not read focused elements.

```sh
mkdir -p .tmp
cargo build --manifest-path workers/platform/rust/Cargo.toml
bun build packages/platform/index.ts --target=node --outfile .tmp/platform.mjs
node --input-type=module <<'JS'
import { PlatformSupervisor } from './.tmp/platform.mjs';
import { resolve } from 'node:path';
import assert from 'node:assert/strict';
const s = new PlatformSupervisor(resolve('workers/platform/rust/target/debug/supahand-platform'));
try {
  const names = ['accessibility', 'microphone', 'capture', 'input'];
  const results = await Promise.all(names.map(name => s.probe(name)));
  assert.ok(results.every(status => ['denied', 'granted'].includes(status)));
  assert.equal(await s.probe('network'), 'denied');
  await assert.rejects(s.focus(), /Consent required/);
} finally {
  s.close();
}
JS
```
