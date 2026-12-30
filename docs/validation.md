# Supahand Validation Plan: Cross-Platform Voice-to-Ink Benchmark & Acceptance

This plan defines the benchmarks, acceptance gates, and evidence requirements for Supahand across **macOS**, **Windows**, **Linux X11**, and **Linux Wayland**. Acceptance is measured end to end: a visible, accurately placed ink mark drawn over the target window without stealing focus or injecting input in Guide mode. A successful model response alone does not pass.

---

## 1. Real OS vs. Fixture Evidence

Deterministic fixtures gate every pull request; real-OS runs on physical hardware gate every release candidate. Fixtures **never** substitute for real OS evidence on permissions, compositors, audio devices, DPI scaling, or accessibility IPC.

| Area | Fixture Evidence (CI / PR Gate) | Real OS Evidence (Hardware / RC Gate) |
| --- | --- | --- |
| **Voice-to-ink pipeline** | Synthetic 16 kHz mono PCM piped to `workers/speech`, canned accessibility trees, mock model adapters, and deterministic `packages/ink` layout tests | Practice window + real target windows using live push-to-talk, real OS observation, and verified on-screen mark placement |
| **Speech noise & audio** | Seeded WAV corpus across SNR tiers, silence, and non-speech bursts; automated WER and zero-phantom-submit checks | Live room and headset capture verifying sample-rate conversion, OS AEC/AGC, device hot-swap, and sleep/wake recovery |
| **Cancellation & epochs** | Deterministic epoch bumps at every state boundary in `packages/session`; stale reply rejection and worker-kill harness | Live `Escape` and mid-speech aborts verifying instant ink removal, mic indicator release, and zero late marks |
| **Accessibility & capture** | Mock `workers/platform` injecting messaging timeouts, elevated/denied errors, fractional/negative transforms, and hung IPC | Real AX/ScreenCaptureKit (macOS), UIA MTA/WGC (Windows), AT-SPI/XComposite/XFixes (X11), and AT-SPI/ScreenCast/PipeWire/layer-shell (Wayland) |
| **Resource tracking** | Headless worker memory/CPU microbenchmarks and 10-minute synthetic utterance soak | 30-minute desktop soak measuring OS-reported RSS across Electron + Rust workers, CPU %, wakeups, GPU/VRAM, and handle counts |
| **Allowance & usage** | Mocked provider responses, deterministic clock, cancel/retry idempotency, and hard-cap routing tests | Opt-in live staging run reconciled against provider usage logs; SQLite summary retention and deletion check |

### Evidence hygiene and PR publication

Store local verification outputs under `.tmp/` (never committed). Diagnostic bundles and optional SQLite history must contain summaries and aggregate telemetry only—**no raw observations, screenshots, credentials, speech audio, or model weights**.

Publish PR evidence through the GitHub CLI. Keep the report and captures under `.tmp/`, upload captures to the PR body with `gh pr edit <PR> --attach` (or `gh pr comment <PR> --attach`), and publish the full report with:

```sh
gh pr-artifact publish <PR> --name verification-report --commit <full-head-sha> \
  --body-file verification-report.md --attach ./capture.png
```

Read the artifact back and verify its author, tested commit, content and every uploaded file before linking it from the PR body. Refresh the report after a new push. Reuse verified attachment URLs; never commit proof or create a release to host it.

---

## 2. Voice-to-Ink Latency & Placement Benchmarks

### Stage Timestamps

Every benchmark emits monotonic timestamps (`t0`–`t5`) per utterance, tagged with `epoch`, `revision`, and `mode`:

1. `t0` **Trigger**: Push-to-talk shortcut pressed.
2. `t1` **Capture Live**: First valid mono 16 kHz PCM frame accepted by `workers/speech` (`t1 - t0` = mic-ready latency).
3. `t2` **Submit**: Push-to-talk released (or end-of-speech finalised).
4. `t3` **Transcript Ready**: Local Parakeet transcript returned to `packages/session`.
5. `t4` **Target Resolved**: Local accessibility targeting (or local/hosted inference) returns bounded normalised geometry.
6. `t5` **Ink Visible**: Overlay paints first mark frame and confirms non-activating click-through (`t5 - t2` = voice-to-ink latency).

