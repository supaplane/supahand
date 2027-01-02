/**
 * Conversational guidance over a Guide session. Every interruption advances the
 * session epoch first, so late plan chunks, speech and acknowledgements are
 * stale before any cleanup runs. Guide only draws and speaks: there is no input
 * channel here.
 */
import type { DrawMessage, Mark } from "../protocol/index";
import { GuideSession } from "../session/index";
import { EchoGate, type EchoCancellation } from "./echo";
import type { LiveAudioSession } from "./live";
import { SpeechQueue, type SpeechOutput } from "./speech";
import { until } from "./until";

/** Text only. Marks from cancelled turns are never carried into a new request. */
export type PlanRequest = {
  text: string;
  /** The original request and later corrections, oldest first. */
  earlier: readonly string[];
};

/** `marks` is the whole current frame and replaces the previous one. */
export type PlanChunk = { say?: string; marks?: Mark[] };

export interface Planner {
  plan(request: PlanRequest, signal: AbortSignal): AsyncIterable<PlanChunk>;
}

export interface InkSurface {
  draw(message: DrawMessage): void;
  /** Remove all ink before returning. */
  clear(): void;
}

export type ConversationPhase = "idle" | "listening" | "planning" | "speaking";

export type ConversationState = {
  phase: ConversationPhase;
  epoch: number;
  spokenReplies: boolean;
  echo: { suppressing: boolean; cancellation: EchoCancellation };
  error?: string;
};

export type TurnOutcome = "completed" | "interrupted" | "failed" | "ignored";

type Turn = { id: number; epoch: number; abort: AbortController };

export const MAX_REQUEST_LENGTH = 512;
const MAX_CONTEXT = 8;

export class ConversationController {
  readonly session: GuideSession;
  readonly echo: EchoGate;
  #planner: Planner;
  #ink: InkSurface;
  #live?: LiveAudioSession;
  #speech?: SpeechQueue;
  #spoken: boolean;
  #turn?: Turn;
  #planning = false;
  #listening = false;
  #held?: number;
  #history: string[] = [];
  #turns = 0;
  #error?: string;
  #listeners = new Set<(state: ConversationState) => void>();
  #detach?: () => void;

