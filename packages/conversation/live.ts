/**
 * Opt-in live audio, kept apart from push-to-talk. Nothing opens until a person
 * accepts a named destination. Consent is per session and never stored.
 * Disconnecting revokes it synchronously.
 */
import { EchoGate } from "./echo";
import { until } from "./until";

/** One second of mono 16 kHz PCM. Larger frames are dropped. */
export const MAX_FRAME_SAMPLES = 16000;

/** Microphone capture. Holds the microphone grant. */
export interface LiveAudioSource {
  /**
   * Release the device if `signal` aborts. Report `echoCancellation` only when
   * it is verified to cover the spoken reply's playback path.
   */
  open(
    handlers: { frame(samples: Float32Array): void; ended(): void },
    signal: AbortSignal,
  ): Promise<{ echoCancellation: boolean }>;
  /** Stop capture before returning. */
  close(): void;
}

/** Network stream to the approved destination. Holds the network grant. */
export interface LiveTransport {
  /** Abandon the connection if `signal` aborts. */
  open(
    destination: string,
    handlers: { closed(): void },
    signal: AbortSignal,
  ): Promise<void>;
  send(samples: Float32Array): void;
  /** Stop sending and discard buffered audio before returning. */
  close(): void;
}

export type LivePhase = "off" | "connecting" | "live";
export type LiveConsent = "none" | "requested" | "granted" | "revoked";
export type LiveIndicatorState =
  "hidden" | "connecting" | "sharing" | "muted" | "paused";

export type LiveState = {
  phase: LivePhase;
  consent: LiveConsent;
  /** Hidden only while the phase is off. */
  indicator: LiveIndicatorState;
  muted: boolean;
  /** Microphone input level, 0 (-60 dBFS or quieter) to 1 (full scale). */
  level: number;
  destination?: string;
  error?: string;
};

export function inputLevel(samples: Float32Array): number {
  let sum = 0;
  for (const sample of samples) sum += sample * sample;
  const decibels = 10 * Math.log10(sum / samples.length);
  if (!(decibels > -60)) return 0; // also catches NaN
  return Math.min(1, (decibels + 60) / 60);
}

export class LiveAudioSession {
  readonly echo: EchoGate;
  #source: LiveAudioSource;
  #transport: LiveTransport;
  #phase: LivePhase = "off";
  #consent: LiveConsent = "none";
  #muted = false;
  #held = false;
  #level = 0;
  #destination?: string;
  #error?: string;
  #generation = 0;
  #abort?: AbortController;
  #listeners = new Set<(state: LiveState) => void>();
  #enders = new Set<() => void>();

  constructor({
    source,
    transport,
    echo = new EchoGate(),
  }: {
    source: LiveAudioSource;
    transport: LiveTransport;
    echo?: EchoGate;
  }) {
    this.#source = source;
    this.#transport = transport;
    this.echo = echo;
  }

  get state(): LiveState {
    return {
      phase: this.#phase,
      consent: this.#consent,
      indicator:
        this.#phase === "off"
          ? "hidden"
          : this.#phase === "connecting"
            ? "connecting"
            : this.#muted
              ? "muted"
              : this.#held || this.echo.suppressing
                ? "paused"
                : "sharing",
      muted: this.#muted,
      level: this.#level,
      destination: this.#destination,
      error: this.#error,
    };
  }

  subscribe(listener: (state: LiveState) => void): () => void {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }

  /** Called whenever an active or connecting session ends, for any reason. */
  onEnd(listener: () => void): () => void {
    this.#enders.add(listener);
    return () => this.#enders.delete(listener);
  }

  /** Ask for opt-in. Opens nothing. */
  request(destination: string): boolean {
    if (this.#phase !== "off" || !destination.trim()) return false;
    this.#consent = "requested";
    this.#destination = destination.trim();
    this.#error = undefined;
    this.#emit();
    return true;
  }

  decline() {
    if (this.#consent !== "requested") return;
    this.#consent = "none";
    this.#destination = undefined;
    this.#emit();
  }

  /** The explicit opt-in. Only valid straight after `request`. */
  async accept(): Promise<boolean> {
    if (this.#consent !== "requested") return false;
    const generation = ++this.#generation;
    const abort = new AbortController();
    const { signal } = abort;
    const stale = () => generation !== this.#generation;
    this.#abort = abort;
    this.#consent = "granted";
    this.#phase = "connecting";
    this.#emit();
    // Close anything that finishes opening after the session has ended.
    const closeLate = <T>(work: Promise<T>, close: () => void) => {
      void work.then(
        () => {
          if (stale() && this.#phase === "off") close();
        },
        () => {},
      );
      return until(work, signal);
    };
    try {
      if (stale()) return false;
      await closeLate(
        this.#transport.open(
          this.#destination!,
          { closed: () => this.#end(generation, "Live sharing disconnected.") },
          signal,
        ),
        () => this.#transport.close(),
      );
      if (stale()) return false;
      const capture = await closeLate(
        this.#source.open(
          {
            frame: (samples) => this.#frame(generation, samples),
            ended: () => this.#end(generation, "Microphone disconnected."),
          },
          signal,
        ),
        () => this.#source.close(),
      );
      if (stale() || !capture) return false;
      this.echo.cancellation = capture.echoCancellation
        ? "active"
        : "unavailable";
      this.#phase = "live";
      this.#emit();
      return true;
    } catch {
      this.#end(generation, "Could not start live sharing. Try again.");
      return false;
    }
  }

  setMuted(muted: boolean) {
    if (this.#phase === "off" || muted === this.#muted) return;
    this.#muted = muted;
    if (muted) this.#level = 0;
    this.#emit();
  }

  /** Withhold audio while push-to-talk owns the utterance. */
  hold(held: boolean) {
    if (held === this.#held) return;
    this.#held = held;
    this.#emit();
  }

  /** Stop streaming, release the microphone and revoke consent before returning. */
  disconnect(error?: string) {
    if (this.#phase === "off") return this.decline();
    this.#generation += 1;
    this.#phase = "off";
    this.#consent = "revoked";
    this.#muted = false;
    this.#level = 0;
    this.#error = error;
    this.echo.cancellation = "unknown";
    this.#abort?.abort();
    this.#abort = undefined;
    for (const close of [
      () => this.#source.close(),
      () => this.#transport.close(),
      ...this.#enders,
    ]) {
      // One stuck or broken adapter must not keep the other open.
      try {
        close();
      } catch {
        this.#error = "Live sharing did not close cleanly. Quit Supahand.";
      }
    }
    this.#emit();
  }

  #end(generation: number, error: string) {
    if (generation === this.#generation) this.disconnect(error);
  }

  #frame(generation: number, samples: Float32Array) {
    if (generation !== this.#generation || this.#phase !== "live") return;
    if (!samples.length || samples.length > MAX_FRAME_SAMPLES) return;
    this.#level = this.#muted ? 0 : inputLevel(samples);
    if (!this.#muted && !this.#held && !this.echo.suppressing) {
      try {
        this.#transport.send(samples.slice());
      } catch {
        return this.disconnect("Live sharing failed.");
      }
    }
    this.#emit();
  }

  #emit() {
    const state = this.state;
    for (const listener of this.#listeners) listener(state);
  }
}