### Latency Budgets

Reference hardware: mid-tier 32 GB laptop (Apple Silicon M2+, 8-core x86-64 Windows/Linux), < 40 ms RTT for opt-in hosted runs.

| Path | Scenario | Mic Ready (`t1 - t0`) P95 | Voice-to-Ink (`t5 - t2`) P50 | Voice-to-Ink (`t5 - t2`) P95 | Voice-to-Ink (`t5 - t2`) P99 |
| --- | --- | --- | --- | --- | --- |
| **Local controls** | Short query (2 s speech, single target) | <= 120 ms | <= 450 ms | <= 750 ms | <= 1,050 ms |
| **Local controls** | Compound query (8 s speech, 2–3 marks) | <= 120 ms | <= 700 ms | <= 1,150 ms | <= 1,500 ms |
| **Local model** | Local targeting + local vision/LLM fallback | <= 120 ms | <= 1,200 ms | <= 2,200 ms | <= 3,000 ms |
| **Hosted adapter** | Opt-in hosted query (post region approval) | <= 120 ms | <= 1,100 ms | <= 2,000 ms | <= 2,800 ms |

- **Ink layout & first paint (`t5 - t4`)**: <= 50 ms P50, <= 100 ms P95, independent of model speed.
- **Cold start**: First voice-to-ink run after app launch may add <= 1,500 ms for Parakeet pack warm-up while visibly indicating readiness without dropping initial audio.

### Coordinate & Presentation Accuracy

- **Geometry round-trip**: Every frame carries `epoch`, `revision`, `display_id`, `window_id`, `crop`, `scale`, `rotation`, and `timestamp`. Normalised geometry -> capture pixels -> reversed crop/rotation -> desktop logical coordinates must land within **<= 4 logical px** on 1x/2x displays and **<= 6 logical px** across fractional scales (125%, 150%, 175%), rotated monitors, and negative-origin multi-monitor layouts.
- **Missing transform rule**: When a compositor cannot supply a verified transform (e.g., Wayland without layer-shell positioning), Supahand must fall back to the **annotated in-app viewer**—never guess coordinates.
- **Self-exclusion & focus**: Capture excludes Supahand's own ink (e.g., ScreenCaptureKit exclusion); overlay remains non-activating and click-through (AppKit non-activating panel, Win32 transparent click-through, X11 XFixes empty input region).

---

## 3. Speech Noise & Audio Robustness

### Fixture Corpus Gates (`workers/speech` + Parakeet)

Run a versioned, fixed-seed 16 kHz mono PCM corpus (>= 50 clips per tier covering UI commands, accents, and mixed punctuation):

| Tier | Acoustic Profile | Target SNR | Pass Criteria |
| --- | --- | --- | --- |
| **N0 Clean** | Close-talk mic, quiet room | >= 25 dB | Baseline WER <= 8% on UI control vocabulary; target resolution >= 95% |
| **N1 Office** | Steady fan/HVAC + distant voices | 10–15 dB | WER delta <= +3.5 percentage points vs. N0 |
| **N2 Harsh** | Cafe/street noise + active keyboard bursts | 0–5 dB | WER delta <= +8.0 percentage points vs. N0; zero VAD lockups or crashes |
| **N3 Non-Speech** | Silence, hum, cough, desk thump, typing, background TV | N/A | **0% phantom ink** and **0% unintended model dispatch** (>= 99% clips discarded cleanly) |

### Real-OS Audio Checks

- **Resampling & bounded pipe**: Hardware inputs at 8 kHz (Bluetooth HFP), 16 kHz, 44.1 kHz, and 48 kHz convert cleanly to mono 16 kHz PCM; pipe backpressure drops stale frames cleanly rather than blocking the UI or growing memory.
- **Device hot-swap & mute**: Unplugging USB audio or dropping Bluetooth mid-capture fails safely to `Idle` with a recoverable notice; muted/zero-signal input warns within 1.5 s instead of triggering inference.
- **Sleep/wake**: First push-to-talk after OS sleep/hibernate succeeds without restarting Supahand or `workers/speech`.

---

## 4. Cancellation, Epoch & Mode Isolation

`packages/session` owns a monotonic `epoch` counter that advances synchronously on `Escape`, stop, mode change, or grant revocation.