  constructor(options: {
    planner: Planner;
    ink: InkSurface;
    speech?: SpeechOutput;
    session?: GuideSession;
    live?: LiveAudioSession;
    /** Ignored when `live` is given, so both share one gate. */
    echo?: EchoGate;
    /** Spoken replies are off unless asked for. */
    spokenReplies?: boolean;
  }) {
    this.#planner = options.planner;
    this.#ink = options.ink;
    this.#live = options.live;
    this.session = options.session ?? new GuideSession();
    this.echo = options.live?.echo ?? options.echo ?? new EchoGate();
    this.#spoken = options.spokenReplies ?? false;
    if (options.speech)
      this.#speech = new SpeechQueue(options.speech, {
        current: (epoch) => epoch === this.session.epoch,
        started: () => {
          this.echo.playbackStarted();
          this.#emit();
        },
        idle: () => {
          this.echo.playbackEnded();
          this.#emit();
        },
        failed: () => {
          // Replies are optional: keep the ink and say so.
          this.#error = "Could not play the reply.";
          this.#emit();
        },
      });
    // A disconnected live conversation leaves nothing on screen. While
    // push-to-talk is listening the screen is already clear: keep the utterance.
    this.#detach = options.live?.onEnd(() => {
      if (!this.#listening) this.stop();
    });
  }

  get state(): ConversationState {
    return {
      phase: this.#listening
        ? "listening"
        : this.#speech?.speaking
          ? "speaking"
          : this.#planning
            ? "planning"
            : "idle",
      epoch: this.session.epoch,
      spokenReplies: this.#spoken,
      echo: {
        suppressing: this.echo.suppressing,
        cancellation: this.echo.cancellation,
      },
      error: this.#error,
    };
  }

  subscribe(listener: (state: ConversationState) => void): () => void {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }

  /** Start a new request, dropping earlier context. */
  submit(text: string): Promise<TurnOutcome> {
    const request = clean(text);
    if (!request) return Promise.resolve("ignored");
    this.#history = [request];
    return this.#run(request, []);
  }

  /** Correct or refine the previous request, even one that was cut off. */
  correct(text: string): Promise<TurnOutcome> {
    const request = clean(text);
    if (!request) return Promise.resolve("ignored");
    const earlier = [...this.#history];
    this.#history.push(request);
    // Keep the original request and the most recent corrections.
    if (this.#history.length > MAX_CONTEXT) this.#history.splice(1, 1);
    return this.#run(request, earlier);
  }

  /** Local stop: silence speech, cancel planning and remove ink before returning. */
  stop() {
    this.#interrupt();
    this.#emit();
  }

  /** The person explicitly talks over the reply. */
  bargeIn() {
    this.#interrupt();
    this.echo.override();
    this.#listening = true;
    this.#emit();
  }

  /**
   * Returns a ticket for `pushToTalkEnd`, which must be called for every start,
   * even if capture failed. Live audio stays held until then.
   */
  pushToTalkStart(): number {
    this.#live?.hold(true);
    this.bargeIn();
    this.#held = this.session.epoch;
    return this.#held;
  }

  /**
   * Finish a push-to-talk utterance. A transcript that arrives after a stop or a
   * newer turn is ignored.
   */
  pushToTalkEnd(
    ticket: number,
    text = "",
    { correction = false } = {},
  ): Promise<TurnOutcome> {
    if (ticket === this.#held) this.#live?.hold(false);
    if (!this.#listening || ticket !== this.session.epoch)
      return Promise.resolve("ignored");
    this.#listening = false;
    if (clean(text)) return correction ? this.correct(text) : this.submit(text);
    this.#emit();
    return Promise.resolve("ignored");
  }

  /** Accept a renderer acknowledgement. Stale frames are rejected. */
  acknowledge(message: unknown): boolean {
    return this.session.deliver(message);
  }

  setSpokenReplies(enabled: boolean) {
    this.#spoken = enabled;
    if (!enabled) this.#silence();
    this.#emit();
  }

  /** Stop and forget conversation context (Clear, or a mode change). */
  reset() {
    this.#history = [];
    this.stop();
  }

  /** A grant was withdrawn: also disconnect live sharing. */
  revoke() {
    this.#live?.disconnect();
    this.reset();
  }

  dispose() {
    this.revoke();
    this.#detach?.();
    this.#listeners.clear();
  }

  async #run(text: string, earlier: string[]): Promise<TurnOutcome> {
    this.#interrupt();
    const turn: Turn = {
      id: ++this.#turns,
      epoch: this.session.epoch,
      abort: new AbortController(),
    };
    const { signal } = turn.abort;
    const current = () =>
      this.#turn === turn &&
      !signal.aborted &&
      turn.epoch === this.session.epoch;
    this.#turn = turn;
    this.#planning = true;
    this.#emit();

    let chunks: AsyncIterator<PlanChunk> | undefined;
    let spoken = 0;
    try {
      if (!current()) return "interrupted";
      chunks = this.#planner
        .plan({ text, earlier }, signal)
        [Symbol.asyncIterator]();
      while (current()) {
        const next = await until(chunks.next(), signal);
        if (!current() || !next || next.done) break;
        const { marks, say } = next.value;
        if (marks?.length) this.#draw(turn, marks);
        if (current() && say?.trim() && this.#spoken)
          this.#speech?.enqueue({
            id: `${turn.id}:${++spoken}`,
            epoch: turn.epoch,
            text: say.trim(),
          });
      }
    } catch {
      if (!current()) return "interrupted";
      this.#interrupt();
      this.#error ??= "Could not reply. Try again.";
      this.#emit();
      return "failed";
    } finally {
      // Never await: a hung planner must not block interruption.
      void chunks?.return?.().then(undefined, () => {});
    }
    if (!current()) {
      // The session was cancelled from outside: finish the teardown.
      if (this.#turn === turn) this.stop();
      return "interrupted";
    }
    this.#planning = false;
    this.#emit();
    return "completed";
  }

  #draw(turn: Turn, marks: Mark[]) {
    const message: DrawMessage = {
      version: 1,
      type: "draw",
      epoch: turn.epoch,
      revision: this.session.revision + 1,
      marks,
    };
    if (!this.session.deliver(message)) throw new Error("Invalid drawing");
    this.#ink.draw(message);
  }

  /** Order matters: invalidate first, then clean up. */
  #interrupt() {
    this.session.cancel();
    const turn = this.#turn;
    this.#turn = undefined;
    this.#planning = false;
    this.#listening = false;
    this.#error = undefined;
    turn?.abort.abort();
    this.#silence();
    try {
      this.#ink.clear();
    } catch {
      this.#error = "Could not clear the ink. Quit Supahand.";
    }
  }

  #silence() {
    try {
      this.#speech?.flush();
    } catch {
      this.#error = "Could not stop the reply. Mute your speakers.";
    }
  }

  #emit() {
    const state = this.state;
    for (const listener of this.#listeners) listener(state);
  }
}

function clean(text: string): string {
  return text.trim().slice(0, MAX_REQUEST_LENGTH);
}