| Cancel Point | Trigger | Required Behaviour | Pass Criteria |
| --- | --- | --- | --- |
| **Accidental tap** | Push-to-talk held < 250 ms or silent | Discard before Parakeet decode and observation | 0 inference calls, 0 captures, 0 ink |
| **Mid-speech** | `Escape` or abort while holding shortcut | Close audio pipe, advance `epoch`, drop buffered PCM | OS mic indicator clears <= 250 ms; 0 ink |
| **Mid-ASR / Observation** | `Escape` while Parakeet or `workers/platform` runs | Advance `epoch`, schedule off-UI-thread cleanup with deadline | Late replies rejected by `epoch` check; 0 ink |
| **Mid-inference** | `Escape` or window focus/mode change while adapter runs | Abort in-flight local/hosted request; discard late chunks | 0 ink; UI settles to `Idle` <= 150 ms |
| **Ink visible** | `Escape` while marks are displayed | Advance `epoch` and clear overlay synchronously | Visible ink removed <= 50 ms |

### Mandatory Safety Invariants

- **Zero stale ink**: Across 200 randomised cancel-offset fixture runs and 30 real-OS aborts, **0** marks may appear or persist after an `epoch` increment.
- **Guide isolation**: Verify **0 synthetic input events** (keyboard/mouse) are ever constructed or sent in Guide mode; Guide has no injection channel.
- **Act guardrails**: Act requires an independent grant, re-validates target geometry, proposed change, and grant immediately before execution, and **never replays a pending click on reconnect** or stale target (triggers re-observation or asks instead).
- **Worker authority reset**: Killing and respawning a wedged worker strips all prior session grants until explicitly re-issued by the local broker.

---

## 5. Accessibility, Capture & OS Timeout Matrix

Every OS call runs inside isolated `workers/platform` queues with strict deadlines so a hung target app never freezes the desktop shell.

| Operation | macOS (`AX` / `ScreenCaptureKit`) | Windows (`UIA` MTA / `WGC`) | Linux X11 (`AT-SPI` / `XComposite`) | Linux Wayland (`AT-SPI` / `ScreenCast` + `PipeWire`) | On Timeout / Failure |
| --- | --- | --- | --- | --- | --- |
| Focused window & metadata | <= 150 ms | <= 150 ms | <= 150 ms | <= 150 ms | Return `ObservationUnavailable`; never block UI |
| Accessibility tree query | <= 400 ms (AX messaging timeout) | <= 400 ms (MTA worker deadline) | <= 400 ms | <= 400 ms | Degrade to explicit-consent region capture or ask user |
| Region capture frame | <= 500 ms | <= 500 ms | <= 500 ms | <= 800 ms (PipeWire first frame) | Abort cleanly; never upload partial/stale frame |
| Worker hard-kill deadline | <= 1,000 ms | <= 1,000 ms | <= 1,000 ms | <= 1,200 ms | Kill worker, apply restart backoff, require fresh grant |

### Required Real-OS Failure & Permission Tests

1. **Hung target process**: Suspend a target window (`SIGSTOP` on macOS/Linux; suspended process on Windows). Supahand hits the observation deadline, recovers to `Idle` <= 1,200 ms, and leaves keyboard/mouse untouched.
2. **Elevated / restricted targets**:
   - **Windows**: Focusing an elevated (UAC/admin) window while Supahand runs standard-user is detected and cleanly refused—no silent hang or privilege escalation attempt.
   - **Linux Wayland**: Missing layer-shell support falls back cleanly to the annotated in-app viewer; RemoteDesktop/EIS grants stay strictly separate from ScreenCast.
   - **macOS**: Revoking Accessibility, Screen Recording, or Microphone permission mid-session advances `epoch`, clears ink, and surfaces an actionable grant prompt without crashing or looping.
3. **Privacy boundary check**: Whenever a question requires an image, verify Supahand displays the selected region and destination for explicit user approval before any capture leaves the machine.
4. **Target app coverage**: Verify marks in the practice window plus a native editor, browser/web app, terminal, and a multi-monitor DPI-scaled window on every OS.

---

## 6. Resource & Soak Tracking

Overhead must stay low enough to run a usable local model alongside Supahand on a **32 GB laptop** (re-evaluate shell architecture if idle footprint breaches budget).

| State | CPU | Memory (RSS, Electron + Workers) | GPU / VRAM | Handles & Storage |
| --- | --- | --- | --- | --- |
| **Idle (5 min steady)** | <= 1.0% avg | <= 300 MB total | 0 MB allocated | 0 open mic/capture handles; <= 10 timer wakeups/sec |
| **Active voice + local controls** | <= 120% (1.2 cores) | <= 1.2 GB peak (incl. Parakeet) | Released on idle unload | Bounded PCM pipe; 0 temp audio files on disk |
| **Active local model** | Bounded by worker pool | Leaves >= 8 GB OS/app headroom on 32 GB host | Within configured model cap | No swap thrashing across 10-min burst |
| **30-Min Soak (60 turns)** | No upward slope | RSS drift <= +10% after first 5 turns | 0 leaked GPU/PipeWire buffers | 0 leaked FDs/AX/COM handles; 0 retained screenshots/audio |

---

## 7. Allowance & Usage Tracking

`packages/session` enforces per-session and period budgets across local and hosted adapters.

- **Tracked metrics**: Request count, Parakeet audio seconds, hosted input/output tokens, approved image shares, and active adapter tier (`local` vs `hosted`).
- **Cancellation & retry idempotency**:
  - Cancelled runs before provider dispatch record **0** hosted usage.
  - Mid-flight hosted aborts record actual transmitted/billed usage (never un-sent payload estimates).
  - Retried requests reuse a stable `request_id` so transient failures produce **0% double-counting**.
- **Soft warnings & hard caps**:
  - Soft thresholds (e.g., 80% / 95%) notify once per period without disrupting active Guide sessions.
  - Hard cap blocks hosted dispatch **before** capture/upload, offering seamless local-only fallback or a clear allowance-reached notice.
  - Period rollover and clock-skew fixtures prove counters reset cleanly without negative balances or stuck lockouts.
- **Reconciliation & privacy**: An opt-in 50-turn staging run (including 10 cancels and 5 injected retries) reconciles local aggregate counters within **<= 1% or <= 1 request** of provider usage logs. When optional SQLite history is enabled, verify retention expiry and explicit deletion purge aggregate rows completely.

---

## 8. Cross-Platform Release Gate & Evidence Bundle

A release candidate is **ACCEPTED** when all PR fixture suites pass and `.tmp/` RC evidence bundles are archived for each platform:

| Platform | Required Real-OS Profile | Required Sign-Off Evidence |
| --- | --- | --- |
| **macOS** | Apple Silicon (current & N-1 macOS, multi-display) | `t0`–`t5` latency CSV, pixel-error report, AX timeout + revocation log, 30-min soak telemetry |
| **Windows** | Windows 11 x64 (per-monitor fractional DPI + elevated window) | `t0`–`t5` latency CSV, pixel-error report, UIA timeout + elevated-refusal log, 30-min soak telemetry |
| **Linux X11** | Current Ubuntu LTS / Fedora (X11 session) | `t0`–`t5` latency CSV, XFixes click-through & pixel-error report, AT-SPI timeout log, 30-min soak telemetry |
| **Linux Wayland** | Current Ubuntu LTS / Fedora (with & without layer-shell) | `t0`–`t5` latency CSV, layer-shell vs. in-app viewer verification, PipeWire/portal log, 30-min soak telemetry |

**Accessibility & UI parity**: Verify keyboard-only operation, high-contrast Fold tokens, and reduced-motion ink transitions pass on every platform.

### Automatic No-Go Conditions

- Any **P95 voice-to-ink** regression > 15% above budget or placement error > 6 logical px.
- **Any (> 0)** stale mark painted after `Escape`/epoch advance, **any** synthetic input emitted in Guide mode, or **> 0%** phantom ink on N3 non-speech fixtures.
- **Any** UI freeze (> 1,200 ms) on a suspended target app, unapproved image share, or elevated-window hang on Windows.
- **Any** unbounded RSS/handle leak in the 30-minute soak, idle shell memory breaching the 32 GB local-model headroom budget, or allowance drift exceeding the reconciliation threshold.
